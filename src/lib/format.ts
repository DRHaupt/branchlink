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

export function fmtMoney(n: number, opts: { compact?: boolean } = {}) {
  if (opts.compact && Math.abs(n) >= 1_000_000) {
    return '$' + (n / 1_000_000).toLocaleString('en-CA', { maximumFractionDigits: 2 }) + 'M';
  }
  if (opts.compact && Math.abs(n) >= 10_000) {
    return '$' + (n / 1000).toLocaleString('en-CA', { maximumFractionDigits: n >= 100_000 ? 0 : 1 }) + 'k';
  }
  return n.toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 });
}

export function daysBetween(a: string, b: string) {
  return Math.max(1, Math.round((new Date(b).getTime() - new Date(a).getTime()) / DAY));
}
