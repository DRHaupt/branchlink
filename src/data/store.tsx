import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { buildSeed, DATA_VERSION } from './seed';
import { describeAction } from '../lib/describe';
import type { DataState, Rental } from './types';
import { deriveAlerts } from '../lib/alerts';
import { LOCAL_ACTIONS, reducer, type Action, type ActionMeta } from './reducer';
import { api, ApiError } from '../lib/api';
import { validateAction } from './validate';

export type { Action } from './reducer';

const STORAGE_KEY = 'branchlink.data';
const USER_KEY = 'branchlink.user';

/** 'server': shared data from the API. 'local': demo data kept in this browser only. */
export type SyncMode = 'server' | 'local';

function loadLocal(): DataState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DataState;
      if (parsed.version === DATA_VERSION) return parsed;
    }
  } catch {
    /* storage unavailable – fall through to seed */
  }
  return buildSeed();
}

function savedUser() {
  try {
    return localStorage.getItem(USER_KEY);
  } catch {
    return null;
  }
}

type Internal =
  | { kind: 'hydrate'; data: DataState; seq: number }
  | { kind: 'apply'; action: Action; meta: ActionMeta }
  | { kind: 'user'; userId: string };

interface Replica {
  data: DataState | null;
  seq: number;
}

function replicaReducer(r: Replica, m: Internal): Replica {
  switch (m.kind) {
    case 'hydrate': {
      const u = savedUser();
      // Data saved before flags existed has no flags list.
      const base = { ...m.data, flags: m.data.flags ?? [], slaPolicies: m.data.slaPolicies ?? [] };
      const data = u && base.users.some((x) => x.id === u) ? { ...base, currentUserId: u } : base;
      return { data, seq: m.seq };
    }
    case 'apply':
      if (!r.data || m.meta.seq <= r.seq) return r; // already applied (own echo or replay)
      return { data: reducer(r.data, m.action, m.meta), seq: m.meta.seq };
    case 'user':
      return r.data ? { ...r, data: { ...r.data, currentUserId: m.userId } } : r;
  }
}

/** One change as people see it: who, when, and what in plain words. */
export interface ChangeEntry {
  seq: number;
  at: string;
  actor: string;
  type: Action['type'];
  text: string;
  link?: string;
}

interface Store {
  feed: ChangeEntry[];
  state: DataState;
  dispatch: (action: Action) => void;
  newId: (prefix: string) => string;
  mode: SyncMode;
  syncError: string | null;
}

const Ctx = createContext<Store | null>(null);

let idSeq = 0;
const clientId = Math.random().toString(36).slice(2, 7);
const makeId = (p: string) => `${p}-${Date.now().toString(36)}${clientId}${(idSeq++).toString(36)}`;

async function fetchState(): Promise<{ state: DataState; seq: number }> {
  return api<{ state: DataState; seq: number }>('/api/state');
}

/**
 * Holds the shared data. In server mode it mirrors the API and applies live
 * changes from everyone; in local mode it keeps demo data in this browser.
 */
