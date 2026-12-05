import type { Contact, Customer, Rental, User, Delivery, Transfer, Asset, DataState, ExceptionStatus, Incident, Interaction, OppStage, Opportunity, OpsException, Readiness, RentalStatus } from './types';
import { readinessMeta } from '../lib/meta';

// Pure, deterministic state transitions shared by the browser and the API server.

export type Action =
  | { type: 'setReadiness'; assetId: string; readiness: Readiness; note: string }
  | { type: 'setTransferEligible'; assetId: string; value: boolean }
  | { type: 'addAssetNote'; assetId: string; note: string }
  | { type: 'createException'; exception: OpsException }
  | { type: 'assignException'; id: string; ownerId: string | null }
  | { type: 'setExceptionStatus'; id: string; status: ExceptionStatus; resolution?: string }
  | { type: 'commentException'; id: string; text: string }
  | { type: 'logInteraction'; interaction: Interaction }
  | { type: 'addCustomer'; customer: Customer }
  | { type: 'updateCustomer'; id: string; patch: Partial<Pick<Customer, 'name' | 'phone' | 'industry' | 'city' | 'homeBranchId' | 'accountManagerId'>> }
  | { type: 'saveContact'; customerId: string; contact: Contact }
  | { type: 'removeContact'; customerId: string; contactId: string }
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
  | { type: 'upsertUser'; user: User }
  | { type: 'addAsset'; asset: Asset }
  | { type: 'checkOut'; assetId: string; rental: Rental; replacesReservationId?: string }
  | { type: 'checkIn'; assetId: string; rentalId: string; hours: number; result: 'pass' | 'pass_notes' | 'fail'; notes?: string; bay?: string }
  | { type: 'switchUser'; userId: string }
  | { type: 'reset' };

/**
 * Metadata the server stamps on every action. Timestamps and generated ids come
 * from here, never from the clock, so every replica applying the same action
 * ends up with identical state.
 */
export interface ActionMeta {
  seq: number;
  at: string;
  actor: string;
}

/** Actions that only affect this browser and are never sent to the server. */
export const LOCAL_ACTIONS = new Set<Action['type']>(['switchUser']);

function updateAsset(state: DataState, id: string, fn: (a: Asset) => Asset): DataState {
  return { ...state, assets: state.assets.map((a) => (a.id === id ? fn(a) : a)) };
}

function updateException(state: DataState, id: string, fn: (e: OpsException) => OpsException, now: string): DataState {
  return {
    ...state,
    exceptions: state.exceptions.map((e) => (e.id === id ? { ...fn(e), updatedAt: now } : e)),
  };
}

