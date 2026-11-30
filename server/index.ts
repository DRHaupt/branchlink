import http from 'node:http';
import { buildSeed, DATA_VERSION } from '../src/data/seed';
import { LOCAL_ACTIONS, reducer, type Action, type ActionMeta } from '../src/data/reducer';
import type { DataState } from '../src/data/types';
import { loadState, logEvent, migrate, pool, writeAll, writeDiff, type OrderMap } from './db';

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '127.0.0.1';
const MAX_BODY = 1_000_000;

const ACTION_TYPES = new Set<string>([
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
  'reset',
]);

let state: DataState;
let seq = 0;
let order: OrderMap = new Map();
const clients = new Set<http.ServerResponse>();

// One action at a time, so every change is applied in the same order it is logged.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

function log(msg: string, extra?: unknown) {
  console.log(`${new Date().toISOString()} ${msg}${extra ? ' ' + JSON.stringify(extra) : ''}`);
}

function send(res: http.ServerResponse, status: number, body: unknown) {
  const json = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(json);
}

function broadcast(msg: unknown) {
  const line = `data: ${JSON.stringify(msg)}\n\n`;
  for (const c of clients) c.write(line);
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('Request body too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function handleAction(req: http.IncomingMessage, res: http.ServerResponse) {
  let action: Action;
  try {
    action = (JSON.parse(await readBody(req)) as { action: Action }).action;
  } catch {
    return send(res, 400, { error: 'Body must be JSON: { "action": { "type": ... } }' });
  }
  if (!action || typeof action.type !== 'string' || !ACTION_TYPES.has(action.type) || LOCAL_ACTIONS.has(action.type)) {
    return send(res, 400, { error: `Unknown action type: ${String(action?.type)}` });
  }
  const actor = String(req.headers['x-user-id'] ?? '');
  if (!state.users.some((u) => u.id === actor)) return send(res, 400, { error: 'Missing or unknown x-user-id header' });

  try {
    const result = await serial(async () => {
      const meta: ActionMeta = { seq: seq + 1, at: new Date().toISOString(), actor };
      if (action.type === 'reset') {
        const fresh = buildSeed();
        await writeAll(fresh, order);
        await logEvent({ ...meta, type: action.type, action });
        state = fresh;
        seq = meta.seq;
        broadcast({ type: 'reload' });
        return { reload: true, seq };
      }
      const next = reducer(state, action, meta);
      await writeDiff(state, next, order, { ...meta, type: action.type, action });
      state = next;
      seq = meta.seq;
      broadcast({ type: 'action', action, meta });
      return { meta };
    });
    log(`action ${action.type}`, { seq, actor });
    send(res, 200, result);
  } catch (e) {
    log(`action ${action.type} failed`, { error: (e as Error).message });
    send(res, 500, { error: 'Could not save the change. Nothing was applied.' });
  }
}

function handleEvents(req: http.IncomingMessage, res: http.ServerResponse) {
  res.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no', // nginx: do not buffer the stream
  });
  res.write(`: connected seq=${seq}\n\n`);
  clients.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  req.on('close', () => {
    clearInterval(ping);
    clients.delete(res);
  });
}

async function handleAudit(url: URL, res: http.ServerResponse) {
  const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit') ?? 100)));
  const { rows } = await pool.query('SELECT seq, at, actor, type, action FROM events ORDER BY seq DESC LIMIT $1', [limit]);
  send(res, 200, { events: rows });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const route = `${req.method} ${url.pathname}`;
  (async () => {
    switch (route) {
      case 'GET /api/health':
        return send(res, 200, { ok: true, seq, dataVersion: state.version, clients: clients.size });
      case 'GET /api/state':
        return send(res, 200, { state, seq });
      case 'POST /api/actions':
        return handleAction(req, res);
      case 'GET /api/events':
        return handleEvents(req, res);
      case 'GET /api/audit':
        return handleAudit(url, res);
      default:
        return send(res, 404, { error: 'Not found' });
    }
  })().catch((e) => {
    log(`${route} failed`, { error: (e as Error).message });
    if (!res.headersSent) send(res, 500, { error: 'Server error' });
  });
});

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  await migrate();
  const loaded = await loadState();
  if (loaded) {
    state = loaded.state;
    seq = loaded.seq;
    order = loaded.order;
    if (state.version !== DATA_VERSION) log(`warning: database holds data version ${state.version}, app expects ${DATA_VERSION}. Use "Reset demo data" to reseed.`);
    log(`loaded ${state.assets.length} assets, ${state.rentals.length} rentals, seq ${seq}`);
  } else {
    state = buildSeed();
    await writeAll(state, order);
    log(`empty database: seeded ${state.assets.length} assets, ${state.rentals.length} rentals`);
  }
  server.listen(PORT, HOST, () => log(`BranchLink API listening on http://${HOST}:${PORT}`));
}

function shutdown() {
  log('shutting down');
  for (const c of clients) c.end();
  server.close(() => pool.end().then(() => process.exit(0)));
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
