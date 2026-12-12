import type { DataState, SlaKind, SlaPolicy } from '../data/types';
import { exceptionTypeMeta, incidentTypeMeta } from './meta';

const H = 3_600_000;

/** Targets used until an administrator changes one. Each saved change replaces its default by id. */
export const DEFAULT_SLA: SlaPolicy[] = [
  { id: 'sla-ex-high', kind: 'exception', key: 'high', label: 'High priority exception resolved', targetHours: 24 },
  { id: 'sla-ex-medium', kind: 'exception', key: 'medium', label: 'Medium priority exception resolved', targetHours: 72 },
  { id: 'sla-ex-low', kind: 'exception', key: 'low', label: 'Low priority exception resolved', targetHours: 168 },
  { id: 'sla-inc-breakdown', kind: 'incident', key: 'breakdown', label: 'Breakdown on rent closed', targetHours: 4 },
  { id: 'sla-inc-delivery', kind: 'incident', key: 'delivery', label: 'Delivery problem closed', targetHours: 8 },
  { id: 'sla-inc-late_return', kind: 'incident', key: 'late_return', label: 'Late return followed up', targetHours: 24 },
  { id: 'sla-inc-damage', kind: 'incident', key: 'damage', label: 'Damage claim closed', targetHours: 48 },
  { id: 'sla-inc-billing', kind: 'incident', key: 'billing', label: 'Billing dispute closed', targetHours: 72 },
  { id: 'sla-tr-decision', kind: 'transfer', key: 'all', label: 'Transfer request approved or rejected', targetHours: 24 },
  { id: 'sla-shop-turnaround', kind: 'turnaround', key: 'all', label: 'Failed return back to rental ready', targetHours: 48 },
];

export const slaKindLabel: Record<SlaKind, string> = {
  exception: 'Exception',
  incident: 'Incident',
  transfer: 'Transfer approval',
  turnaround: 'Shop turnaround',
};

export function slaPolicies(s: DataState): SlaPolicy[] {
  const saved = new Map((s.slaPolicies ?? []).map((p) => [p.id, p]));
  return DEFAULT_SLA.map((d) => saved.get(d.id) ?? d);
}

export type SlaState = 'on_track' | 'at_risk' | 'breached' | 'met' | 'missed';

export interface SlaItem {
  id: string;
  kind: SlaKind;
  policy: SlaPolicy;
  ref: string;
  title: string;
  branchId: string;
  link: string;
  start: string;
  due: string;
  /** When the clock stopped; undefined while still open. */
  end?: string;
  state: SlaState;
  /** Share of the target used, 0–1+ (for the progress bar). */
  used: number;
}

/** Open items warn once 75% of the target has gone. */
const AT_RISK = 0.75;

/** Every item an SLA applies to, open or finished, measured against its target. */
export function slaItems(s: DataState, now: number): SlaItem[] {
  const policies = slaPolicies(s);
  const find = (kind: SlaKind, key: string) => policies.find((p) => p.kind === kind && p.key === key);
  const asset = new Map(s.assets.map((a) => [a.id, a]));
  const customer = new Map(s.customers.map((c) => [c.id, c]));
  const out: SlaItem[] = [];

  const push = (base: Omit<SlaItem, 'due' | 'state' | 'used'>) => {
    const start = new Date(base.start).getTime();
    const target = base.policy.targetHours * H;
    const due = start + target;
    const stop = base.end ? new Date(base.end).getTime() : now;
    const used = target > 0 ? (stop - start) / target : 0;
    const state: SlaState = base.end ? (stop <= due ? 'met' : 'missed') : stop > due ? 'breached' : used >= AT_RISK ? 'at_risk' : 'on_track';
    out.push({ ...base, due: new Date(due).toISOString(), state, used });
  };

  for (const e of s.exceptions) {
    const policy = find('exception', e.priority);
    if (!policy) continue;
    const resolved = e.status === 'resolved' ? [...e.events].reverse().find((ev) => ev.kind === 'status' && /resolved/i.test(ev.text))?.at ?? e.updatedAt : undefined;
    const a = asset.get(e.assetId);
    push({ id: `ex:${e.id}`, kind: 'exception', policy, ref: e.ref, title: `${exceptionTypeMeta[e.type].label}${a ? `, ${a.assetNo}` : ''}`, branchId: e.branchId, link: `/exceptions/${e.id}`, start: e.createdAt, end: resolved });
  }

  for (const i of s.incidents) {
    const policy = find('incident', i.type);
    if (!policy) continue;
    const c = customer.get(i.customerId);
    const branchId = (i.rentalId && s.rentals.find((r) => r.id === i.rentalId)?.branchId) || c?.homeBranchId || '';
    push({ id: `in:${i.id}`, kind: 'incident', policy, ref: i.ref, title: `${incidentTypeMeta[i.type].label}, ${c?.name ?? ''}`, branchId, link: `/customers/${i.customerId}`, start: i.openedAt, end: i.status === 'closed' ? i.closedAt ?? i.openedAt : undefined });
  }

  const trPolicy = find('transfer', 'all');
  if (trPolicy) {
    for (const t of s.transfers) {
      const decided = t.events.find((ev) => /^(Approved|Rejected|Cancelled)/.test(ev.text))?.at;
      if (!decided && t.status !== 'requested') continue; // older records without a decision event
      const a = asset.get(t.assetId);
      push({ id: `tr:${t.id}`, kind: 'transfer', policy: trPolicy, ref: t.ref, title: `${a?.assetNo ?? ''} ${a?.type ?? ''}`.trim(), branchId: t.fromBranchId, link: `/transfers?view=all&transfer=${t.id}`, start: t.requestedAt, end: decided });
    }
  }

  const shopPolicy = find('turnaround', 'all');
  if (shopPolicy) {
    for (const r of s.rentals) {
      if (r.status !== 'returned' || !r.returnedAt || r.inspection?.result !== 'fail') continue;
      const a = asset.get(r.assetId);
      push({ id: `ta:${r.id}`, kind: 'turnaround', policy: shopPolicy, ref: a?.assetNo ?? r.rentalNo, title: `${a?.type ?? ''}, back from ${r.rentalNo}`, branchId: a?.branchId ?? r.branchId, link: `/assets?asset=${r.assetId}`, start: r.returnedAt, end: r.releasedAt });
    }
  }
  return out;
}

export const slaStateMeta: Record<SlaState, { label: string; tone: 'green' | 'amber' | 'red' | 'slate' }> = {
  on_track: { label: 'On track', tone: 'green' },
  at_risk: { label: 'Due soon', tone: 'amber' },
  breached: { label: 'Breached', tone: 'red' },
  met: { label: 'Met', tone: 'green' },
  missed: { label: 'Missed', tone: 'red' },
};

/** "3h 20m", "2d 4h". */
export function fmtDuration(ms: number) {
  const m = Math.round(Math.abs(ms) / 60_000);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h${m % 60 ? ` ${m % 60}m` : ''}`;
  return `${Math.floor(h / 24)}d${h % 24 ? ` ${h % 24}h` : ''}`;
}
