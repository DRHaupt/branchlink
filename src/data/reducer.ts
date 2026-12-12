import type { SlaPolicy, FlagTarget, CreditStatus, Inspection, Priority, Truck, Contact, Customer, Rental, User, Delivery, Transfer, Asset, DataState, ExceptionStatus, Incident, Interaction, OppStage, Opportunity, OpsException, Readiness, RentalStatus } from './types';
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
  | { type: 'setCredit'; id: string; creditStatus: CreditStatus; creditLimit: number; note?: string }
  | { type: 'updateOpportunity'; id: string; patch: Partial<Pick<Opportunity, 'title' | 'categoryId' | 'units' | 'value' | 'expectedClose' | 'ownerId'>> }
  | { type: 'setExceptionPriority'; id: string; priority: Priority }
  | { type: 'updateAsset'; id: string; patch: Partial<Pick<Asset, 'assetNo' | 'serial' | 'make' | 'model' | 'year' | 'categoryId' | 'type' | 'homeBranchId' | 'bay' | 'hours' | 'nextServiceHours'>> }
  | { type: 'recordInspection'; assetId: string; kind: Inspection['kind']; result: Inspection['result']; notes?: string; date: string }
  | { type: 'recordService'; assetId: string; workOrder: string; description: string; hours: number; date: string }
  | { type: 'reserve'; rental: Rental }
  | { type: 'changeRentalDates'; rentalId: string; start?: string; end: string; note?: string }
  | { type: 'cancelReservation'; rentalId: string; reason: string }
  | { type: 'saveTruck'; truck: Truck }
  | { type: 'removeTruck'; id: string }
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
  | { type: 'setFlag'; targetType: FlagTarget; targetId: string; reason: string; reviewBy?: string }
  | { type: 'saveSlaPolicy'; policy: Pick<SlaPolicy, 'id' | 'kind' | 'key' | 'label' | 'targetHours'> }
  | { type: 'clearFlag'; targetType: FlagTarget; targetId: string; reason: string }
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


const DAY_MS = 86_400_000;