export function DataProvider({ children, mode, onUnauthorized }: { children: ReactNode; mode: 'server' | 'local'; onUnauthorized: () => void }) {
  const [replica, send] = useReducer(replicaReducer, { data: null, seq: 0 });
  const [syncError, setSyncError] = useState<string | null>(null);
  const [feed, setFeed] = useState<ChangeEntry[]>([]);
  /** Describe a change against the state just before it, so removed records still have names. */
  const record = useCallback((action: Action, meta: ActionMeta, before: DataState | null) => {
    if (!before || action.type === 'reset') return;
    const d = describeAction(before, action);
    setFeed((f) => (f.some((x) => x.seq === meta.seq) ? f : [{ seq: meta.seq, at: meta.at, actor: meta.actor, type: action.type, ...d }, ...f].slice(0, 300)));
  }, []);
  const latest = useRef(replica);
  latest.current = replica;
  const unauthorized = useRef(onUnauthorized);
  unauthorized.current = onUnauthorized;

  const fail = useCallback((err: unknown, prefix: string) => {
    if (err instanceof ApiError && (err.status === 401 || err.status === 403) && /sign in|temporary password/i.test(err.message)) {
      unauthorized.current();
      return;
    }
    setSyncError(`${prefix}${err instanceof Error ? err.message : String(err)}`);
  }, []);

  const refetch = useCallback(async () => {
    try {
      const r = await fetchState();
      send({ kind: 'hydrate', data: r.state, seq: r.seq });
      setSyncError(null);
    } catch (e) {
      fail(e, '');
    }
  }, [fail]);

  useEffect(() => {
    if (mode === 'local') send({ kind: 'hydrate', data: loadLocal(), seq: 0 });
    else refetch();
  }, [mode, refetch]);

  // Live updates from other users.
  useEffect(() => {
    if (mode !== 'server') return;
    const es = new EventSource('/api/events');
    let opened = false;
    es.onopen = () => {
      if (opened) refetch(); // reconnected: catch up on anything missed
      opened = true;
      setSyncError(null);
    };
    es.onerror = () => {
      setSyncError('Connection to the server lost. Reconnecting…');
      // The stream also closes when the session ends; check before retrying forever.
      api('/api/auth/me').catch((e) => fail(e, ''));
    };
    es.onmessage = (e) => {
      const msg = JSON.parse(e.data) as { type: 'action'; action: Action; meta: ActionMeta } | { type: 'reload' };
      if (msg.type === 'reload') {
        refetch();
        return;
      }
      const cur = latest.current.seq;
      if (msg.meta.seq === cur + 1) {
        record(msg.action, msg.meta, latest.current.data);
        send({ kind: 'apply', action: msg.action, meta: msg.meta });
      }
      else if (msg.meta.seq > cur + 1) refetch();
    };
    return () => es.close();
  }, [mode, refetch, fail, record]);

  // Browser-only persistence for local mode.
  useEffect(() => {
    if (mode !== 'local' || !replica.data) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(replica.data));
    } catch {
      /* ignore */
    }
  }, [mode, replica.data]);

  const dispatch = useCallback(
    (action: Action) => {
      const cur = latest.current;
      if (!cur.data) return;
      if (LOCAL_ACTIONS.has(action.type)) {
        if (action.type === 'switchUser') {
          try {
            localStorage.setItem(USER_KEY, action.userId);
          } catch {
            /* ignore */
          }
          send({ kind: 'user', userId: action.userId });
        }
        return;
      }
      const actor = cur.data.currentUserId;
      if (mode === 'local') {
        const problem = validateAction(cur.data, action);
        if (problem) {
          setSyncError(`Change not saved: ${problem}`);
          return;
        }
        if (action.type === 'reset') send({ kind: 'hydrate', data: { ...buildSeed(), currentUserId: actor }, seq: 0 });
        // Time-based seq keeps generated ids unique across page reloads in browser-only mode.
        else {
          const meta = { seq: Math.max(cur.seq + 1, Date.now()), at: new Date().toISOString(), actor };
          record(action, meta, cur.data);
          send({ kind: 'apply', action, meta });
        }
        return;
      }
      api<{ reload?: boolean; meta?: ActionMeta }>('/api/actions', { body: { action } })
        .then((body) => {
          if (body.reload) refetch();
          else if (body.meta) {
            const seqNow = latest.current.seq;
            if (body.meta.seq === seqNow + 1) {
              record(action, body.meta, latest.current.data);
              send({ kind: 'apply', action, meta: body.meta });
            }
            else if (body.meta.seq > seqNow + 1) refetch();
          }
          setSyncError(null);
        })
        .catch((err) => fail(err, 'Change not saved: '));
    },
    [mode, refetch, fail, record],
  );

  const value = useMemo(
    () => (replica.data ? { state: replica.data, dispatch, newId: makeId, mode, syncError, feed } : null),
    [replica.data, dispatch, mode, syncError, feed],
  );

  if (!value) {
    return (
      <div className="boot">
        <span className="boot-mark" />
        Loading BranchLink
      </div>
    );
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside DataProvider');
  return s;
}

export function useLookups() {
  const { state } = useStore();
  return useMemo(() => {
    const branch = new Map(state.branches.map((b) => [b.id, b]));
    const user = new Map(state.users.map((u) => [u.id, u]));
    const customer = new Map(state.customers.map((c) => [c.id, c]));
    const category = new Map(state.categories.map((c) => [c.id, c]));
    const asset = new Map(state.assets.map((a) => [a.id, a]));
    const rental = new Map(state.rentals.map((r) => [r.id, r]));
    const rentalsByCustomer = new Map<string, Rental[]>();
    const rentalsByAsset = new Map<string, Rental[]>();
    for (const r of state.rentals) {
      (rentalsByCustomer.get(r.customerId) ?? rentalsByCustomer.set(r.customerId, []).get(r.customerId)!).push(r);
      (rentalsByAsset.get(r.assetId) ?? rentalsByAsset.set(r.assetId, []).get(r.assetId)!).push(r);
    }
    const byStartDesc = (x: Rental, y: Rental) => y.start.localeCompare(x.start);
    rentalsByCustomer.forEach((l) => l.sort(byStartDesc));
    rentalsByAsset.forEach((l) => l.sort(byStartDesc));
    const truck = new Map(state.trucks.map((t) => [t.id, t]));
    return { branch, user, customer, category, asset, rental, truck, rentalsByCustomer, rentalsByAsset, me: user.get(state.currentUserId)! };
  }, [state]);
}

/** Early warnings derived from current state, plus which are acknowledged. */
export function useAlerts() {
  const { state } = useStore();
  return useMemo(() => {
    const all = deriveAlerts(state);
    const open = all.filter((a) => !state.alertAcks[a.key]);
    return { all, open, acks: state.alertAcks };
  }, [state]);
}
