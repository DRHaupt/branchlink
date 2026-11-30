import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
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
  Truck,
  Users,
} from 'lucide-react';
import { useLookups, useStore } from '../data/store';
import { Avatar, ReadinessPill } from './ui';

const nav = [
  { to: '/', label: 'Overview', icon: LayoutGrid, end: true },
  { to: '/assets', label: 'Assets', icon: Boxes },
  { to: '/availability', label: 'Availability', icon: Network },
  { to: '/exceptions', label: 'Exceptions', icon: AlertTriangle, badge: true },
];

const later = [
  { label: 'Customers', icon: Users },
  { label: 'Dispatch', icon: Truck },
];

export function Layout() {
  const { state } = useStore();
  const [navOpen, setNavOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setNavOpen(false), [loc.pathname]);

  const openExceptions = state.exceptions.filter((e) => e.status !== 'resolved').length;

  return (
    <div className={navOpen ? 'shell nav-open' : 'shell'}>
      <aside className="sidebar">
        <div className="brand">
          <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden>
            <rect width="32" height="32" rx="6" fill="currentColor" />
            <path d="M9 9h8a4 4 0 0 1 0 8H9zM9 17h9a4 4 0 0 1 0 8H9z" fill="none" stroke="var(--side-bg)" strokeWidth="2.4" />
          </svg>
          <span>BranchLink</span>
        </div>
        <nav className="nav">
          <div className="nav-group">Operations</div>
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className="nav-item">
              <n.icon size={16} strokeWidth={1.75} />
              <span>{n.label}</span>
              {n.badge && openExceptions > 0 && <span className="nav-badge">{openExceptions}</span>}
            </NavLink>
          ))}
          <NavLink to="/field" className="nav-item">
            <ScanLine size={16} strokeWidth={1.75} />
            <span>Field Check</span>
          </NavLink>
          <div className="nav-group">Reference</div>
          <NavLink to="/standards" className="nav-item">
            <BookOpen size={16} strokeWidth={1.75} />
            <span>Data Standards</span>
          </NavLink>
          <div className="nav-group">Coming later</div>
          {later.map((n) => (
            <span key={n.label} className="nav-item disabled" title="Planned for a later release">
              <n.icon size={16} strokeWidth={1.75} />
              <span>{n.label}</span>
            </span>
          ))}
        </nav>
        <div className="side-foot">RMER · Internal</div>
      </aside>
      <div className="scrim" onClick={() => setNavOpen(false)} />
      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setNavOpen((o) => !o)} aria-label="Menu">
            <Menu size={18} />
          </button>
          <GlobalSearch />
          <div className="topbar-right">
            <UserMenu />
          </div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function GlobalSearch() {
  const { state } = useStore();
  const { branch, customer } = useLookups();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    return state.assets
      .filter((a) => {
        const c = a.customerId ? customer.get(a.customerId)?.name ?? '' : '';
        return `${a.assetNo} ${a.serial} ${a.make} ${a.model} ${a.type} ${c} ${a.rentalNo ?? ''}`.toLowerCase().includes(s);
      })
      .slice(0, 8);
  }, [q, state.assets, customer]);

  const go = (id: string) => {
    setQ('');
    setOpen(false);
    ref.current?.blur();
    nav(`/assets/${id}`);
  };

  return (
    <div className="gsearch">
      <Search size={15} className="gsearch-icon" />
      <input
        ref={ref}
        value={q}
        placeholder="Search asset #, serial, model, customer or rental #"
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setActive((i) => Math.min(i + 1, results.length - 1));
          if (e.key === 'ArrowUp') setActive((i) => Math.max(i - 1, 0));
          if (e.key === 'Enter') {
            if (results[active]) go(results[active].id);
            else if (q.trim()) {
              nav(`/assets?q=${encodeURIComponent(q.trim())}`);
              setOpen(false);
            }
          }
          if (e.key === 'Escape') ref.current?.blur();
        }}
      />
      <kbd className="gsearch-kbd">/</kbd>
      {open && q.trim().length >= 2 && (
        <div className="gsearch-pop">
          {results.length === 0 ? (
            <div className="gsearch-empty">No matching assets</div>
          ) : (
            results.map((a, i) => (
              <button
                key={a.id}
                className={i === active ? 'gsearch-row active' : 'gsearch-row'}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => go(a.id)}
                onMouseEnter={() => setActive(i)}
              >
                <span className="mono strong">{a.assetNo}</span>
                <span className="gsearch-desc">
                  {a.make} {a.model} · {a.type}
                </span>
                <span className="muted">{branch.get(a.branchId)?.code}</span>
                <ReadinessPill value={a.readiness} short />
              </button>
            ))
          )}
          {q.trim() && (
            <button
              className="gsearch-all"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                nav(`/assets?q=${encodeURIComponent(q.trim())}`);
                setOpen(false);
              }}
            >
              View all results in Assets
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { state, dispatch } = useStore();
  const { me, branch } = useLookups();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  return (
    <div className="usermenu" ref={ref}>
      <button className="usermenu-btn" onClick={() => setOpen((o) => !o)}>
        <Avatar initials={me.initials} size={26} />
        <span className="usermenu-text">
          <span className="strong">{me.name}</span>
          <span className="muted">
            {me.role} · {branch.get(me.branchId)?.name}
          </span>
        </span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="menu">
          <div className="menu-label">Switch user (demo)</div>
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
