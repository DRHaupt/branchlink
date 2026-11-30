import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, type ReactNode } from 'react';
import { buildSeed, DATA_VERSION } from './seed';
import type { Delivery, Transfer, Asset, DataState, ExceptionStatus, Incident, Interaction, OppStage, Opportunity, OpsException, Readiness, Rental, RentalStatus } from './types';
import { readinessMeta } from '../lib/meta';
import { deriveAlerts } from '../lib/alerts';

const STORAGE_KEY = 'branchlink.data';

type Action =
  | { type: 'setReadiness'; assetId: string; readiness: Readiness; note: string }
  | { type: 'setTransferEligible'; assetId: string; value: boolean }
  | { type: 'addAssetNote'; assetId: string; note: string }
  | { type: 'createException'; exception: OpsException }
  | { type: 'assignException'; id: string; ownerId: string | null }
  | { type: 'setExceptionStatus'; id: string; status: ExceptionStatus; resolution?: string }
  | { type: 'commentException'; id: string; text: string }
  | { type: 'logInteraction'; interaction: Interaction }
  | { type: 'addOpportunity'; opportunity: Opportunity }
  | { type: 'setOppStage'; id: string; stage: OppStage }
  | { type: 'addIncident'; incident: Incident }
  | { type: 'closeIncident'; id: string; resolution: string }
  | { type: 'reopenIncident'; id: string }
  | { type: 'assignIncident'; id: string; ownerId: string | null }
  | { type: 'requestTransfer'; transfer: Transfer }
  | { type: 'transferAction'; id: string; action: 'approve' | 'reject' | 'depart' | 'receive' | 'cancel'; note?: string; driver?: string; eta?: string }
  | { type: 'scheduleDelivery'; delivery: Delivery }
  | { type: 'updateDelivery'; id: string; patch: Partial<Delivery> }
  | { type: 'removeDelivery'; id: string }
  | { type: 'ackAlert'; key: string }
  | { type: 'unackAlert'; key: string }
  | { type: 'switchUser'; userId: string }
  | { type: 'reset' };

let seq = 0;
const uid = (p: string) => `${p}-${Date.now().toString(36)}${(seq++).toString(36)}`;

function updateAsset(state: DataState, id: string, fn: (a: Asset) => Asset): DataState {
  return { ...state, assets: state.assets.map((a) => (a.id === id ? fn(a) : a)) };
}

function updateException(state: DataState, id: string, fn: (e: OpsException) => OpsException): DataState {
  return {
    ...state,
    exceptions: state.exceptions.map((e) => (e.id === id ? { ...fn(e), updatedAt: new Date().toISOString() } : e)),
  };
}

