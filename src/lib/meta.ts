import type { ExceptionStatus, ExceptionType, Priority, Readiness, RentalStatus } from '../data/types';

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
