import http from 'node:http';
import { buildSeed, DATA_VERSION } from '../src/data/seed';
import { LOCAL_ACTIONS, reducer, type Action, type ActionMeta } from '../src/data/reducer';
import type { DataState, Role, User } from '../src/data/types';
import { validateAction } from '../src/data/validate';
import { createTicket, helpdeskConfig, HelpdeskError, type HelpRequest } from './helpdesk';
import { loadState, logEvent, migrate, pool, writeAll, writeDiff, type OrderMap } from './db';
import {
  activeAdminCount,
  authenticate,
  clearCookie,
  clearFailures,
  clientIp,
  countAccounts,
  createAccount,
  createSession,
  destroySession,
  emailTaken,
  getAccount,
  isThrottled,
  listAccounts,
  migrateAuth,
  onRevoke,
  passwordProblem,
  readCookie,
  recordFailure,
  resetPassword,
  sessionCookie,
  SESSION_COOKIE,
  setPassword,
  updateAccount,
  verifyPassword,
  type AuthContext,
} from './auth';

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '127.0.0.1';
const MAX_BODY = 1_000_000;
const ROLES: Role[] = ['Operations', 'Branch', 'Maintenance', 'Dispatch', 'Administrator'];

/** Actions a signed-in browser may send. `upsertUser` is server-only. */
const ACTION_TYPES = new Set<string>([
  'setFlag',
  'saveSlaPolicy',
  'clearFlag',
  'setReadiness',
  'setTransferEligible',
  'addAssetNote',
  'createException',
  'assignException',
  'setExceptionStatus',
  'commentException',
  'logInteraction',
  'addOpportunity',
  'setOppStage',
  'addIncident',
  'closeIncident',
  'reopenIncident',
  'assignIncident',
  'requestTransfer',
  'transferAction',
  'scheduleDelivery',
  'updateDelivery',
  'removeDelivery',
  'ackAlert',
  'unackAlert',
  'addAsset',
  'setCredit',
  'updateOpportunity',
  'setExceptionPriority',
  'updateAsset',
  'recordInspection',
  'recordService',
  'reserve',
  'changeRentalDates',
  'cancelReservation',
  'saveTruck',
  'removeTruck',
  'addCustomer',
  'updateCustomer',
  'saveContact',
  'removeContact',
  'checkOut',
  'checkIn',
  'reset',
]);
const ADMIN_ACTIONS = new Set<string>(['reset', 'setCredit', 'saveTruck', 'removeTruck', 'saveSlaPolicy']);

let state: DataState;
let seq = 0;
let order: OrderMap = new Map();
const clients = new Map<http.ServerResponse, string>(); // stream -> userId

// One change at a time, so every change is applied in the same order it is logged.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

function log(msg: string, extra?: unknown) {
  console.log(`${new Date().toISOString()} ${msg}${extra ? ' ' + JSON.stringify(extra) : ''}`);
}

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function send(res: http.ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}

function broadcast(msg: unknown) {
  const line = `data: ${JSON.stringify(msg)}\n\n`;
  for (const c of clients.keys()) c.write(line);
}

onRevoke.add((userId) => {
  for (const [res, uid] of clients) if (uid === userId) res.end();
});

