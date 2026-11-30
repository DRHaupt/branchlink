import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  Boxes,
  ChevronDown,
  LayoutGrid,
  Menu,
  Network,
  RotateCcw,
  ScanLine,
  Search,
  ArrowLeftRight,
  Bell,
  FileText,
  Truck,
  Users,
} from 'lucide-react';
import { useAlerts, useLookups, useStore } from '../data/store';
import { Avatar } from './ui';
import { CommandPalette } from './CommandPalette';
import { AlertBell } from './AlertBell';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

export function Layout() {
  const { state, syncError } = useStore();
  const [navOpen, setNavOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setNavOpen(false), [loc.pathname, loc.search]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  let openExceptions = 0;
  for (const e of state.exceptions) if (e.status !== 'resolved') openExceptions++;
  const alertCount = useAlerts().open.length;
  let pendingTransfers = 0;
  for (const t of state.transfers) if (t.status === 'requested') pendingTransfers++;
  let overdue = 0;
  const now = Date.now();
  for (const r of state.rentals) if (r.status === 'active' && new Date(r.end).getTime() < now) overdue++;

  return (
    <div className={navOpen ? 'shell nav-open' : 'shell'}>
      <aside className="sidebar">
        <div className="brand">
          <svg width="20" height="20" viewBox="0 0 32 32" aria-hidden>
            <rect width="32" height="32" rx="7" fill="#1D3B5C" />
            <path d="M10 9h7a4 4 0 0 1 0 8h-7zM10 17h8a4 4 0 0 1 0 8h-8z" fill="none" stroke="#fff" strokeWidth="2.6" />
          </svg>
          <span>BranchLink</span>
        </div>
        <nav className="nav" aria-label="Main">
          <NavItem to="/" end icon={LayoutGrid} label="Overview" />
          <NavItem to="/assets" icon={Boxes} label="Assets" />
          <NavItem to="/availability" icon={Network} label="Availability" />
          <NavItem to="/exceptions" icon={AlertTriangle} label="Exceptions" count={openExceptions} />
          <NavItem to="/field" icon={ScanLine} label="Field check" />
          <div className="nav-gap" />
          <div className="nav-group">Customers</div>
          <NavItem to="/customers" icon={Users} label="Customers" />
          <NavItem to="/rentals" icon={FileText} label="Rentals" count={overdue} />
          <div className="nav-gap" />
          <div className="nav-group">Logistics</div>
          <NavItem to="/dispatch" icon={Truck} label="Dispatch" />
          <NavItem to="/transfers" icon={ArrowLeftRight} label="Transfers" count={pendingTransfers} />
          <NavItem to="/alerts" icon={Bell} label="Alerts" count={alertCount} />
          <div className="nav-gap" />
          <NavItem to="/standards" icon={BookOpen} label="Data standards" />
        </nav>
        <div className="side-foot">
          <SyncStatus />
          <UserMenu />
        </div>
      </aside>
      <div className="scrim" onClick={() => setNavOpen(false)} />
      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setNavOpen((o) => !o)} aria-label="Open menu">
            <Menu size={18} />
          </button>
          <button className="search-trigger" onClick={() => setPaletteOpen(true)}>
            <Search size={14} />
            <span>Search assets, customers, contracts</span>
            <kbd>{isMac ? '⌘' : 'Ctrl'} K</kbd>
          </button>
          <div className="topbar-right">
            <AlertBell />
          </div>
        </header>
        <main className="content">
          {syncError && <div className="banner banner-amber sync-banner">{syncError}</div>}
          <Outlet />
        </main>
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}

function SyncStatus() {
  const { mode, syncError } = useStore();
  if (mode === 'server')
    return (
      <div className={syncError ? 'sync sync-off' : 'sync sync-live'} title={syncError ?? 'Changes are saved to the server and shared with everyone'}>
        <i /> {syncError ? 'Reconnecting' : 'Live'}
      </div>
    );
  return (
    <div className="sync sync-local" title="No server found. Changes are kept in this browser only.">
      <i /> Demo data, this browser only
    </div>
  );
}

function NavItem({ to, end, icon: Icon, label, count }: { to: string; end?: boolean; icon: typeof Boxes; label: string; count?: number }) {
  return (
    <NavLink to={to} end={end} className="nav-item">
      <Icon size={15} strokeWidth={1.75} />
      <span>{label}</span>
      {count ? <span className="nav-count">{count}</span> : null}
    </NavLink>
  );
}

function UserMenu() {
  const { state, dispatch } = useStore();
  const { me, branch } = useLookups();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('keydown', k);
    };
  }, [open]);

  return (
    <div className="usermenu" ref={ref}>
      <button className="usermenu-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Avatar initials={me.initials} size={24} />
        <span className="usermenu-text">
          <span className="strong">{me.name}</span>
          <span className="muted">
            {me.role}, {branch.get(me.branchId)?.name}
          </span>
        </span>
        <ChevronDown size={14} className="muted" />
      </button>
      {open && (
        <div className="menu">
          <div className="menu-label">Switch demo user</div>
          {state.users.map((u) => (
            <button
              key={u.id}
              className={u.id === me.id ? 'menu-item active' : 'menu-item'}
              onClick={() => {
                dispatch({ type: 'switchUser', userId: u.id });
                setOpen(false);
              }}
            >
              <Avatar initials={u.initials} />
              <span>{u.name}</span>
              <span className="muted">{u.role}</span>
            </button>
          ))}
          <div className="menu-sep" />
          <button
            className="menu-item"
            onClick={() => {
              if (confirm('Reset all demo data to the starting fleet?')) dispatch({ type: 'reset' });
              setOpen(false);
            }}
          >
            <RotateCcw size={14} />
            <span>Reset demo data</span>
          </button>
        </div>
      )}
    </div>
  );
}
