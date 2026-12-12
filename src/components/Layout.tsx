import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  Boxes,
  ChevronDown,
  KeyRound,
  LogOut,
  Monitor,
  Moon,
  Sun,
  UserCog,
  LayoutGrid,
  Menu,
  Network,
  RotateCcw,
  ScanLine,
  Search,
  ArrowLeftRight,
  PhoneIncoming,
  Bell,
  FileText,
  Truck,
  Users,
  Timer,
  History,
} from 'lucide-react';
import { useAlerts, useLookups, useStore } from '../data/store';
import { Avatar, Modal } from './ui';
import { useAuth } from '../auth/AuthProvider';
import { PasswordFields } from '../auth/screens';
import { api } from '../lib/api';
import { getTheme, setTheme, type ThemePref } from '../lib/theme';
import { CommandPalette } from './CommandPalette';
import { AlertBell } from './AlertBell';
import { ChangeToasts } from './ChangeToasts';
import { HelpButton } from './HelpButton';
import { slaItems } from '../lib/sla';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

export function Layout() {
  const { state, syncError } = useStore();
  const auth = useAuth();
  const isAdmin = auth.mode === 'server' && !!auth.me?.isAdmin;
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
  const slaBreached = useMemo(() => slaItems(state, now).filter((i) => i.state === 'breached').length, [state, Math.floor(now / 60_000)]);

  return (
    <div className={navOpen ? 'shell nav-open' : 'shell'}>
      <aside className="sidebar">
        <div className="brand">
          <svg width="20" height="20" viewBox="0 0 32 32" aria-hidden>
            <rect width="32" height="32" rx="7" fill="var(--logo)" />
            <path d="M10 9h7a4 4 0 0 1 0 8h-7zM10 17h8a4 4 0 0 1 0 8h-8z" fill="none" stroke="#fff" strokeWidth="2.6" />
          </svg>
          <span>BranchLink</span>
        </div>
        <nav className="nav" aria-label="Main">
          <NavItem to="/" end icon={LayoutGrid} label="Dashboard" />
          <NavItem to="/assets" icon={Boxes} label="Assets" />
          <NavItem to="/availability" icon={Network} label="Availability" />
          <NavItem to="/exceptions" icon={AlertTriangle} label="Exceptions" count={openExceptions} />
          <NavItem to="/field" icon={ScanLine} label="Field check" />
          <div className="nav-gap" />
          <div className="nav-group">Customers</div>
          <NavItem to="/customers" icon={Users} label="Customers" />
          <NavItem to="/call" icon={PhoneIncoming} label="Call lookup" />
          <NavItem to="/rentals" icon={FileText} label="Rentals" count={overdue} />
          <div className="nav-gap" />
          <div className="nav-group">Logistics</div>
          <NavItem to="/dispatch" icon={Truck} label="Dispatch" />
          <NavItem to="/transfers" icon={ArrowLeftRight} label="Transfers" count={pendingTransfers} />
          <NavItem to="/alerts" icon={Bell} label="Alerts" count={alertCount} />
          <div className="nav-gap" />
          <div className="nav-group">Tracking</div>
          <NavItem to="/sla" icon={Timer} label="SLA tracker" count={slaBreached} />
          <NavItem to="/activity" icon={History} label="Recent changes" />
          <div className="nav-gap" />
          <NavItem to="/standards" icon={BookOpen} label="Data standards" />
          {isAdmin && <NavItem to="/admin/users" icon={UserCog} label="Users and access" />}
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
            <HelpButton />
            <AlertBell />
          </div>
        </header>
        <main className="content">
          {syncError && <div className="banner banner-amber sync-banner">{syncError}</div>}
          <Outlet />
        </main>
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <ChangeToasts />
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
  const auth = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [changing, setChanging] = useState(false);
  const [theme, setThemeState] = useState<ThemePref>(getTheme);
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

  const server = auth.mode === 'server';
  const canReset = !server || auth.me?.isAdmin;
  const name = me?.name ?? auth.me?.email ?? 'Signed in';

  return (
    <div className="usermenu" ref={ref}>
      <button className="usermenu-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Avatar initials={me?.initials ?? '?'} size={24} />
        <span className="usermenu-text">
          <span className="strong">{name}</span>
          <span className="muted">{me ? `${me.role}, ${branch.get(me.branchId)?.name}` : auth.me?.email}</span>
        </span>
        <ChevronDown size={14} className="muted" />
      </button>
      {open && (
        <div className="menu">
          {server ? (
            <>
              <div className="menu-label">{auth.me?.email}</div>
              <button
                className="menu-item"
                onClick={() => {
                  setChanging(true);
                  setOpen(false);
                }}
              >
                <KeyRound size={14} />
                <span>Change password</span>
              </button>
              {auth.me?.isAdmin && (
                <button
                  className="menu-item"
                  onClick={() => {
                    nav('/admin/users');
                    setOpen(false);
                  }}
                >
                  <UserCog size={14} />
                  <span>Users and access</span>
                </button>
              )}
            </>
          ) : (
            <>
              <div className="menu-label">Switch demo user</div>
              {state.users.map((u) => (
                <button
                  key={u.id}
                  className={u.id === me?.id ? 'menu-item active' : 'menu-item'}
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
            </>
          )}
          <div className="menu-sep" />
          <div className="menu-label">Appearance</div>
          <div className="menu-theme" role="radiogroup" aria-label="Appearance">
            {(['system', 'light', 'dark'] as ThemePref[]).map((t) => (
              <button
                key={t}
                role="radio"
                aria-checked={theme === t}
                className={theme === t ? 'on' : ''}
                onClick={() => {
                  setTheme(t);
                  setThemeState(t);
                }}
              >
                {t === 'system' ? <Monitor size={13} /> : t === 'light' ? <Sun size={13} /> : <Moon size={13} />}
                {t === 'system' ? 'System' : t === 'light' ? 'Light' : 'Dark'}
              </button>
            ))}
          </div>
          {canReset && (
            <>
              <div className="menu-sep" />
              <button
                className="menu-item"
                onClick={() => {
                  if (confirm(server ? 'Reset the demo data for everyone? All changes made in BranchLink will be replaced by the starting fleet.' : 'Reset all demo data to the starting fleet?'))
                    dispatch({ type: 'reset' });
                  setOpen(false);
                }}
              >
                <RotateCcw size={14} />
                <span>Reset demo data</span>
              </button>
            </>
          )}
          {server && (
            <>
              <div className="menu-sep" />
              <button className="menu-item" onClick={() => auth.signOut()}>
                <LogOut size={14} />
                <span>Sign out</span>
              </button>
            </>
          )}
        </div>
      )}
      {changing && (
        <Modal title="Change password" onClose={() => setChanging(false)}>
          <ChangePasswordForm onDone={() => setChanging(false)} />
        </Modal>
      )}
    </div>
  );
}

function ChangePasswordForm({ onDone }: { onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  if (saved)
    return (
      <div>
        <p className="banner banner-green">Password changed. Other devices signed in to your account have been signed out.</p>
        <button className="btn block" onClick={onDone} style={{ marginTop: 12 }}>
          Done
        </button>
      </div>
    );
  return (
    <PasswordFields
      submitLabel="Change password"
      onSubmit={async (current, next) => {
        await api('/api/auth/password', { body: { current, next } });
        setSaved(true);
      }}
    />
  );
}
