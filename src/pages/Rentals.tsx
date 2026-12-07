import { useDeferredValue, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { useLookups, useStore } from '../data/store';
import { Pill } from '../components/ui';
import { LifecycleBar } from '../components/Lifecycle';
import { RentalDrawer } from '../components/RentalDrawer';
import { FlagMark } from '../components/Flag';
import { contractStatusMeta } from '../lib/meta';
import { fmtMoney, fmtShortDate } from '../lib/format';
import { contractDays, contractValue, isOverdue } from '../lib/rentals';
import { useRowNav } from '../lib/useRowNav';
import type { Rental } from '../data/types';

type ViewKey = 'out' | 'due' | 'overdue' | 'reserved' | 'flagged' | 'returned' | 'all';
const DAY = 86_400_000;

const views: { key: ViewKey; label: string; test: (r: Rental, now: number, flagged: Set<string>) => boolean }[] = [
  { key: 'out', label: 'Out on rent', test: (r) => r.status === 'active' },
  { key: 'due', label: 'Due back in 7 days', test: (r, now) => r.status === 'active' && new Date(r.end).getTime() >= now && new Date(r.end).getTime() < now + 7 * DAY },
  { key: 'overdue', label: 'Overdue', test: (r) => isOverdue(r) },
  { key: 'reserved', label: 'Reserved', test: (r) => r.status === 'reserved' },
  { key: 'flagged', label: 'Flagged', test: (r, _now, flagged) => flagged.has(r.id) },
  { key: 'returned', label: 'Returned, last 90 days', test: (r, now) => r.status === 'returned' && !!r.returnedAt && new Date(r.returnedAt).getTime() > now - 90 * DAY },
  { key: 'all', label: 'All contracts', test: () => true },
];

export function Rentals() {
  const { state } = useStore();
  const { asset, customer, branch } = useLookups();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const dq = useDeferredValue(q);
  const view = (params.get('view') as ViewKey) || 'out';
  const fBranch = params.get('branch') ?? '';
  const openId = params.get('contract');

  const set = (patch: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) {
          if (v) p.set(k, v);
          else p.delete(k);
        }
        return p;
      },
      { replace: true },
    );

  const now = useMemo(() => Date.now(), []);
  const flagged = useMemo(() => new Set((state.flags ?? []).filter((f) => f.active && f.targetType === 'rental').map((f) => f.targetId)), [state.flags]);

  const base = useMemo(() => {
    const s = dq.trim().toLowerCase();
    return state.rentals.filter((r) => {
      if (fBranch && r.branchId !== fBranch) return false;
      if (s) {
        const a = asset.get(r.assetId);
        const hay = `${r.rentalNo} ${r.poNumber ?? ''} ${r.jobsite} ${customer.get(r.customerId)?.name ?? ''} ${a?.assetNo ?? ''} ${a?.type ?? ''}`.toLowerCase();
        if (!hay.includes(s)) return false;
      }
      return true;
    });
  }, [state.rentals, dq, fBranch, asset, customer]);

  const counts = useMemo(() => {
    const c = {} as Record<ViewKey, number>;
    for (const v of views) c[v.key] = 0;
    for (const r of base) for (const v of views) if (v.test(r, now, flagged)) c[v.key]++;
    return c;
  }, [base, now, flagged]);

  const rows = useMemo(() => {
    const test = views.find((v) => v.key === view)!.test;
    const list = base.filter((r) => test(r, now, flagged));
    // Open work sorts by what needs attention first; history by most recent.
    if (view === 'returned') return list.sort((x, y) => (y.returnedAt ?? '').localeCompare(x.returnedAt ?? ''));
    if (view === 'all') return list.sort((x, y) => y.start.localeCompare(x.start));
    if (view === 'reserved') return list.sort((x, y) => x.start.localeCompare(y.start));
    return list.sort((x, y) => x.end.localeCompare(y.end));
  }, [base, view, now, flagged]);

  const { cursor, setCursor, ref } = useRowNav(rows.length, (i) => rows[i] && set({ contract: rows[i].id }), {
    onEscape: () => set({ contract: null }),
    onMove: (i) => openId && rows[i] && set({ contract: rows[i].id }),
  });

  const open = openId ? state.rentals.find((r) => r.id === openId) : undefined;
  const totalValue = useMemo(() => rows.reduce((s, r) => s + contractValue(r), 0), [rows]);

  return (
    <div className={open ? 'workspace has-drawer' : 'workspace'}>
      <div className="ws-head">
        <h1>Rentals</h1>
      </div>

      <div className="viewtabs" role="tablist" aria-label="Views">
        {views.map((v) => (
          <button key={v.key} role="tab" aria-selected={view === v.key} className={view === v.key ? 'viewtab on' : 'viewtab'} onClick={() => set({ view: v.key === 'out' ? null : v.key, contract: null })}>
            {v.label}
            <span className={v.key === 'overdue' && counts.overdue > 0 ? 'viewtab-count t-red' : 'viewtab-count'}>{counts[v.key]}</span>
          </button>
        ))}
      </div>

      <div className="toolbar">
        <div className="input-icon">
          <Search size={14} />
          <input className="input" placeholder="Filter by contract, PO, customer, asset, jobsite" value={q} onChange={(e) => set({ q: e.target.value || null })} />
        </div>
        <select className="select" value={fBranch} onChange={(e) => set({ branch: e.target.value || null })} aria-label="Branch">
          <option value="">All branches</option>
          {state.branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        {(q || fBranch) && (
          <button className="btn ghost" onClick={() => set({ q: null, branch: null })}>
            <X size={14} /> Clear filters
          </button>
        )}
        <span className="toolbar-count">
          {rows.length} contracts, <span className="mono">{fmtMoney(totalValue, { compact: true })}</span>
        </span>
      </div>

      <div className="ws-body">
        <div className="grid-wrap" ref={ref}>
          <table className="grid">
            <thead>
              <tr>
                <th>Contract</th>
                <th>Customer</th>
                <th>Asset</th>
                <th>Branch</th>
                <th>Jobsite</th>
                <th className="num">Out</th>
                <th className="num">{view === 'returned' ? 'Returned' : 'Due'}</th>
                <th className="num">Days</th>
                <th className="num">Rate / day</th>
                <th className="num">Value</th>
                <th>Lifecycle</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const a = asset.get(r.assetId)!;
                const overdue = isOverdue(r, now);
                return (
                  <tr
                    key={r.id}
                    data-row={i}
                    className={['row', i === cursor ? 'is-active' : '', r.id === openId ? 'is-selected' : ''].join(' ')}
                    onClick={() => {
                      setCursor(i);
                      set({ contract: r.id });
                    }}
                  >
                    <td className="cell-id">
                      <span className="mono strong">
                        {r.rentalNo}
                        <FlagMark type="rental" id={r.id} />
                      </span>
                      <span className="mono sub">{r.poNumber ?? 'No PO'}</span>
                    </td>
                    <td className="ellipsis cell-cust">
                      {customer.get(r.customerId)?.name}
                      <FlagMark type="customer" id={r.customerId} />
                    </td>
                    <td className="cell-equip">
                      <span className="mono">{a.assetNo}</span>
                      <span className="sub">{a.type}</span>
                    </td>
                    <td className="nowrap">{branch.get(r.branchId)?.name}</td>
                    <td className="cell-site">
                      <span className="muted ellipsis">{r.jobsite}</span>
                    </td>
                    <td className="num">{fmtShortDate(r.start)}</td>
                    <td className={overdue ? 'num t-red' : 'num'}>{view === 'returned' ? fmtShortDate(r.returnedAt) : fmtShortDate(r.end)}</td>
                    <td className="num mono">{contractDays(r)}</td>
                    <td className="num mono">{fmtMoney(r.dailyRate)}</td>
                    <td className="num mono">{fmtMoney(contractValue(r))}</td>
                    <td>
                      {view === 'all' ? (
                        <Pill tone="slate" dot={false}>
                          {contractStatusMeta[r.status].label}
                        </Pill>
                      ) : (
                        <LifecycleBar rental={r} />
                      )}
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={11} className="empty">
                    No contracts in this view.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {open && <RentalDrawer rental={open} onClose={() => set({ contract: null })} />}
      </div>
      <div className="kbd-hint">
        <kbd>↑</kbd>
        <kbd>↓</kbd> move <kbd>↵</kbd> open <kbd>Esc</kbd> close
      </div>
    </div>
  );
}
