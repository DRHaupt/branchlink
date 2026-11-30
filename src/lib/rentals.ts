import type { Rental } from '../data/types';
import { daysBetween } from './format';

export function contractDays(r: Rental) {
  return daysBetween(r.start, r.returnedAt ?? r.end);
}

export function contractValue(r: Rental) {
  return contractDays(r) * r.dailyRate;
}

export function isOverdue(r: Rental, now = Date.now()) {
  return r.status === 'active' && new Date(r.end).getTime() < now;
}

export function daysLate(r: Rental) {
  if (r.status === 'returned' && r.returnedAt) {
    const d = Math.round((new Date(r.returnedAt).getTime() - new Date(r.end).getTime()) / 86_400_000);
    return d > 0 ? d : 0;
  }
  if (isOverdue(r)) return Math.ceil((Date.now() - new Date(r.end).getTime()) / 86_400_000);
  return 0;
}

export type StepState = 'done' | 'current' | 'upcoming' | 'warn' | 'skipped';

export interface LifecycleStep {
  key: string;
  label: string;
  at?: string;
  detail?: string;
  state: StepState;
}

/** Customer → reservation → rental → asset → maintenance → return, as one sequence. */
export function lifecycle(r: Rental): LifecycleStep[] {
  const out = r.status === 'active' || r.status === 'returned';
  const back = r.status === 'returned';
  const late = daysLate(r);
  const insp = r.inspection;
  const wo = r.workOrder;
  const steps: LifecycleStep[] = [
    { key: 'reserved', label: 'Reserved', at: r.createdAt, detail: r.poNumber ? `PO ${r.poNumber.replace('PO-', '')}` : 'No PO on file', state: 'done' },
    { key: 'out', label: 'Out on rent', at: out ? r.start : undefined, detail: r.jobsite, state: out ? 'done' : 'upcoming' },
    {
      key: 'returned',
      label: 'Returned',
      at: r.returnedAt,
      detail: late ? `${late} ${late === 1 ? 'day' : 'days'} ${back ? 'late' : 'overdue'}` : back ? 'On time' : undefined,
      state: back ? (late ? 'warn' : 'done') : isOverdue(r) ? 'warn' : 'upcoming',
    },
    {
      key: 'inspected',
      label: 'Post-rental inspection',
      at: insp?.date,
      detail: insp ? `${insp.result === 'pass' ? 'Passed' : insp.result === 'pass_notes' ? 'Passed with notes' : 'Failed'}, ${insp.by}` : undefined,
      state: insp ? (insp.result === 'fail' ? 'warn' : 'done') : 'upcoming',
    },
    {
      key: 'maintenance',
      label: 'Maintenance',
      at: wo?.closedAt,
      detail: insp ? (wo ? `${wo.number}, ${wo.description}` : 'No work needed') : undefined,
      state: !insp ? 'upcoming' : !wo ? 'skipped' : wo.closedAt ? 'done' : 'upcoming',
    },
    { key: 'released', label: 'Back in fleet', at: r.releasedAt, detail: r.releasedAt ? 'Rental ready' : undefined, state: r.releasedAt ? 'done' : 'upcoming' },
  ];
  const firstOpen = steps.findIndex((s) => s.state === 'upcoming');
  if (firstOpen >= 0 && r.status !== 'cancelled') steps[firstOpen].state = steps[firstOpen].key === 'returned' && isOverdue(r) ? 'warn' : 'current';
  return steps;
}
