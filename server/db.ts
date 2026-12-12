import pg from 'pg';
import type { DataState } from '../src/data/types';

// Storage model: one row per record, grouped by collection, as JSONB.
// Every change is also appended to `events`, which is the audit trail.

export const COLLECTIONS = [
  'branches',
  'users',
  'customers',
  'categories',
  'assets',
  'exceptions',
  'rentals',
  'incidents',
  'interactions',
  'opportunities',
  'trucks',
  'deliveries',
  'transfers',
  'flags',
  'slaPolicies',
] as const satisfies readonly (keyof DataState)[];

type Collection = (typeof COLLECTIONS)[number];

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
});

export async function migrate() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS records (
      collection text NOT NULL,
      id text NOT NULL,
      data jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (collection, id)
    );
    CREATE TABLE IF NOT EXISTS events (
      seq bigint PRIMARY KEY,
      at timestamptz NOT NULL,
      actor text NOT NULL,
      type text NOT NULL,
      action jsonb NOT NULL
    );
    CREATE INDEX IF NOT EXISTS events_at_idx ON events (at DESC);
    CREATE TABLE IF NOT EXISTS settings (
      key text PRIMARY KEY,
      value jsonb NOT NULL
    );
  `);
}

/** Sort position of each record, keyed `collection|id`, so list order survives restarts. */
export type OrderMap = Map<string, number>;

export async function loadState(): Promise<{ state: DataState; seq: number; order: OrderMap } | null> {
  const { rows } = await pool.query<{ collection: string; id: string; data: Record<string, unknown> }>('SELECT collection, id, data FROM records');
  if (rows.length === 0) return null;
  const settings = await pool.query<{ key: string; value: unknown }>('SELECT key, value FROM settings');
  const s = Object.fromEntries(settings.rows.map((r) => [r.key, r.value])) as Record<string, unknown>;
  const state = {
    version: (s.dataVersion as number) ?? 0,
    currentUserId: (s.defaultUserId as string) ?? 'u-1',
    alertAcks: {},
  } as unknown as DataState;
  const lists = state as unknown as Record<string, Record<string, unknown>[]>;
  for (const c of COLLECTIONS) lists[c] = [];
  const order: OrderMap = new Map();
  for (const r of rows) {
    if (r.collection === 'alertAcks') {
      const { key, ...ack } = r.data as { key: string; by: string; at: string };
      state.alertAcks[key] = ack;
      continue;
    }
    const { __order, ...data } = r.data;
    order.set(`${r.collection}|${r.id}`, Number(__order ?? 0));
    lists[r.collection]?.push(data);
  }
  for (const c of COLLECTIONS) lists[c].sort((x, y) => (order.get(`${c}|${x.id}`) ?? 0) - (order.get(`${c}|${y.id}`) ?? 0));
  const seq = await pool.query<{ max: string | null }>('SELECT max(seq) AS max FROM events');
  return { state, seq: Number(seq.rows[0].max ?? 0), order };
}

type Client = pg.PoolClient;

async function upsert(client: Client, collection: string, id: string, data: unknown) {
  await client.query(
    `INSERT INTO records (collection, id, data, updated_at) VALUES ($1, $2, $3, now())
     ON CONFLICT (collection, id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
    [collection, id, JSON.stringify(data)],
  );
}

/** Replace everything with a fresh state (first boot or reset). */
export async function writeAll(state: DataState, order: OrderMap) {
  order.clear();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM records');
    for (const c of COLLECTIONS) {
      const list = state[c] as unknown as { id: string }[];
      // Batch insert for speed.
      for (let i = 0; i < list.length; i += 200) {
        const chunk = list.slice(i, i + 200);
        const values: unknown[] = [];
        const tuples = chunk.map((x, k) => {
          order.set(`${c}|${x.id}`, i + k);
          values.push(c, x.id, JSON.stringify({ ...x, __order: i + k }));
          return `($${values.length - 2}, $${values.length - 1}, $${values.length})`;
        });
        await client.query(`INSERT INTO records (collection, id, data) VALUES ${tuples.join(',')}`, values);
      }
    }
    for (const [key, ack] of Object.entries(state.alertAcks)) await upsert(client, 'alertAcks', key, { key, ...ack });
    await client.query(`INSERT INTO settings (key, value) VALUES ('dataVersion', $1), ('defaultUserId', $2)
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(state.version), JSON.stringify(state.currentUserId)]);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Persist only what an action changed. The reducer is immutable, so a record
 * that changed is a new object; unchanged records keep their identity.
 */
export async function writeDiff(prev: DataState, next: DataState, order: OrderMap, event: { seq: number; at: string; actor: string; type: string; action: unknown }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const c of COLLECTIONS) {
      const a = prev[c] as unknown as { id: string }[];
      const b = next[c] as unknown as { id: string }[];
      if (a === b) continue;
      const before = new Map(a.map((x) => [x.id, x]));
      let k = 0;
      for (let i = 0; i < b.length; i++) {
        const x = b[i];
        if (before.get(x.id) === x) continue;
        const key = `${c}|${x.id}`;
        let pos = order.get(key);
        if (pos === undefined) {
          // New record: newest-first lists prepend, others append.
          pos = i < b.length / 2 ? -(event.seq * 100 + k) : 1e9 + event.seq * 100 + k;
          k++;
          order.set(key, pos);
        }
        await upsert(client, c, x.id, { ...x, __order: pos });
      }
      const after = new Set(b.map((x) => x.id));
      for (const id of before.keys())
        if (!after.has(id)) {
          await client.query('DELETE FROM records WHERE collection = $1 AND id = $2', [c as Collection, id]);
          order.delete(`${c}|${id}`);
        }
    }
    if (prev.alertAcks !== next.alertAcks) {
      for (const [key, ack] of Object.entries(next.alertAcks)) if (prev.alertAcks[key] !== ack) await upsert(client, 'alertAcks', key, { key, ...ack });
      for (const key of Object.keys(prev.alertAcks)) if (!(key in next.alertAcks)) await client.query(`DELETE FROM records WHERE collection = 'alertAcks' AND id = $1`, [key]);
    }
    await client.query('INSERT INTO events (seq, at, actor, type, action) VALUES ($1, $2, $3, $4, $5)', [
      event.seq,
      event.at,
      event.actor,
      event.type,
      JSON.stringify(event.action),
    ]);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function logEvent(event: { seq: number; at: string; actor: string; type: string; action: unknown }) {
  await pool.query('INSERT INTO events (seq, at, actor, type, action) VALUES ($1, $2, $3, $4, $5)', [
    event.seq,
    event.at,
    event.actor,
    event.type,
    JSON.stringify(event.action),
  ]);
}
