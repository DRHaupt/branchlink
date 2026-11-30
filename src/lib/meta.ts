import type { Channel, CreditStatus, ExceptionStatus, ExceptionType, IncidentType, OppStage, Priority, Readiness, RentalStatus, RentalStatus2 } from '../data/types';

export type Tone = 'green' | 'amber' | 'orange' | 'red' | 'blue' | 'gray' | 'violet' | 'slate';

export const readinessOrder: Readiness[] = ['ready', 'advisory', 'review', 'oos'];

export const readinessMeta: Record<Readiness, { label: string; short: string; tone: Tone; rule: string; commit: string }> = {
  ready: {
    label: 'Rental Ready',
    short: 'Ready',
    tone: 'green',
    rule: 'Inspection current, no open maintenance items, service not due within 50 hours.',
    commit: 'Can be committed immediately.',
  },
  advisory: {
    label: 'Rental Ready – Advisory',
    short: 'Advisory',
    tone: 'amber',
    rule: 'Rentable, but annual inspection due within 14 days or service due within 50 hours.',
    commit: 'Can be committed. Confirm rental length against the advisory.',
  },
  review: {
    label: 'Maintenance Review Required',
    short: 'Review',
    tone: 'orange',
    rule: 'A reported concern, fault code or inspection note needs a technician decision.',
    commit: 'Requires maintenance approval before commitment.',
  },
  oos: {
    label: 'Out of Service',
    short: 'Out of service',
    tone: 'red',
    rule: 'Failed inspection, open repair, or damage. Locked from rental and transfer.',
    commit: 'Cannot be rented or transferred.',
  },
};

export const rentalStatusOrder: RentalStatus[] = ['available', 'reserved', 'on_rent', 'in_transit', 'in_shop'];

export const rentalStatusMeta: Record<RentalStatus, { label: string; tone: Tone }> = {
  available: { label: 'Available', tone: 'green' },
  reserved: { label: 'Reserved', tone: 'violet' },
  on_rent: { label: 'On Rent', tone: 'blue' },
  in_transit: { label: 'In Transit', tone: 'gray' },
  in_shop: { label: 'In Shop', tone: 'orange' },
};

export const exceptionTypeMeta: Record<ExceptionType, { label: string; desc: string }> = {
  location_conflict: { label: 'Location conflict', desc: 'Systems disagree on where the asset is.' },
  status_conflict: { label: 'Status conflict', desc: 'Systems disagree on rental or service status.' },
  hour_meter: { label: 'Hour meter discrepancy', desc: 'Recorded hours differ between sources.' },
  inspection_overdue: { label: 'Inspection overdue', desc: 'Asset is marked rentable but its inspection has lapsed.' },
  missing_return: { label: 'Overdue return', desc: 'Asset is past its expected return with no check-in.' },
};

export const exceptionStatusMeta: Record<ExceptionStatus, { label: string; tone: Tone }> = {
  open: { label: 'Open', tone: 'red' },
  investigating: { label: 'Investigating', tone: 'amber' },
  resolved: { label: 'Resolved', tone: 'green' },
};

export const priorityMeta: Record<Priority, { label: string; tone: Tone }> = {
  high: { label: 'High', tone: 'red' },
  medium: { label: 'Medium', tone: 'amber' },
  low: { label: 'Low', tone: 'gray' },
};

export const contractStatusMeta: Record<RentalStatus2, { label: string; tone: Tone }> = {
  reserved: { label: 'Reserved', tone: 'slate' },
  active: { label: 'Out on rent', tone: 'slate' },
  returned: { label: 'Returned', tone: 'slate' },
  cancelled: { label: 'Cancelled', tone: 'slate' },
};

export const creditMeta: Record<CreditStatus, { label: string; tone: Tone; desc: string }> = {
  good: { label: 'Good standing', tone: 'green', desc: 'Can rent without approval.' },
  review: { label: 'Credit review', tone: 'amber', desc: 'Near limit. New contracts need branch manager approval.' },
  hold: { label: 'Credit hold', tone: 'red', desc: 'Over limit. No new contracts until the balance is paid down.' },
};

export const incidentTypeMeta: Record<IncidentType, { label: string }> = {
  breakdown: { label: 'Breakdown on rent' },
  damage: { label: 'Damage' },
  late_return: { label: 'Late return' },
  delivery: { label: 'Delivery issue' },
  billing: { label: 'Billing dispute' },
};

export const channelMeta: Record<Channel, { label: string }> = {
  call: { label: 'Call' },
  email: { label: 'Email' },
  visit: { label: 'Visit' },
  teams: { label: 'Teams' },
};

export const oppStageOrder: OppStage[] = ['lead', 'quoted', 'negotiating', 'won', 'lost'];
export const oppStageMeta: Record<OppStage, { label: string; tone: Tone }> = {
  lead: { label: 'Lead', tone: 'slate' },
  quoted: { label: 'Quoted', tone: 'slate' },
  negotiating: { label: 'Negotiating', tone: 'amber' },
  won: { label: 'Won', tone: 'green' },
  lost: { label: 'Lost', tone: 'red' },
};