async function readJson<T>(req: http.IncomingMessage): Promise<T> {
  const body = await new Promise<string>((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new HttpError(413, 'Request body too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
  try {
    return JSON.parse(body) as T;
  } catch {
    throw new HttpError(400, 'Body must be JSON');
  }
}

/**
 * State-changing requests must come from our own pages: JSON body plus a custom
 * header, which other sites can't send without a CORS preflight we never allow.
 */
function checkCsrf(req: http.IncomingMessage) {
  if (req.headers['x-requested-with'] !== 'branchlink' || !String(req.headers['content-type'] ?? '').includes('application/json')) {
    throw new HttpError(403, 'Request blocked');
  }
}

/** Apply one action, save it, log it and broadcast it. */
function commit(action: Action, actor: string) {
  return serial(async () => {
    const meta: ActionMeta = { seq: seq + 1, at: new Date().toISOString(), actor };
    if (action.type === 'reset') {
      // Keep everyone who can sign in as a person in the fresh data.
      const fresh = buildSeed();
      const ids = new Set(fresh.users.map((u) => u.id));
      for (const u of state.users) if (!ids.has(u.id) && (await getAccount(u.id))) fresh.users.push(u);
      await writeAll(fresh, order);
      await logEvent({ ...meta, type: action.type, action });
      state = fresh;
      seq = meta.seq;
      broadcast({ type: 'reload' });
      return { reload: true, seq };
    }
    // Checked inside the queue so two people can't both pass on the same unit.
    const problem = validateAction(state, action);
    if (problem) throw new HttpError(400, problem);
    const next = reducer(state, action, meta);
    await writeDiff(state, next, order, { ...meta, type: action.type, action });
    state = next;
    seq = meta.seq;
    broadcast({ type: 'action', action, meta });
    return { meta };
  });
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : (parts[0]?.[1] ?? ''))).toUpperCase();
}

function publicMe(ctx: AuthContext) {
  return {
    userId: ctx.account.userId,
    email: ctx.account.email,
    isAdmin: ctx.account.isAdmin,
    mustChangePassword: ctx.account.mustChangePassword,
  };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ---------- Route handlers ----------

async function login(req: http.IncomingMessage, res: http.ServerResponse) {
  checkCsrf(req);
  const { email = '', password = '' } = await readJson<{ email?: string; password?: string }>(req);
  const ip = clientIp(req);
  if (isThrottled(ip, email)) throw new HttpError(429, 'Too many attempts. Wait 15 minutes and try again.');
  const { rows } = await pool.query<{ user_id: string; password_hash: string | null; active: boolean }>(
    'SELECT user_id, password_hash, active FROM accounts WHERE lower(email) = lower($1)',
    [email.trim()],
  );
  const row = rows[0];
  const ok = await verifyPassword(String(password), row?.password_hash ?? null);
  if (!row || !ok || !row.active) {
    recordFailure(ip, email);
    log('sign-in failed', { email: email.trim().toLowerCase(), ip });
    throw new HttpError(401, row && ok && !row.active ? 'This account is disabled. Ask an administrator.' : 'Email or password is incorrect.');
  }
  clearFailures(email);
  const token = await createSession(row.user_id, req);
  const ctx = (await authenticateToken(token))!;
  log('signed in', { user: row.user_id, ip });
  send(res, 200, { me: publicMe(ctx) }, { 'set-cookie': sessionCookie(req, token) });
}

async function authenticateToken(token: string) {
  return authenticate({ headers: { cookie: `${SESSION_COOKIE}=${token}` } } as http.IncomingMessage);
}

async function logout(req: http.IncomingMessage, res: http.ServerResponse) {
  checkCsrf(req);
  const token = readCookie(req, SESSION_COOKIE);
  if (token) await destroySession(token);
  send(res, 200, { ok: true }, { 'set-cookie': clearCookie(req) });
}

async function changePassword(req: http.IncomingMessage, res: http.ServerResponse, ctx: AuthContext) {
  checkCsrf(req);
  const { current = '', next = '' } = await readJson<{ current?: string; next?: string }>(req);
  const { rows } = await pool.query<{ password_hash: string }>('SELECT password_hash FROM accounts WHERE user_id = $1', [ctx.account.userId]);
  if (!(await verifyPassword(current, rows[0]?.password_hash ?? null))) throw new HttpError(400, 'Current password is incorrect.');
  const problem = passwordProblem(next);
  if (problem) throw new HttpError(400, problem);
  if (next === current) throw new HttpError(400, 'Choose a password different from the current one.');
  await setPassword(ctx.account.userId, next, ctx.tokenHash);
  log('password changed', { user: ctx.account.userId });
  send(res, 200, { ok: true });
}

async function adminList(res: http.ServerResponse) {
  send(res, 200, { accounts: await listAccounts() });
}

interface PersonInput {
  name?: string;
  email?: string;
  role?: Role;
  branchId?: string;
  isAdmin?: boolean;
  userId?: string; // create sign-in for an existing person
}

async function adminCreate(req: http.IncomingMessage, res: http.ServerResponse, ctx: AuthContext) {
  checkCsrf(req);
  const input = await readJson<PersonInput>(req);
  const email = (input.email ?? '').trim();
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Enter a valid email address.');
  if (await emailTaken(email)) throw new HttpError(409, 'An account with that email already exists.');

  let user: User | undefined;
  if (input.userId) {
    user = state.users.find((u) => u.id === input.userId);
    if (!user) throw new HttpError(404, 'Person not found.');
    if (await getAccount(user.id)) throw new HttpError(409, `${user.name} already has a sign-in.`);
  } else {
    const name = (input.name ?? '').trim();
    if (name.length < 2) throw new HttpError(400, 'Enter a name.');
    if (!input.role || !ROLES.includes(input.role)) throw new HttpError(400, 'Choose a role.');
    if (!state.branches.some((b) => b.id === input.branchId)) throw new HttpError(400, 'Choose a branch.');
    user = { id: `u-${Date.now().toString(36)}`, name, initials: initials(name), role: input.role, branchId: input.branchId! };
    await commit({ type: 'upsertUser', user }, ctx.account.userId);
  }
  const temp = await createAccount(user.id, email, !!input.isAdmin);
  log('account created', { by: ctx.account.userId, user: user.id });
  send(res, 200, { account: await getAccount(user.id), temporaryPassword: temp });
}

async function adminUpdate(req: http.IncomingMessage, res: http.ServerResponse, ctx: AuthContext, userId: string) {
  checkCsrf(req);
  const input = await readJson<PersonInput & { active?: boolean }>(req);
  const account = await getAccount(userId);
  const user = state.users.find((u) => u.id === userId);
  if (!account || !user) throw new HttpError(404, 'Account not found.');

  const losingAdmin = (input.isAdmin === false && account.isAdmin) || (input.active === false && account.isAdmin && account.active);
  if (losingAdmin && (await activeAdminCount()) <= 1) throw new HttpError(400, 'At least one active administrator is required.');
  if (userId === ctx.account.userId && input.active === false) throw new HttpError(400, "You can't disable your own account.");
  if (input.email !== undefined) {
    if (!EMAIL_RE.test(input.email.trim())) throw new HttpError(400, 'Enter a valid email address.');
    if (await emailTaken(input.email, userId)) throw new HttpError(409, 'An account with that email already exists.');
  }

  await updateAccount(userId, { email: input.email, isAdmin: input.isAdmin, active: input.active });

  const patch: Partial<User> = {};
  if (input.name !== undefined && input.name.trim().length >= 2) Object.assign(patch, { name: input.name.trim(), initials: initials(input.name) });
  if (input.role !== undefined && ROLES.includes(input.role)) patch.role = input.role;
  if (input.branchId !== undefined && state.branches.some((b) => b.id === input.branchId)) patch.branchId = input.branchId;
  if (Object.keys(patch).length) await commit({ type: 'upsertUser', user: { ...user, ...patch } }, ctx.account.userId);

  log('account updated', { by: ctx.account.userId, user: userId, fields: Object.keys(input) });
  send(res, 200, { account: await getAccount(userId) });
}

async function adminReset(req: http.IncomingMessage, res: http.ServerResponse, ctx: AuthContext, userId: string) {
  checkCsrf(req);
  if (!(await getAccount(userId))) throw new HttpError(404, 'Account not found.');
  const temp = await resetPassword(userId);
  log('password reset', { by: ctx.account.userId, user: userId });
  send(res, 200, { temporaryPassword: temp });
}

async function handleAction(req: http.IncomingMessage, res: http.ServerResponse, ctx: AuthContext) {
  checkCsrf(req);
  const { action } = await readJson<{ action: Action }>(req);
  if (!action || typeof action.type !== 'string' || !ACTION_TYPES.has(action.type) || LOCAL_ACTIONS.has(action.type)) {
    throw new HttpError(400, `Unknown action type: ${String(action?.type)}`);
  }
  if (ADMIN_ACTIONS.has(action.type) && !ctx.account.isAdmin) throw new HttpError(403, 'Only administrators can do that.');
  try {
    const result = await commit(action, ctx.account.userId);
    log(`action ${action.type}`, { seq, actor: ctx.account.userId });
    send(res, 200, result);
  } catch (e) {
    if (e instanceof HttpError) throw e;
    log(`action ${action.type} failed`, { error: (e as Error).message });
    throw new HttpError(500, 'Could not save the change. Nothing was applied.');
  }
}

function handleEvents(req: http.IncomingMessage, res: http.ServerResponse, ctx: AuthContext) {
  res.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });
  res.write(`: connected seq=${seq}\n\n`);
  clients.set(res, ctx.account.userId);
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  req.on('close', () => {
    clearInterval(ping);
    clients.delete(res);
  });
}