function reducer(state: DataState, action: Action): DataState {
  const now = new Date().toISOString();
  const me = state.currentUserId;
  switch (action.type) {
    case 'setReadiness':
      return updateAsset(state, action.assetId, (a) => {
        let rentalStatus: RentalStatus = a.rentalStatus;
        if (action.readiness === 'oos' && a.rentalStatus === 'available') rentalStatus = 'in_shop';
        if (action.readiness !== 'oos' && action.readiness !== 'review' && a.rentalStatus === 'in_shop') rentalStatus = 'available';
        return {
          ...a,
          readiness: action.readiness,
          readinessNote: action.note || undefined,
          rentalStatus,
          transferEligible: action.readiness === 'oos' ? false : a.transferEligible,
          dataUpdatedAt: now,
          activity: [
            {
              id: uid('ac'),
              at: now,
              userId: me,
              action: `Readiness set to ${readinessMeta[action.readiness].label}`,
              detail: action.note || undefined,
            },
            ...a.activity,
          ],
        };
      });
    case 'setTransferEligible':
      return updateAsset(state, action.assetId, (a) => ({
        ...a,
        transferEligible: action.value,
        activity: [
          { id: uid('ac'), at: now, userId: me, action: action.value ? 'Marked transfer eligible' : 'Removed transfer eligibility' },
          ...a.activity,
        ],
      }));
    case 'addAssetNote':
      return updateAsset(state, action.assetId, (a) => ({
        ...a,
        activity: [{ id: uid('ac'), at: now, userId: me, action: 'Note added', detail: action.note }, ...a.activity],
      }));
    case 'createException':
      return { ...state, exceptions: [action.exception, ...state.exceptions] };
    case 'assignException': {
      const owner = state.users.find((u) => u.id === action.ownerId);
      return updateException(state, action.id, (e) => ({
        ...e,
        ownerId: action.ownerId,
        events: [
          ...e.events,
          { id: uid('ev'), at: now, userId: me, kind: 'assigned', text: owner ? `Assigned to ${owner.name}` : 'Unassigned' },
        ],
      }));
    }
    case 'setExceptionStatus':
      return updateException(state, action.id, (e) => ({
        ...e,
        status: action.status,
        resolution: action.status === 'resolved' ? action.resolution : undefined,
        events: [
          ...e.events,
          {
            id: uid('ev'),
            at: now,
            userId: me,
            kind: 'status',
            text:
              action.status === 'resolved'
                ? `Resolved${action.resolution ? ` – ${action.resolution}` : ''}`
                : `Status changed to ${action.status === 'open' ? 'Open' : 'Investigating'}`,
          },
        ],
      }));
    case 'commentException':
      return updateException(state, action.id, (e) => ({
        ...e,
        events: [...e.events, { id: uid('ev'), at: now, userId: me, kind: 'comment', text: action.text }],
      }));
    case 'logInteraction':
      return { ...state, interactions: [action.interaction, ...state.interactions] };
    case 'addOpportunity':
      return { ...state, opportunities: [action.opportunity, ...state.opportunities] };
    case 'setOppStage':
      return {
        ...state,
        opportunities: state.opportunities.map((o) => (o.id === action.id ? { ...o, stage: action.stage, updatedAt: now } : o)),
      };
    case 'addIncident':
      return { ...state, incidents: [action.incident, ...state.incidents] };
    case 'closeIncident':
      return {
        ...state,
        incidents: state.incidents.map((i) => (i.id === action.id ? { ...i, status: 'closed', closedAt: now, resolution: action.resolution } : i)),
      };
    case 'reopenIncident':
      return {
        ...state,
        incidents: state.incidents.map((i) => (i.id === action.id ? { ...i, status: 'open', closedAt: undefined, resolution: undefined } : i)),
      };
    case 'assignIncident':
      return { ...state, incidents: state.incidents.map((i) => (i.id === action.id ? { ...i, ownerId: action.ownerId } : i)) };
    case 'requestTransfer':
      return { ...state, transfers: [action.transfer, ...state.transfers] };
    case 'transferAction': {
      const t = state.transfers.find((x) => x.id === action.id);
      if (!t) return state;
      const to = state.branches.find((b) => b.id === t.toBranchId)!;
      const from = state.branches.find((b) => b.id === t.fromBranchId)!;
      const label = { approve: 'Approved', reject: 'Rejected', depart: 'Departed', receive: 'Received', cancel: 'Cancelled' }[action.action];
      const status = ({ approve: 'approved', reject: 'rejected', depart: 'in_transit', receive: 'received', cancel: 'cancelled' } as const)[action.action];
      const next: Transfer = {
        ...t,
        status,
        approvedBy: action.action === 'approve' ? me : t.approvedBy,
        driver: action.driver ?? t.driver,
        departedAt: action.action === 'depart' ? now : t.departedAt,
        eta: action.eta ?? t.eta,
        receivedAt: action.action === 'receive' ? now : t.receivedAt,
        events: [...t.events, { id: uid('tev'), at: now, userId: me, text: action.note ? `${label} – ${action.note}` : label }],
      };
      let assets = state.assets;
      if (action.action === 'depart' || action.action === 'receive') {
        assets = state.assets.map((a) => {
          if (a.id !== t.assetId) return a;
          const moving = action.action === 'depart';
          return {
            ...a,
            branchId: t.toBranchId,
            rentalStatus: moving ? 'in_transit' : 'available',
            location: moving ? `En route to ${to.name} from ${from.name}` : `${to.name} yard`,
            bay: moving ? undefined : 'Y1-A01',
            transferEligible: moving ? a.transferEligible : false,
            dataUpdatedAt: now,
            activity: [
              {
                id: uid('ac'),
                at: now,
                userId: me,
                action: moving ? `Departed on ${t.ref}` : `Received at ${to.name} on ${t.ref}`,
                detail: moving ? `${from.name} to ${to.name}${action.driver ? `, driver ${action.driver}` : ''}` : `Responsibility moved from ${from.name} to ${to.name}`,
              },
              ...a.activity,
            ],
          };
        });
      }
      return { ...state, assets, transfers: state.transfers.map((x) => (x.id === t.id ? next : x)) };
    }
    case 'scheduleDelivery':
      return { ...state, deliveries: [...state.deliveries.filter((d) => d.id !== action.delivery.id), action.delivery] };
    case 'updateDelivery':
      return { ...state, deliveries: state.deliveries.map((d) => (d.id === action.id ? { ...d, ...action.patch } : d)) };
    case 'removeDelivery':
      return { ...state, deliveries: state.deliveries.filter((d) => d.id !== action.id) };
    case 'ackAlert':
      return { ...state, alertAcks: { ...state.alertAcks, [action.key]: { by: me, at: now } } };
    case 'unackAlert': {
      const { [action.key]: _drop, ...rest } = state.alertAcks;
      void _drop;
      return { ...state, alertAcks: rest };
    }
    case 'switchUser':
      return { ...state, currentUserId: action.userId };
    case 'reset':
      return buildSeed();
  }
}

function load(): DataState {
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

interface Store {
  state: DataState;
  dispatch: React.Dispatch<Action>;
  newId: (prefix: string) => string;
}

const Ctx = createContext<Store | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, load);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* ignore */
    }
  }, [state]);

  const newId = useCallback((p: string) => uid(p), []);
  const value = useMemo(() => ({ state, dispatch, newId }), [state, newId]);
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
