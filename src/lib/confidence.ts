import type { Asset, Branch, Delivery, OpsException, Transfer, Truck } from '../data/types';
import { dayKey, windows } from '../data/seedDispatch';
import { haulDays, haulKm } from './geo';
import { freshness, fmtShortDate } from './format';

const DAY = 86_400_000;

export type FactorStatus = 'ok' | 'warn' | 'block';
export type Confidence = 'high' | 'medium' | 'low' | 'none';

export interface Factor {
  key: 'readiness' | 'availability' | 'inspection' | 'transfer' | 'capacity' | 'data';
  label: string;
  status: FactorStatus;
  detail: string;
}

export interface DeliveryCheck {
  confidence: Confidence;
  factors: Factor[];
  /** Proposed slot. Absent when the unit can't be delivered. */
  window?: { date: string; startHour: number; endHour: number; truckId?: string };
  shiftedDays: number;
}

export interface CheckContext {
  branches: Branch[];
  trucks: Truck[];
  deliveries: Delivery[];
  transfers: Transfer[];
  exceptions: OpsException[];
}

export const confidenceMeta: Record<Confidence, { label: string; tone: 'green' | 'amber' | 'red' | 'slate' }> = {
  high: { label: 'High', tone: 'green' },
  medium: { label: 'Medium', tone: 'amber' },
  low: { label: 'Low', tone: 'red' },
  none: { label: 'Not deliverable', tone: 'slate' },
};

function startOfDay(t: number) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Booked jobs per truck for a branch and day, ignoring failed jobs and the job being re-planned. */
export function truckLoad(ctx: Pick<CheckContext, 'trucks' | 'deliveries'>, branchId: string, day: string, ignoreId?: string) {
  const trucks = ctx.trucks.filter((t) => t.branchId === branchId);
  const load = new Map(trucks.map((t) => [t.id, 0]));
  for (const d of ctx.deliveries) {
    if (d.date !== day || d.status === 'failed' || d.id === ignoreId) continue;
    if (load.has(d.truckId)) load.set(d.truckId, load.get(d.truckId)! + 1);
  }
  const slots = trucks.reduce((s, t) => s + t.slots, 0);
  let booked = 0;
  load.forEach((n) => (booked += n));
  return { trucks, load, slots, booked };
}

/** Suggest a truck and window on a given day: least-loaded truck with room, next free window on it. */
export function suggestSlot(ctx: Pick<CheckContext, 'trucks' | 'deliveries'>, branchId: string, day: string, ignoreId?: string) {
  const { trucks, load } = truckLoad(ctx, branchId, day, ignoreId);
  const open = trucks.filter((t) => (load.get(t.id) ?? 0) < t.slots).sort((a, b) => (load.get(a.id) ?? 0) / a.slots - (load.get(b.id) ?? 0) / b.slots);
  const truck = open[0];
  if (!truck) return undefined;
  const taken = ctx.deliveries.filter((d) => d.truckId === truck.id && d.date === day && d.status !== 'failed' && d.id !== ignoreId);
  const free = windows.find(([s, e]) => !taken.some((d) => s < d.endHour && e > d.startHour)) ?? windows[Math.min(taken.length * 2, windows.length - 1)];
  return { truckId: truck.id, startHour: free[0], endHour: free[1] };
}

/**
 * Rule-based delivery check. Every factor is explained so a dispatcher can see why;
 * the result is a recommendation only and never commits anything.
 */