/** Recent changes for everyone signed in: who, when and the action, newest first. */
async function handleChanges(url: URL, res: http.ServerResponse) {
  const limit = Math.min(300, Math.max(1, Number(url.searchParams.get('limit') ?? 100)));
  const before = Number(url.searchParams.get('before') ?? 0);
  const { rows } = before > 0
    ? await pool.query("SELECT seq, at, actor, type, action FROM events WHERE seq < $1 AND type <> 'reset' ORDER BY seq DESC LIMIT $2", [before, limit])
    : await pool.query("SELECT seq, at, actor, type, action FROM events WHERE type <> 'reset' ORDER BY seq DESC LIMIT $1", [limit]);
  send(res, 200, { events: rows });
}

async function handleHelp(req: http.IncomingMessage, res: http.ServerResponse, ctx: AuthContext) {
  checkCsrf(req);
  const body = await readJson<HelpRequest>(req);
  const u = state.users.find((x) => x.id === ctx.account.userId);
  const who = {
    email: ctx.account.email,
    name: u?.name ?? ctx.account.email,
    role: u?.role ?? '',
    branch: state.branches.find((b) => b.id === u?.branchId)?.name ?? '',
  };
  try {
    const t = await createTicket(body, who);
    log('help ticket created', { number: t.number, actor: ctx.account.userId });
    send(res, 200, t);
  } catch (e) {
    if (e instanceof HelpdeskError) {
      if (e.status >= 500) log('help ticket failed', { error: e.message });
      throw new HttpError(e.status, e.message);
    }
    throw e;
  }
}