export function reducer(state: DataState, action: Action, meta: ActionMeta): DataState {
  const now = meta.at;
  const me = meta.actor;
  let n = 0;
  const uid = (p: string) => `${p}-${meta.seq.toString(36)}-${(n++).toString(36)}`;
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
      }), now);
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
      }), now);
    case 'commentException':
      return updateException(state, action.id, (e) => ({
        ...e,
        events: [...e.events, { id: uid('ev'), at: now, userId: me, kind: 'comment', text: action.text }],
      }), now);
    case 'addCustomer':
      return { ...state, customers: [...state.customers, action.customer] };
    case 'updateCustomer':
      return { ...state, customers: state.customers.map((c) => (c.id === action.id ? { ...c, ...action.patch } : c)) };
    case 'saveContact':
      return {
        ...state,
        customers: state.customers.map((c) => {
          if (c.id !== action.customerId) return c;
          const list = c.contacts ?? [];
          const exists = list.some((x) => x.id === action.contact.id);
          let contacts = exists ? list.map((x) => (x.id === action.contact.id ? action.contact : x)) : [...list, action.contact];
          // Exactly one primary contact: the one just marked, or the first if none is.
          if (action.contact.primary) contacts = contacts.map((x) => ({ ...x, primary: x.id === action.contact.id }));
          if (!contacts.some((x) => x.primary) && contacts.length) contacts = contacts.map((x, i) => ({ ...x, primary: i === 0 }));
          const primary = contacts.find((x) => x.primary);
          return { ...c, contacts, contact: primary?.name ?? c.contact };
        }),
      };
    case 'removeContact':
      return {
        ...state,
        customers: state.customers.map((c) => {
          if (c.id !== action.customerId) return c;
          let contacts = (c.contacts ?? []).filter((x) => x.id !== action.contactId);
          if (contacts.length && !contacts.some((x) => x.primary)) contacts = contacts.map((x, i) => ({ ...x, primary: i === 0 }));
          return { ...c, contacts, contact: contacts.find((x) => x.primary)?.name ?? '' };
        }),
      };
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
    case 'addAsset':
      return { ...state, assets: [...state.assets, action.asset] };
    case 'checkOut': {
      const r = action.rental;
      const customer = state.customers.find((c) => c.id === r.customerId);
      const replaced = action.replacesReservationId ? state.rentals.find((x) => x.id === action.replacesReservationId) : undefined;
      const rental: Rental = replaced ? { ...replaced, ...r, id: replaced.id, rentalNo: replaced.rentalNo, createdAt: replaced.createdAt, status: 'active' } : { ...r, status: 'active' };
      const rentals = replaced ? state.rentals.map((x) => (x.id === replaced.id ? rental : x)) : [...state.rentals, rental];
      const next = updateAsset(state, action.assetId, (a) => ({
        ...a,
        rentalStatus: 'on_rent',
        customerId: rental.customerId,
        rentalNo: rental.rentalNo,
        expectedReturn: rental.end,
        location: rental.jobsite,
        bay: undefined,
        reservations: a.reservations.filter((x) => x.id !== action.replacesReservationId),
        dataUpdatedAt: now,
        activity: [{ id: uid('ac'), at: now, userId: me, action: 'Checked out on rental', detail: `${rental.rentalNo}, ${customer?.name ?? ''}` }, ...a.activity],
      }));
      return { ...next, rentals };
    }
    case 'checkIn': {
      const rental = state.rentals.find((x) => x.id === action.rentalId);
      const customer = rental ? state.customers.find((c) => c.id === rental.customerId) : undefined;
      const by = state.users.find((u) => u.id === me)?.name ?? 'Unknown';
      const notes = action.notes?.trim() || undefined;
      const rentals = state.rentals.map((x) =>
        x.id === action.rentalId
          ? { ...x, status: 'returned' as const, returnedAt: now, inspection: { date: now, result: action.result, by, notes }, releasedAt: action.result === 'fail' ? undefined : now }
          : x,
      );
      const next = updateAsset(state, action.assetId, (a) => {
        const branch = state.branches.find((b) => b.id === a.branchId)?.name ?? '';
        const readiness: Readiness = action.result === 'fail' ? 'oos' : action.result === 'pass_notes' ? 'review' : a.readiness === 'advisory' ? 'advisory' : 'ready';
        return {
          ...a,
          rentalStatus: action.result === 'fail' ? 'in_shop' : a.reservations.length ? 'reserved' : 'available',
          readiness,
          readinessNote: action.result === 'pass' ? (readiness === 'advisory' ? a.readinessNote : undefined) : notes,
          customerId: undefined,
          rentalNo: undefined,
          expectedReturn: undefined,
          location: `${branch} ${action.result === 'fail' ? 'shop' : 'yard'}`,
          bay: action.bay?.trim() || undefined,
          hours: Math.max(a.hours, action.hours),
          transferEligible: action.result === 'fail' ? false : a.transferEligible,
          dataUpdatedAt: now,
          inspections: [{ id: uid('in'), date: now, kind: 'Post-rental', result: action.result, by, notes }, ...a.inspections],
          activity: [
            { id: uid('ac'), at: now, userId: me, action: `Checked in from ${customer?.name ?? 'rental'}`, detail: `${rental?.rentalNo ?? ''}, inspection ${action.result === 'pass' ? 'passed' : action.result === 'pass_notes' ? 'passed with notes' : 'failed'}` },
            ...a.activity,
          ],
        };
      });
      return { ...next, rentals };
    }
    case 'upsertUser':
      return state.users.some((u) => u.id === action.user.id)
        ? { ...state, users: state.users.map((u) => (u.id === action.user.id ? action.user : u)) }
        : { ...state, users: [...state.users, action.user] };
    case 'switchUser':
      return { ...state, currentUserId: action.userId };
    case 'reset':
      // Handled by the caller: the server reseeds the database, local mode rebuilds the seed.
      return state;
  }
}

