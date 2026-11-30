const DAY = 86_400_000;

export function fmtDate(iso?: string) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function fmtShortDate(iso?: string) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
}

export function fmtDateTime(iso?: string) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function fmtNumber(n: number) {
  return n.toLocaleString('en-CA');
}

export function daysFromNow(iso: string) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const d = new Date(iso);
  d.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - start.getTime()) / DAY);
}

export function relativeDays(iso?: string) {
  if (!iso) return '—';
  const d = daysFromNow(iso);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return 'Yesterday';
  return d > 0 ? `In ${d} days` : `${-d} days ago`;
}

export function timeAgo(iso: string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return `${d}d ago`;
}

/** How fresh the last confirmed data point is. */
export function freshness(iso: string): 'fresh' | 'aging' | 'stale' {
  const h = (Date.now() - new Date(iso).getTime()) / 3600_000;
  if (h < 12) return 'fresh';
  if (h < 36) return 'aging';
  return 'stale';
}
