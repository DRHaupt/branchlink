import crypto from 'node:crypto';
import type http from 'node:http';
import { pool } from './db';

// Local email/password accounts and cookie sessions.
// Accounts live outside DataState so credentials never reach the browser.
// `provider` is there so Microsoft Entra ID sign-in can be added without a schema change.

export const SESSION_COOKIE = 'bl_session';
const SESSION_DAYS = 7;
const MIN_PASSWORD = 10;

export interface Account {
  userId: string;
  email: string;
  isAdmin: boolean;
  active: boolean;
  mustChangePassword: boolean;
  provider: string;
  lastLoginAt: string | null;
  createdAt: string;
}

export async function migrateAuth() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS accounts (
      user_id text PRIMARY KEY,
      email text NOT NULL,
      password_hash text,
      provider text NOT NULL DEFAULT 'local',
      external_id text,
      is_admin boolean NOT NULL DEFAULT false,
      active boolean NOT NULL DEFAULT true,
      must_change_password boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now(),
      last_login_at timestamptz
    );
    CREATE UNIQUE INDEX IF NOT EXISTS accounts_email_idx ON accounts (lower(email));
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash text PRIMARY KEY,
      user_id text NOT NULL REFERENCES accounts (user_id) ON DELETE CASCADE,
      created_at timestamptz NOT NULL DEFAULT now(),
      expires_at timestamptz NOT NULL,
      last_seen_at timestamptz NOT NULL DEFAULT now(),
      ip text,
      user_agent text
    );
    CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id);
  `);
  await pool.query('DELETE FROM sessions WHERE expires_at < now()');
}

// ---------- Passwords ----------

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

export function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  return new Promise((resolve, reject) =>
    crypto.scrypt(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p }, (err, key) =>
      err ? reject(err) : resolve(`scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`),
    ),
  );
}

export function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = stored?.split('$');
    if (!parts || parts.length !== 6 || parts[0] !== 'scrypt') {
      // Still do the work so timing doesn't reveal whether the account exists.
      crypto.scrypt(password, 'x', SCRYPT.keylen, () => resolve(false));
      return;
    }
    const [, N, r, p, salt, key] = parts;
    const expected = Buffer.from(key, 'base64');
    crypto.scrypt(password, Buffer.from(salt, 'base64'), expected.length, { N: Number(N), r: Number(r), p: Number(p) }, (err, derived) => {
      resolve(!err && crypto.timingSafeEqual(derived, expected));
    });
  });
}

export function passwordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (password.length > 200) return 'Use 200 characters or fewer.';
  if (/^(.)\1+$/.test(password)) return 'Use more than one repeated character.';
  return null;
}

/** Readable temporary password, e.g. "kq7m-x3vp-9tdh". Shown once to an administrator. */
export function temporaryPassword() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(12);
  const chars = [...bytes].map((b) => alphabet[b % alphabet.length]);
  return `${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}`;
}

// ---------- Accounts ----------

type Row = {
  user_id: string;
  email: string;
  password_hash: string | null;
  provider: string;
  is_admin: boolean;
  active: boolean;
  must_change_password: boolean;
  created_at: Date;
  last_login_at: Date | null;
};

function toAccount(r: Row): Account {
  return {
    userId: r.user_id,
    email: r.email,
    isAdmin: r.is_admin,
    active: r.active,
    mustChangePassword: r.must_change_password,
    provider: r.provider,
    lastLoginAt: r.last_login_at ? r.last_login_at.toISOString() : null,
    createdAt: r.created_at.toISOString(),
  };
}

export async function listAccounts(): Promise<Account[]> {
  const { rows } = await pool.query<Row>('SELECT * FROM accounts ORDER BY created_at');
  return rows.map(toAccount);
}

export async function getAccount(userId: string): Promise<Account | null> {
  const { rows } = await pool.query<Row>('SELECT * FROM accounts WHERE user_id = $1', [userId]);
  return rows[0] ? toAccount(rows[0]) : null;
}

export async function countAccounts() {
  const { rows } = await pool.query<{ n: string }>('SELECT count(*) AS n FROM accounts');
  return Number(rows[0].n);
}

export async function createAccount(userId: string, email: string, isAdmin: boolean) {
  const temp = temporaryPassword();
  await pool.query(
    `INSERT INTO accounts (user_id, email, password_hash, is_admin, must_change_password) VALUES ($1, $2, $3, $4, true)`,
    [userId, email.trim().toLowerCase(), await hashPassword(temp), isAdmin],
  );
  return temp;
}

export async function emailTaken(email: string, exceptUserId?: string) {
  const { rows } = await pool.query('SELECT 1 FROM accounts WHERE lower(email) = lower($1) AND user_id <> $2', [email.trim(), exceptUserId ?? '']);
  return rows.length > 0;
}

export async function updateAccount(userId: string, patch: { email?: string; isAdmin?: boolean; active?: boolean }) {
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (patch.email !== undefined) {
    vals.push(patch.email.trim().toLowerCase());
    sets.push(`email = $${vals.length}`);
  }
  if (patch.isAdmin !== undefined) {
    vals.push(patch.isAdmin);
    sets.push(`is_admin = $${vals.length}`);
  }
  if (patch.active !== undefined) {
    vals.push(patch.active);
    sets.push(`active = $${vals.length}`);
  }
  if (!sets.length) return;
  vals.push(userId);
  await pool.query(`UPDATE accounts SET ${sets.join(', ')} WHERE user_id = $${vals.length}`, vals);
  if (patch.active === false) await revokeSessions(userId);
}

export async function resetPassword(userId: string) {
  const temp = temporaryPassword();
  await pool.query('UPDATE accounts SET password_hash = $1, must_change_password = true WHERE user_id = $2', [await hashPassword(temp), userId]);
  await revokeSessions(userId);
  return temp;
}

export async function setPassword(userId: string, password: string, keepSessionHash?: string) {
  await pool.query('UPDATE accounts SET password_hash = $1, must_change_password = false WHERE user_id = $2', [await hashPassword(password), userId]);
  // Sign out other devices; keep the one that made the change.
  await pool.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [userId, keepSessionHash ?? '']);
}

export async function activeAdminCount() {
  const { rows } = await pool.query<{ n: string }>('SELECT count(*) AS n FROM accounts WHERE is_admin AND active');
  return Number(rows[0].n);
}

// ---------- Sessions ----------

const hashToken = (t: string) => crypto.createHash('sha256').update(t).digest('hex');

/** Called when sessions for a user are revoked, so live streams can be closed. */
export const onRevoke = new Set<(userId: string) => void>();

export async function revokeSessions(userId: string) {
  await pool.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
  for (const fn of onRevoke) fn(userId);
}

export async function createSession(userId: string, req: http.IncomingMessage) {
  const token = crypto.randomBytes(32).toString('base64url');
  await pool.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at, ip, user_agent) VALUES ($1, $2, now() + interval '${SESSION_DAYS} days', $3, $4)`,
    [hashToken(token), userId, clientIp(req), String(req.headers['user-agent'] ?? '').slice(0, 200)],
  );
  await pool.query('UPDATE accounts SET last_login_at = now() WHERE user_id = $1', [userId]);
  return token;
}

