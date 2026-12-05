import { useEffect, useState, type ReactNode } from 'react';
import { useLookups } from '../data/store';
import { useAuth } from '../auth/AuthProvider';
import type { Role } from '../data/types';
import { Overview } from './Overview';
import { BranchDashboard } from './dashboards/BranchDashboard';
import { MaintenanceDashboard } from './dashboards/MaintenanceDashboard';
import { DispatchDashboard } from './dashboards/DispatchDashboard';
import { dashboardMeta, type DashboardKey } from './dashboards/common';

const ROLE_DASHBOARD: Record<Role, DashboardKey> = {
  Operations: 'operations',
  Branch: 'branch',
  Maintenance: 'maintenance',
  Dispatch: 'dispatch',
  Administrator: 'operations',
};

const KEY = 'branchlink.dashboard';
const BRANCH_KEY = 'branchlink.dashboardBranch';

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* per-browser convenience only */
  }
}

/**
 * The home page. Everyone sees the dashboard for their role; administrators
 * can switch between all of them, and the choice is remembered in this browser.
 */
export function Home() {
  const auth = useAuth();
  const { me } = useLookups();
  const role: Role = me?.role ?? 'Operations';
  const isAdmin = auth.mode === 'server' ? !!auth.me?.isAdmin : role === 'Administrator';

  const own = ROLE_DASHBOARD[role];
  const saved = read(KEY) as DashboardKey | null;
  const [picked, setPicked] = useState<DashboardKey>(isAdmin && saved && saved in dashboardMeta ? saved : own);
  const view: DashboardKey = isAdmin ? picked : own;

  const [branchId, setBranchId] = useState<string>(() => read(BRANCH_KEY) ?? me?.branchId ?? 'b-cgy');
  // Signing in as someone else (or switching demo user) resets to their own branch and dashboard.
  useEffect(() => {
    if (me?.branchId && !read(BRANCH_KEY)) setBranchId(me.branchId);
    if (!isAdmin) setPicked(own);
  }, [me?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const changeBranch = (id: string) => {
    setBranchId(id);
    write(BRANCH_KEY, id);
  };

  const switcher: ReactNode = isAdmin ? (
    <div className="seg" role="tablist" aria-label="Dashboard">
      {(Object.keys(dashboardMeta) as DashboardKey[]).map((k) => (
        <button
          key={k}
          role="tab"
          aria-selected={view === k}
          className={view === k ? 'on' : ''}
          onClick={() => {
            setPicked(k);
            write(KEY, k);
          }}
        >
          {dashboardMeta[k].label}
        </button>
      ))}
    </div>
  ) : null;

  if (view === 'branch') return <BranchDashboard branchId={branchId === 'all' ? me?.branchId ?? 'b-cgy' : branchId} onBranch={changeBranch} switcher={switcher} />;
  if (view === 'maintenance') return <MaintenanceDashboard branchId={branchId} onBranch={changeBranch} switcher={switcher} />;
  if (view === 'dispatch') return <DispatchDashboard branchId={branchId === 'all' ? me?.branchId ?? 'b-cgy' : branchId} onBranch={changeBranch} switcher={switcher} />;
  return <Overview switcher={switcher} />;
}