export function checkDelivery(
  a: Asset,
  destBranchId: string,
  fromDay: string,
  untilDay: string,
  ctx: CheckContext,
  opts: { ownRentalId?: string; ignoreDeliveryId?: string } = {},
): DeliveryCheck {
  const factors: Factor[] = [];
  const branchName = (id: string) => ctx.branches.find((b) => b.id === id)?.name ?? id;
  const from = new Date(fromDay + 'T00:00').getTime();
  const until = new Date(untilDay + 'T23:59').getTime();
  let earliest = Math.max(from, startOfDay(Date.now()));

  // 1. Readiness
  if (a.readiness === 'oos') factors.push({ key: 'readiness', label: 'Readiness', status: 'block', detail: `Out of service${a.readinessNote ? `: ${a.readinessNote}` : ''}` });
  else if (a.readiness === 'review') factors.push({ key: 'readiness', label: 'Readiness', status: 'warn', detail: 'Maintenance review required before commitment' });
  else if (a.readiness === 'advisory') factors.push({ key: 'readiness', label: 'Readiness', status: 'warn', detail: a.readinessNote ?? 'Rental ready with advisory' });
  else factors.push({ key: 'readiness', label: 'Readiness', status: 'ok', detail: 'Rental ready' });

  // 2. Availability for the window
  const clash = a.reservations.find((r) => r.id !== opts.ownRentalId && new Date(r.start).getTime() <= until && new Date(r.end).getTime() >= from);
  if (a.rentalStatus === 'on_rent' && a.expectedReturn) {
    const ret = new Date(a.expectedReturn).getTime();
    if (ret < Date.now()) {
      factors.push({ key: 'availability', label: 'Availability', status: 'block', detail: `Overdue from rent since ${fmtShortDate(a.expectedReturn)}, not checked in` });
    } else {
      const ready = startOfDay(ret) + DAY; // one day for return inspection
      if (ready > earliest) {
        earliest = ready;
        factors.push({ key: 'availability', label: 'Availability', status: 'warn', detail: `On rent until ${fmtShortDate(a.expectedReturn)}; earliest after return inspection ${fmtShortDate(new Date(ready).toISOString())}` });
      } else {
        factors.push({ key: 'availability', label: 'Availability', status: 'ok', detail: `Back from rent ${fmtShortDate(a.expectedReturn)}` });
      }
    }
  } else if (a.rentalStatus === 'in_shop') {
    factors.push({ key: 'availability', label: 'Availability', status: 'block', detail: 'In the shop' });
  } else if (clash) {
    factors.push({ key: 'availability', label: 'Availability', status: 'block', detail: `Reserved ${fmtShortDate(clash.start)} to ${fmtShortDate(clash.end)}` });
  } else {
    factors.push({ key: 'availability', label: 'Availability', status: 'ok', detail: a.rentalStatus === 'in_transit' ? 'Free for the window, currently moving' : 'Free for the window' });
  }

  // 3. Inspection
  const insp = new Date(a.inspectionDue).getTime();
  if (insp < earliest) factors.push({ key: 'inspection', label: 'Inspection', status: 'block', detail: `Annual inspection expires ${fmtShortDate(a.inspectionDue)}, before delivery` });
  else if (insp < until) factors.push({ key: 'inspection', label: 'Inspection', status: 'warn', detail: `Annual inspection due ${fmtShortDate(a.inspectionDue)}, during the rental` });
  else factors.push({ key: 'inspection', label: 'Inspection', status: 'ok', detail: `Current until ${fmtShortDate(a.inspectionDue)}` });

  // 4. Transfer requirement
  const inbound = ctx.transfers.find((t) => t.assetId === a.id && t.toBranchId === destBranchId && (t.status === 'approved' || t.status === 'in_transit' || t.status === 'requested'));
  if (a.branchId === destBranchId) {
    factors.push({ key: 'transfer', label: 'Transfer', status: 'ok', detail: `Already at ${branchName(destBranchId)}` });
  } else if (inbound) {
    const eta = inbound.eta ? new Date(inbound.eta).getTime() : earliest + haulDays(inbound.fromBranchId, destBranchId) * DAY;
    const late = inbound.status === 'in_transit' && inbound.eta && eta < Date.now();
    earliest = Math.max(earliest, startOfDay(eta) + (late ? DAY : 0));
    factors.push({
      key: 'transfer',
      label: 'Transfer',
      status: inbound.status === 'in_transit' && !late ? 'ok' : 'warn',
      detail: `${inbound.ref} ${inbound.status === 'in_transit' ? (late ? 'is past its ETA' : `arrives ${fmtShortDate(inbound.eta)}`) : inbound.status === 'approved' ? 'approved, not departed' : 'awaiting approval'}`,
    });
  } else {
    const days = haulDays(a.branchId, destBranchId);
    const km = haulKm(a.branchId, destBranchId);
    if (!a.transferEligible) {
      factors.push({ key: 'transfer', label: 'Transfer', status: 'block', detail: `At ${branchName(a.branchId)} and not transfer eligible` });
    } else {
      earliest += days * DAY;
      factors.push({ key: 'transfer', label: 'Transfer', status: 'warn', detail: `Needs transfer from ${branchName(a.branchId)}, ${km} km, about ${days} ${days === 1 ? 'day' : 'days'}` });
    }
  }

  // 5. Dispatch capacity at the delivering branch
  let day = startOfDay(earliest);
  let slot: ReturnType<typeof suggestSlot>;
  let movedForCapacity = 0;
  for (let i = 0; i < 7; i++) {
    if (new Date(day).getDay() === 0) {
      day += DAY; // no Sunday dispatch
      continue;
    }
    slot = suggestSlot(ctx, destBranchId, dayKey(day), opts.ignoreDeliveryId);
    if (slot) break;
    day += DAY;
    movedForCapacity++;
  }
  const cap = truckLoad(ctx, destBranchId, dayKey(day), opts.ignoreDeliveryId);
  const dayLabel = new Date(day).toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric' });
  if (!slot) factors.push({ key: 'capacity', label: 'Truck capacity', status: 'block', detail: `No truck capacity at ${branchName(destBranchId)} this week` });
  else if (movedForCapacity > 0) factors.push({ key: 'capacity', label: 'Truck capacity', status: 'warn', detail: `Fully booked earlier; first opening ${dayLabel}` });
  else if (cap.booked / Math.max(cap.slots, 1) >= 0.7) factors.push({ key: 'capacity', label: 'Truck capacity', status: 'warn', detail: `${cap.booked} of ${cap.slots} slots booked ${dayLabel}` });
  else factors.push({ key: 'capacity', label: 'Truck capacity', status: 'ok', detail: `${cap.booked} of ${cap.slots} slots booked ${dayLabel}` });

  // 6. Data confidence
  const conflict = ctx.exceptions.find((e) => e.assetId === a.id && e.status !== 'resolved' && (e.type === 'location_conflict' || e.type === 'status_conflict'));
  const fresh = freshness(a.dataUpdatedAt);
  if (conflict) factors.push({ key: 'data', label: 'Data confidence', status: 'warn', detail: `Open ${conflict.type === 'location_conflict' ? 'location' : 'status'} conflict ${conflict.ref}` });
  else if (fresh === 'stale') factors.push({ key: 'data', label: 'Data confidence', status: 'warn', detail: 'Location not confirmed in over 36 hours' });
  else factors.push({ key: 'data', label: 'Data confidence', status: 'ok', detail: fresh === 'fresh' ? 'Confirmed in the last 12 hours' : 'Confirmed in the last 36 hours' });

  const blocks = factors.filter((f) => f.status === 'block').length;
  const warns = factors.filter((f) => f.status === 'warn').length;
  const confidence: Confidence = blocks ? 'none' : warns >= 2 ? 'low' : warns === 1 ? 'medium' : 'high';
  const shiftedDays = Math.max(0, Math.round((day - from) / DAY));

  return {
    confidence,
    factors,
    window: blocks || !slot ? undefined : { date: dayKey(day), startHour: slot.startHour, endHour: slot.endHour, truckId: slot.truckId },
    shiftedDays,
  };
}

export function fmtWindow(w: { date: string; startHour: number; endHour: number }) {
  const d = new Date(w.date + 'T12:00');
  const pad = (h: number) => `${String(h).padStart(2, '0')}:00`;
  return `${d.toLocaleDateString('en-CA', { weekday: 'long', month: 'short', day: 'numeric' })}, ${pad(w.startHour)}–${pad(w.endHour)}`;
}

export function fmtHours(s: number, e: number) {
  const pad = (h: number) => `${String(h).padStart(2, '0')}:00`;
  return `${pad(s)}–${pad(e)}`;
}