export async function destroySession(token: string) {
  await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
}

export interface AuthContext {
  account: Account;
  tokenHash: string;
}

/** Resolve the signed-in account from the session cookie, renewing the session while it's in use. */
export async function authenticate(req: http.IncomingMessage): Promise<AuthContext | null> {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) return null;
  const tokenHash = hashToken(token);
  const { rows } = await pool.query<Row & { last_seen_at: Date }>(
    `SELECT a.*, s.last_seen_at FROM sessions s JOIN accounts a ON a.user_id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now() AND a.active`,
    [tokenHash],
  );
  const row = rows[0];
  if (!row) return null;
  if (Date.now() - row.last_seen_at.getTime() > 10 * 60_000) {
    await pool.query(`UPDATE sessions SET last_seen_at = now(), expires_at = now() + interval '${SESSION_DAYS} days' WHERE token_hash = $1`, [tokenHash]);
  }
  return { account: toAccount(row), tokenHash };
}

// ---------- HTTP helpers ----------

export function readCookie(req: http.IncomingMessage, name: string) {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

function isHttps(req: http.IncomingMessage) {
  return req.headers['x-forwarded-proto'] === 'https';
}

export function sessionCookie(req: http.IncomingMessage, token: string) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${isHttps(req) ? '; Secure' : ''}`;
}

export function clearCookie(req: http.IncomingMessage) {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isHttps(req) ? '; Secure' : ''}`;
}

export function clientIp(req: http.IncomingMessage) {
  return String(req.headers['x-real-ip'] ?? req.socket.remoteAddress ?? '');
}

// ---------- Sign-in throttling ----------

const WINDOW = 15 * 60_000;
const MAX_FAILURES = 8;
const failures = new Map<string, number[]>();

function recent(key: string) {
  const now = Date.now();
  const list = (failures.get(key) ?? []).filter((t) => now - t < WINDOW);
  failures.set(key, list);
  return list;
}

export function isThrottled(ip: string, email: string) {
  return recent(`ip:${ip}`).length >= MAX_FAILURES * 3 || recent(`em:${email.toLowerCase()}`).length >= MAX_FAILURES;
}

export function recordFailure(ip: string, email: string) {
  recent(`ip:${ip}`).push(Date.now());
  recent(`em:${email.toLowerCase()}`).push(Date.now());
}

export function clearFailures(email: string) {
  failures.delete(`em:${email.toLowerCase()}`);
}