/** On-yard units show as Reserved when a booking starts within 3 days, otherwise Available. */
function yardStatus(a: Asset, now: string): Asset['rentalStatus'] {
  if (a.rentalStatus !== 'available' && a.rentalStatus !== 'reserved') return a.rentalStatus;
  const soon = new Date(now).getTime() + 3 * DAY_MS;
  return a.reservations.some((r) => new Date(r.start).getTime() <= soon) ? 'reserved' : 'available';
}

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
    case 'setReadiness': {
      // Back to rental ready closes the shop turnaround on the unit's last failed return.
      const backInFleet = action.readiness === 'ready' || action.readiness === 'advisory';
      const pending = backInFleet
        ? state.rentals.filter((r) => r.assetId === action.assetId && r.status === 'returned' && r.returnedAt && !r.releasedAt).sort((x, y) => (y.returnedAt ?? '').localeCompare(x.returnedAt ?? ''))[0]
        : undefined;
      const withRelease = pending ? { ...state, rentals: state.rentals.map((r) => (r === pending ? { ...r, releasedAt: now } : r)) } : state;
      return updateAsset(withRelease, action.assetId, (a) => {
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
    }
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
    case 'setCredit': {
      return {
        ...state,
        customers: state.customers.map((c) => (c.id === action.id ? { ...c, creditStatus: action.creditStatus, creditLimit: action.creditLimit } : c)),
      };
    }
    case 'updateOpportunity':
      return { ...state, opportunities: state.opportunities.map((o) => (o.id === action.id ? { ...o, ...action.patch, updatedAt: now } : o)) };
    case 'setExceptionPriority':
      return updateException(
        state,
        action.id,
        (e) => ({ ...e, priority: action.priority, events: [...e.events, { id: uid('ev'), at: now, userId: me, kind: 'status', text: `Priority set to ${action.priority}` }] }),
        now,
      );
    case 'updateAsset':
      return updateAsset(state, action.id, (a) => ({
        ...a,
        ...action.patch,
        dataUpdatedAt: now,
        activity: [{ id: uid('ac'), at: now, userId: me, action: 'Details edited', detail: Object.keys(action.patch).join(', ') }, ...a.activity],
      }));
    case 'recordInspection':
      return updateAsset(state, action.assetId, (a) => {
        const by = state.users.find((u) => u.id === me)?.name ?? 'Unknown';
        const annual = action.kind === 'Annual' || action.kind === 'CVIP';
        const passed = action.result !== 'fail';
        const readiness: Readiness = !passed ? 'oos' : action.result === 'pass_notes' ? 'review' : a.readiness === 'oos' || a.readiness === 'review' ? a.readiness : 'ready';
        return {
          ...a,
          lastInspection: annual && passed ? action.date : a.lastInspection,
          inspectionDue: annual && passed ? new Date(new Date(action.date).getTime() + 365 * DAY_MS).toISOString() : a.inspectionDue,
          readiness,
          readinessNote: action.result === 'pass' ? (readiness === a.readiness ? a.readinessNote : undefined) : action.notes?.trim() || a.readinessNote,
          rentalStatus: !passed && a.rentalStatus === 'available' ? 'in_shop' : a.rentalStatus,
          transferEligible: passed ? a.transferEligible : false,
          dataUpdatedAt: now,
          inspections: [{ id: uid('in'), date: action.date, kind: action.kind, result: action.result, by, notes: action.notes?.trim() || undefined }, ...a.inspections],
          activity: [
            { id: uid('ac'), at: now, userId: me, action: `${action.kind} inspection ${passed ? (action.result === 'pass' ? 'passed' : 'passed with notes') : 'failed'}`, detail: action.notes?.trim() || undefined },
            ...a.activity,
          ],
        };
      });
    case 'recordService':
      return updateAsset(state, action.assetId, (a) => {
        const by = state.users.find((u) => u.id === me)?.name ?? 'Unknown';
        return {
          ...a,
          hours: Math.max(a.hours, action.hours),
          nextServiceHours: Math.max(a.hours, action.hours) + 250,
          dataUpdatedAt: now,
          services: [{ id: uid('sv'), date: action.date, workOrder: action.workOrder.trim(), description: action.description.trim(), hours: action.hours, by }, ...a.services],
          activity: [{ id: uid('ac'), at: now, userId: me, action: 'Service recorded', detail: `${action.workOrder.trim()}, ${action.description.trim()}` }, ...a.activity],
        };
      });
    case 'reserve': {
      const r: Rental = { ...action.rental, status: 'reserved' };
      const customer = state.customers.find((c) => c.id === r.customerId);
      const next = updateAsset(state, r.assetId, (a) => {
        const withRes = { ...a, reservations: [...a.reservations, { id: r.id, customerId: r.customerId, start: r.start, end: r.end, jobsite: r.jobsite }].sort((x, y) => x.start.localeCompare(y.start)) };
        return {
          ...withRes,
          rentalStatus: yardStatus(withRes, now),
          activity: [{ id: uid('ac'), at: now, userId: me, action: 'Reserved', detail: `${r.rentalNo}, ${customer?.name ?? ''}, from ${r.start.slice(0, 10)}` }, ...a.activity],
        };
      });
      return { ...next, rentals: [...state.rentals, r] };
    }
    case 'changeRentalDates': {
      const r = state.rentals.find((x) => x.id === action.rentalId);
      if (!r) return state;
      const start = r.status === 'reserved' && action.start ? action.start : r.start;
      const rentals = state.rentals.map((x) => (x.id === r.id ? { ...x, start, end: action.end } : x));
      const next = updateAsset(state, r.assetId, (a) => {
        const reservations = a.reservations.map((x) => (x.id === r.id ? { ...x, start, end: action.end } : x)).sort((x, y) => x.start.localeCompare(y.start));
        const updated = { ...a, reservations, expectedReturn: r.status === 'active' ? action.end : a.expectedReturn };
        return {
          ...updated,
          rentalStatus: yardStatus(updated, now),
          activity: [
            { id: uid('ac'), at: now, userId: me, action: r.status === 'active' ? 'Return date changed' : 'Booking dates changed', detail: `${r.rentalNo}: ${r.status === 'active' ? '' : `${start.slice(0, 10)} to `}${action.end.slice(0, 10)}${action.note ? `, ${action.note}` : ''}` },
            ...a.activity,
          ],
        };
      });
      return { ...next, rentals };
    }
    case 'cancelReservation': {
      const r = state.rentals.find((x) => x.id === action.rentalId);
      if (!r) return state;
      const rentals = state.rentals.map((x) => (x.id === r.id ? { ...x, status: 'cancelled' as const } : x));
      const deliveries = state.deliveries.filter((d) => !(d.rentalId === r.id && d.status === 'scheduled'));
      const next = updateAsset(state, r.assetId, (a) => {
        const updated = { ...a, reservations: a.reservations.filter((x) => x.id !== r.id) };
        return {
          ...updated,
          rentalStatus: yardStatus(updated, now),
          activity: [{ id: uid('ac'), at: now, userId: me, action: 'Booking cancelled', detail: `${r.rentalNo}: ${action.reason}` }, ...a.activity],
        };
      });
      return { ...next, rentals, deliveries };
    }
    case 'saveTruck':
      return state.trucks.some((t) => t.id === action.truck.id)
        ? { ...state, trucks: state.trucks.map((t) => (t.id === action.truck.id ? action.truck : t)) }
        : { ...state, trucks: [...state.trucks, action.truck] };
    case 'removeTruck':
      return { ...state, trucks: state.trucks.filter((t) => t.id !== action.id) };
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
    case 'setFlag': {
      const flags = state.flags ?? [];
      const existing = flags.find((f) => f.targetType === action.targetType && f.targetId === action.targetId);
      const reason = action.reason.trim();
      const reviewBy = action.reviewBy || undefined;
      if (!existing) {
        const flag = {
          id: uid('fl'),
          targetType: action.targetType,
          targetId: action.targetId,
          active: true,
          reason,
          reviewBy,
          updatedAt: now,
          updatedBy: me,
          events: [{ id: uid('fe'), at: now, userId: me, kind: 'flagged' as const, reason }],
        };
        return { ...state, flags: [...flags, flag] };
      }
      const kind = existing.active ? ('updated' as const) : ('flagged' as const);
      return {
        ...state,
        flags: flags.map((f) =>
          f === existing
            ? { ...f, active: true, reason, reviewBy, updatedAt: now, updatedBy: me, events: [...f.events, { id: uid('fe'), at: now, userId: me, kind, reason }] }
            : f,
        ),
      };
    }
    case 'saveSlaPolicy': {
      const policy = { ...action.policy, updatedAt: now, updatedBy: me };
      const list = state.slaPolicies ?? [];
      return list.some((p) => p.id === policy.id)
        ? { ...state, slaPolicies: list.map((p) => (p.id === policy.id ? policy : p)) }
        : { ...state, slaPolicies: [...list, policy] };
    }
    case 'clearFlag': {
      const flags = state.flags ?? [];
      return {
        ...state,
        flags: flags.map((f) =>
          f.targetType === action.targetType && f.targetId === action.targetId
            ? { ...f, active: false, reviewBy: undefined, updatedAt: now, updatedBy: me, events: [...f.events, { id: uid('fe'), at: now, userId: me, kind: 'cleared' as const, reason: action.reason.trim() }] }
            : f,
        ),
      };
    }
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
          rentalStatus: action.result === 'fail' ? 'in_shop' : yardStatus({ ...a, rentalStatus: 'available' }, now),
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

