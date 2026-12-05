import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useStore } from '../../data/store';

export type DashboardKey = 'operations' | 'branch' | 'maintenance' | 'dispatch';

export const dashboardMeta: Record<DashboardKey, { label: string; title: string }> = {
  operations: { label: 'Operations', title: 'Operations overview' },
  branch: { label: 'Branch', title: 'Branch dashboard' },
  maintenance: { label: 'Maintenance', title: 'Maintenance dashboard' },
  dispatch: { label: 'Dispatch', title: 'Dispatch dashboard' },
};

/** Compact metric in the strip at the top of a dashboard. */
export function Stat({ label, value, sub, tone, link }: { label: string; value: ReactNode; sub: string; tone?: string; link?: string }) {
  const body = (
    <>
      <div className="stat-label">
        {tone && <i className={`sw sw-${tone}`} />}
        {label}
      </div>
      <div className="stat-value">{value}</div>
      <div className="stat-sub">{sub}</div>
    </>
  );
  return link ? (
    <Link to={link} className="stat">
      {body}
    </Link>
  ) : (
    <div className="stat">{body}</div>
  );
}

/** Branch picker for branch-scoped dashboards. `allowAll` adds an "All branches" option. */
export function BranchPicker({ value, onChange, allowAll }: { value: string; onChange: (id: string) => void; allowAll?: boolean }) {
  const { state } = useStore();
  return (
    <select className="select" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Branch">
      {allowAll && <option value="all">All branches</option>}
      {state.branches.map((b) => (
        <option key={b.id} value={b.id}>
          {b.name}
        </option>
      ))}
    </select>
  );
}

export const todayLabel = () => new Date().toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' });
