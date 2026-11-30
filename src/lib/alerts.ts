import type { DataState } from '../data/types';
import { dayKey } from '../data/seedDispatch';
import { checkDelivery } from './confidence';
import { fmtShortDate, freshness } from './format';
import { isOverdue } from './rentals';

const DAY = 86_400_000;

export type AlertKind = 'oos_booked' | 'inspection_failed' | 'delivery_risk' | 'transfer_delayed' | 'location_uncertain' | 'return_blocks';
export type Severity = 'critical' | 'warning';

export interface OpsAlert {
  key: string;
  kind: AlertKind;
  severity: Severity;
  title: string;
  detail: string;
  at: string;
  branchId: string;
  link: string;
  assetId?: string;
}

export const alertKindMeta: Record<AlertKind, { label: string }> = {
  oos_booked: { label: 'Out of service with booking' },
  inspection_failed: { label: 'Failed inspection' },
  delivery_risk: { label: 'Delivery at risk' },
  transfer_delayed: { label: 'Transfer delayed' },
  location_uncertain: { label: 'Location uncertain' },
  return_blocks: { label: 'Late return blocks booking' },
};

/**
 * Early warnings, derived from current data on every change. Nothing here changes
 * a record; people acknowledge alerts and act on them.
 */
export function deriveAlerts(s: DataState, now = Date.now()): OpsAlert[] {
  const out: OpsAlert[] = [];
  const asset = new Map(s.assets.map((a) => [a.id, a]));
  const customer = new Map(s.customers.map((c) => [c.id, c]));
  const branch = new Map(s.branches.map((b) => [b.id, b]));
  const ctx = { branches: s.branches, trucks: s.trucks, deliveries: s.deliveries, transfers: s.transfers, exceptions: s.exceptions };
  const today = dayKey(now);
  const in3 = dayKey(now + 3 * DAY);

  // Out of service but booked in the next 14 days.
  for (const r of s.rentals) {
    if (r.status !== 'reserved') continue;
    const a = asset.get(r.assetId);
    if (!a || a.readiness !== 'oos') continue;
    const start = new Date(r.start).getTime();
    if (start > now + 14 * DAY) continue;
    out.push({
      key: `oos:${r.id}`,
      kind: 'oos_booked',
      severity: start < now + 3 * DAY ? 'critical' : 'warning',
      title: `${a.assetNo} is out of service but booked ${fmtShortDate(r.start)}`,
      detail: `${customer.get(r.customerId)?.name}, ${r.rentalNo}.${a.readinessNote ? ` ${a.readinessNote.replace(/\.$/, '')}.` : ''} Reassign a unit or contact the customer.`,
      at: a.dataUpdatedAt,
      branchId: r.branchId,
      link: `/rentals?view=reserved&contract=${r.id}`,
      assetId: a.id,
    });
  }

  // Failed post-rental inspections in the last 7 days.
  for (const r of s.rentals) {
    if (r.inspection?.result !== 'fail') continue;
    const at = new Date(r.inspection.date).getTime();
    if (at < now - 7 * DAY) continue;
    const a = asset.get(r.assetId);
    out.push({
      key: `insp:${r.id}`,
      kind: 'inspection_failed',
      severity: 'warning',
      title: `${a?.assetNo} failed post-rental inspection`,
      detail: `${r.inspection.notes ?? 'See inspection notes'}. Returned by ${customer.get(r.customerId)?.name}.`,
      at: r.inspection.date,
      branchId: r.branchId,
      link: `/rentals?view=all&contract=${r.id}`,
      assetId: r.assetId,
    });
  }
  for (const a of s.assets) {
    const last = a.inspections[0];
    if (last?.result === 'fail' && new Date(last.date).getTime() > now - 7 * DAY) {
      out.push({
        key: `insp-a:${a.id}:${last.id}`,
        kind: 'inspection_failed',
        severity: 'warning',
        title: `${a.assetNo} failed ${last.kind.toLowerCase()} inspection`,
        detail: last.notes ?? 'Unit locked from rental until repaired.',
        at: last.date,
        branchId: a.branchId,
        link: `/assets?asset=${a.id}`,
        assetId: a.id,
      });
    }
  }

  // Deliveries at risk.
  for (const d of s.deliveries) {
    if (d.status === 'failed' && d.date === today) {
      out.push({
        key: `dl-fail:${d.id}`,
        kind: 'delivery_risk',
        severity: 'critical',
        title: `${d.ref} ${d.kind} failed today`,
        detail: `${customer.get(d.customerId)?.name}, ${d.jobsite}. ${d.note ?? ''}`,
        at: new Date(d.date + 'T' + String(d.startHour).padStart(2, '0') + ':00').toISOString(),
        branchId: d.branchId,
        link: `/dispatch?branch=${d.branchId}&date=${d.date}&job=${d.id}`,
        assetId: d.assetId,
      });
      continue;
    }
    if (d.kind !== 'delivery' || d.status !== 'scheduled' || d.date > in3) continue;
    if (out.some((x) => x.key === `oos:${d.rentalId}`)) continue; // already covered by the out-of-service alert
    const a = asset.get(d.assetId);
    if (!a) continue;
    const check = checkDelivery(a, d.branchId, d.date, d.date, ctx, { ownRentalId: d.rentalId, ignoreDeliveryId: d.id });
    if (check.confidence === 'low' || check.confidence === 'none') {
      const worst = check.factors.find((f) => f.status === 'block') ?? check.factors.find((f) => f.status === 'warn');
      out.push({
        key: `dl:${d.id}:${check.confidence}`,
        kind: 'delivery_risk',
        severity: check.confidence === 'none' ? 'critical' : 'warning',
        title: `${d.ref} to ${customer.get(d.customerId)?.name} on ${fmtShortDate(d.date + 'T12:00')} is at risk`,
        detail: `${a.assetNo}: ${worst?.detail ?? 'Low confidence'}.`,
        at: d.scheduledAt,
        branchId: d.branchId,
        link: `/dispatch?branch=${d.branchId}&date=${d.date}&job=${d.id}`,
        assetId: a.id,
      });
    }
  }
  // Bookings starting within 2 days that have no delivery scheduled.
  const scheduled = new Set(s.deliveries.filter((d) => d.kind === 'delivery' && d.status !== 'failed').map((d) => d.rentalId));
  for (const r of s.rentals) {
    if (r.status !== 'reserved' || scheduled.has(r.id)) continue;
    const start = new Date(r.start).getTime();
    if (start > now + 2 * DAY || start < now - DAY) continue;
    const a = asset.get(r.assetId);
    out.push({
      key: `dl-none:${r.id}`,
      kind: 'delivery_risk',
      severity: 'warning',
      title: `No delivery booked for ${r.rentalNo} starting ${fmtShortDate(r.start)}`,
      detail: `${customer.get(r.customerId)?.name}, ${a?.assetNo} ${a?.type}, ${r.jobsite}.`,
      at: r.createdAt,
      branchId: r.branchId,
      link: `/dispatch?branch=${r.branchId}&date=${dayKey(start)}`,
      assetId: r.assetId,
    });
  }

  // Transfers delayed or stuck.
  for (const t of s.transfers) {
    const a = asset.get(t.assetId);
    const route = `${branch.get(t.fromBranchId)?.name} to ${branch.get(t.toBranchId)?.name}`;
    if (t.status === 'in_transit' && t.eta && new Date(t.eta).getTime() < now) {
      out.push({
        key: `tr-late:${t.id}`,
        kind: 'transfer_delayed',
        severity: 'critical',
        title: `${t.ref} is past its ETA`,
        detail: `${a?.assetNo}, ${route}. Expected ${fmtShortDate(t.eta)}; driver ${t.driver ?? 'unknown'}.`,
        at: t.eta,
        branchId: t.toBranchId,
        link: `/transfers?view=in_transit&transfer=${t.id}`,
        assetId: t.assetId,
      });
    } else if ((t.status === 'approved' || t.status === 'requested') && new Date(t.neededBy).getTime() < now + 2 * DAY) {
      out.push({
        key: `tr-stuck:${t.id}:${t.status}`,
        kind: 'transfer_delayed',
        severity: new Date(t.neededBy).getTime() < now + DAY ? 'critical' : 'warning',
        title: `${t.ref} needed ${fmtShortDate(t.neededBy)} but is still ${t.status === 'requested' ? 'awaiting approval' : 'not departed'}`,
        detail: `${a?.assetNo} ${a?.type}, ${route}.`,
        at: t.requestedAt,
        branchId: t.toBranchId,
        link: `/transfers?transfer=${t.id}`,
        assetId: t.assetId,
      });
    }
  }

  // Location uncertain.
  for (const e of s.exceptions) {
    if (e.type !== 'location_conflict' || e.status === 'resolved') continue;
    const a = asset.get(e.assetId);
    out.push({
      key: `loc:${e.id}`,
      kind: 'location_uncertain',
      severity: 'warning',
      title: `${a?.assetNo} location is uncertain`,
      detail: e.sources.map((x) => `${x.system}: ${x.value}`).join('; '),
      at: e.createdAt,
      branchId: e.branchId,
      link: `/exceptions/${e.id}`,
      assetId: e.assetId,
    });
  }
  const upcoming = new Set(s.deliveries.filter((d) => d.status === 'scheduled' && d.date <= in3).map((d) => d.assetId));
  for (const a of s.assets) {
    if (upcoming.has(a.id) && freshness(a.dataUpdatedAt) === 'stale') {
      out.push({
        key: `stale:${a.id}`,
        kind: 'location_uncertain',
        severity: 'warning',
        title: `${a.assetNo} has a delivery soon but its location is stale`,
        detail: `Last confirmed ${fmtShortDate(a.dataUpdatedAt)}. Confirm on the yard before dispatch.`,
        at: a.dataUpdatedAt,
        branchId: a.branchId,
        link: `/assets?asset=${a.id}`,
        assetId: a.id,
      });
    }
  }

  // Overdue return blocking the next booking.
  for (const r of s.rentals) {
    if (!isOverdue(r, now)) continue;
    const a = asset.get(r.assetId);
    const next = a?.reservations.find((x) => new Date(x.start).getTime() < now + 3 * DAY);
    if (!a || !next) continue;
    out.push({
      key: `ret:${r.id}`,
      kind: 'return_blocks',
      severity: 'critical',
      title: `${a.assetNo} overdue from ${customer.get(r.customerId)?.name}, next booking ${fmtShortDate(next.start)}`,
      detail: `${r.rentalNo} was due ${fmtShortDate(r.end)}. Next customer: ${customer.get(next.customerId)?.name}.`,
      at: r.end,
      branchId: r.branchId,
      link: `/rentals?view=overdue&contract=${r.id}`,
      assetId: a.id,
    });
  }

  for (const a of out) a.detail = a.detail.replace(/\.\./g, '.');
  return out.sort((x, y) => (x.severity === y.severity ? y.at.localeCompare(x.at) : x.severity === 'critical' ? -1 : 1));
}