async function handleAudit(url: URL, res: http.ServerResponse) {
  const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit') ?? 100)));
  const { rows } = await pool.query('SELECT seq, at, actor, type, action FROM events ORDER BY seq DESC LIMIT $1', [limit]);
  send(res, 200, { events: rows });
}

// ---------- Router ----------

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const route = `${req.method} ${url.pathname}`;
  (async () => {
    // Open routes
    if (route === 'GET /api/health') return send(res, 200, { ok: true, seq, dataVersion: state.version, clients: clients.size });
    if (route === 'POST /api/auth/login') return login(req, res);
    if (route === 'POST /api/auth/logout') return logout(req, res);

    // Everything else needs a session.
    const ctx = await authenticate(req);
    if (!ctx) throw new HttpError(401, 'Sign in required');
    if (route === 'GET /api/auth/me') return send(res, 200, { me: publicMe(ctx) });
    if (route === 'POST /api/auth/password') return changePassword(req, res, ctx);
    if (ctx.account.mustChangePassword) throw new HttpError(403, 'Change your temporary password first.');

    if (route === 'GET /api/state') return send(res, 200, { state: { ...state, currentUserId: ctx.account.userId }, seq });
    if (route === 'POST /api/actions') return handleAction(req, res, ctx);
    if (route === 'GET /api/events') return handleEvents(req, res, ctx);
    if (route === 'GET /api/changes') return handleChanges(url, res);
    if (route === 'GET /api/help') return send(res, 200, helpdeskConfig());
    if (route === 'POST /api/help') return handleHelp(req, res, ctx);

    if (url.pathname.startsWith('/api/admin/') || route === 'GET /api/audit') {
      if (!ctx.account.isAdmin) throw new HttpError(403, 'Only administrators can do that.');
      if (route === 'GET /api/audit') return handleAudit(url, res);
      if (route === 'GET /api/admin/accounts') return adminList(res);
      if (route === 'POST /api/admin/accounts') return adminCreate(req, res, ctx);
      const m = url.pathname.match(/^\/api\/admin\/accounts\/([\w-]+)(\/reset-password)?$/);
      if (m && req.method === 'PATCH' && !m[2]) return adminUpdate(req, res, ctx, m[1]);
      if (m && req.method === 'POST' && m[2]) return adminReset(req, res, ctx, m[1]);
    }
    throw new HttpError(404, 'Not found');
  })().catch((e) => {
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500) log(`${route} failed`, { error: (e as Error).message });
    if (!res.headersSent) send(res, status, { error: e instanceof HttpError ? e.message : 'Server error' });
  });
});

