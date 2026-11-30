import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { buildSeed, DATA_VERSION } from './seed';
import type { DataState, Rental } from './types';
import { deriveAlerts } from '../lib/alerts';
import { LOCAL_ACTIONS, reducer, type Action, type ActionMeta } from './reducer';

export type { Action } from './reducer';

const STORAGE_KEY = 'branchlink.data';
const USER_KEY = 'branchlink.user';

/** 'server': shared data from the API. 'local': demo data kept in this browser only. */
export type SyncMode = 'loading' | 'server' | 'local';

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
      const data = u && m.data.users.some((x) => x.id === u) ? { ...m.data, currentUserId: u } : m.data;
      return { data, seq: m.seq };
    }
    case 'apply':
      if (!r.data || m.meta.seq <= r.seq) return r; // already applied (own echo or replay)
      return { data: reducer(r.data, m.action, m.meta), seq: m.meta.seq };
    case 'user':
      return r.data ? { ...r, data: { ...r.data, currentUserId: m.userId } } : r;
  }
}

interface Store {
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

async function fetchState(): Promise<{ state: DataState; seq: number } | null> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    const res = await fetch('/api/state', { signal: ctrl.signal, headers: { accept: 'application/json' } });
    clearTimeout(t);
    if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) return null;
    return (await res.json()) as { state: DataState; seq: number };
  } catch {
    return null;
  }
}

export function DataProvider({ children }: { children: ReactNode }) {
  const [replica, send] = useReducer(replicaReducer, { data: null, seq: 0 });
  const [mode, setMode] = useState<SyncMode>('loading');
  const [syncError, setSyncError] = useState<string | null>(null);
  const latest = useRef(replica);
  latest.current = replica;

  const refetch = useCallback(async () => {
    const r = await fetchState();
    if (r) {
      send({ kind: 'hydrate', data: r.state, seq: r.seq });
      setSyncError(null);
    }
    return !!r;
  }, []);

  // Startup: use the API when it answers, otherwise fall back to browser-only demo data.
  useEffect(() => {
    let cancelled = false;
    fetchState().then((r) => {
      if (cancelled) return;
      if (r) {
        send({ kind: 'hydrate', data: r.state, seq: r.seq });
        setMode('server');
      } else {
        send({ kind: 'hydrate', data: loadLocal(), seq: 0 });
        setMode('local');
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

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
    es.onerror = () => setSyncError('Connection to the server lost. Reconnecting…');
    es.onmessage = (e) => {
      const msg = JSON.parse(e.data) as { type: 'action'; action: Action; meta: ActionMeta } | { type: 'reload' };
      if (msg.type === 'reload') {
        refetch();
        return;
      }
      const cur = latest.current.seq;
      if (msg.meta.seq === cur + 1) send({ kind: 'apply', action: msg.action, meta: msg.meta });
      else if (msg.meta.seq > cur + 1) refetch();
    };
    return () => es.close();
  }, [mode, refetch]);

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
        if (action.type === 'reset') send({ kind: 'hydrate', data: { ...buildSeed(), currentUserId: actor }, seq: 0 });
        // Time-based seq keeps generated ids unique across page reloads in browser-only mode.
        else send({ kind: 'apply', action, meta: { seq: Math.max(cur.seq + 1, Date.now()), at: new Date().toISOString(), actor } });
        return;
      }
      fetch('/api/actions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-user-id': actor },
        body: JSON.stringify({ action }),
      })
        .then(async (res) => {
          const body = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(body.error ?? `Server returned ${res.status}`);
          if (body.reload) refetch();
          else if (body.meta) {
            const seqNow = latest.current.seq;
            if (body.meta.seq === seqNow + 1) send({ kind: 'apply', action, meta: body.meta });
            else if (body.meta.seq > seqNow + 1) refetch();
          }
          setSyncError(null);
        })
        .catch((err: Error) => setSyncError(`Change not saved: ${err.message}`));
    },
    [mode, refetch],
  );

  const value = useMemo(
    () => (replica.data ? { state: replica.data, dispatch, newId: makeId, mode, syncError } : null),
    [replica.data, dispatch, mode, syncError],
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