// ---------- Startup ----------

async function loadOrSeed() {
  await migrate();
  await migrateAuth();
  const loaded = await loadState();
  if (loaded) {
    state = loaded.state;
    seq = loaded.seq;
    order = loaded.order;
    if (state.version !== DATA_VERSION) log(`warning: database holds data version ${state.version}, app expects ${DATA_VERSION}. An administrator can use "Reset demo data" to reseed.`);
  } else {
    state = buildSeed();
    await writeAll(state, order);
    log(`empty database: seeded ${state.assets.length} assets, ${state.rentals.length} rentals`);
  }
}

/** `node dist-server/index.cjs create-admin --email you@x.com --name "Your Name" [--branch b-cgy]` */
async function createAdminCli(args: string[]) {
  const arg = (k: string) => {
    const i = args.indexOf(`--${k}`);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const email = arg('email');
  const name = arg('name');
  if (!email || !EMAIL_RE.test(email) || !name) {
    console.error('Usage: create-admin --email you@company.com --name "First Last" [--branch b-cgy]');
    process.exit(2);
  }
  const running = await fetch(`http://${HOST}:${PORT}/api/health`).then((r) => r.ok).catch(() => false);
  if (running) {
    console.error('The BranchLink API is running. Stop it first (sudo systemctl stop branchlink), then run this again.');
    process.exit(1);
  }
  await loadOrSeed();
  if (await emailTaken(email)) {
    console.error(`An account for ${email} already exists. Reset its password from the Users page instead.`);
    process.exit(1);
  }
  const branchId = state.branches.some((b) => b.id === arg('branch')) ? arg('branch')! : state.branches[0].id;
  // Reuse an existing person with the same name who has no sign-in yet, instead of creating a duplicate.
  let user: User | undefined;
  for (const u of state.users) if (u.name.toLowerCase() === name.trim().toLowerCase() && !(await getAccount(u.id))) user = u;
  if (!user) {
    user = { id: `u-${Date.now().toString(36)}`, name: name.trim(), initials: initials(name), role: 'Administrator', branchId };
    await commit({ type: 'upsertUser', user }, user.id);
  }
  const temp = await createAccount(user.id, email, true);
  console.log(`\nAdministrator created.\n  Email:              ${email}\n  Temporary password: ${temp}\nYou'll be asked to choose a new password when you first sign in.\n`);
  await pool.end();
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'create-admin') return createAdminCli(rest);
  if (cmd === 'account-count') {
    await migrate();
    await migrateAuth();
    console.log(await countAccounts());
    return pool.end();
  }
  await loadOrSeed();
  log(`loaded ${state.assets.length} assets, ${state.rentals.length} rentals, ${await countAccounts()} sign-in accounts, seq ${seq}`);
  if ((await countAccounts()) === 0) log('no sign-in accounts yet. Create the first administrator with: create-admin --email ... --name "..."');
  server.listen(PORT, HOST, () => log(`BranchLink API listening on http://${HOST}:${PORT}`));
}

function shutdown() {
  log('shutting down');
  for (const c of clients.keys()) c.end();
  server.close(() => pool.end().then(() => process.exit(0)));
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
