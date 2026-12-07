import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Download, Plus, Search, X } from 'lucide-react';
import { AddAssetModal } from '../components/AddAssetModal';
import { useLookups, useStore } from '../data/store';
import { FlagMark } from '../components/Flag';
import { ReadinessPill, RentalPill } from '../components/ui';
import { AssetDrawer } from '../components/AssetDrawer';
import { readinessMeta, readinessOrder, rentalStatusMeta, rentalStatusOrder } from '../lib/meta';
import { daysFromNow, fmtNumber, fmtShortDate, timeAgo } from '../lib/format';
import type { Asset } from '../data/types';

type SortKey = 'assetNo' | 'type' | 'branch' | 'status' | 'readiness' | 'return' | 'inspection' | 'hours' | 'updated';
type ViewKey = 'all' | 'available' | 'on_rent' | 'moving' | 'review' | 'oos' | 'flagged';

const views: { key: ViewKey; label: string; test: (a: Asset, flagged: Set<string>) => boolean }[] = [
  { key: 'all', label: 'All assets', test: () => true },
  { key: 'available', label: 'Available now', test: (a) => a.rentalStatus === 'available' && (a.readiness === 'ready' || a.readiness === 'advisory') },
  { key: 'on_rent', label: 'On rent', test: (a) => a.rentalStatus === 'on_rent' },
  { key: 'moving', label: 'Reserved or in transit', test: (a) => a.rentalStatus === 'reserved' || a.rentalStatus === 'in_transit' },
  { key: 'review', label: 'Needs review', test: (a) => a.readiness === 'review' },
  { key: 'oos', label: 'Out of service', test: (a) => a.readiness === 'oos' },
  { key: 'flagged', label: 'Flagged', test: (a, flagged) => flagged.has(a.id) },
];

export function Assets() {
  const { state } = useStore();
  const { branch, customer } = useLookups();
  const [params, setParams] = useSearchParams();
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'assetNo', dir: 1 });
  const [cursor, setCursor] = useState(0);
  const [adding, setAdding] = useState(false);
  const tableRef = useRef<HTMLDivElement>(null);
  const filterRef = useRef<HTMLInputElement>(null);

  const q = params.get('q') ?? '';
  const dq = useDeferredValue(q);
  const view = (params.get('view') as ViewKey) || 'all';
  const fBranch = params.get('branch') ?? '';
  const fCat = params.get('category') ?? '';
  const fReady = params.get('readiness') ?? '';
  const fStatus = params.get('status') ?? '';
  const openId = params.get('asset');

  const set = useCallback(
    (patch: Record<string, string | null>) => {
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
    },
    [setParams],
  );

  // Base set: dropdown filters + text, before the view tab. Counts on tabs reflect this set.
  const base = useMemo(() => {
    const s = dq.trim().toLowerCase();
    return state.assets.filter((a) => {
      if (fBranch && a.branchId !== fBranch) return false;
      if (fCat && a.categoryId !== fCat) return false;
      if (fReady && a.readiness !== fReady) return false;
      if (fStatus && a.rentalStatus !== fStatus) return false;
      if (s) {
        const c = a.customerId ? customer.get(a.customerId)?.name ?? '' : '';
        const hay = `${a.assetNo} ${a.serial} ${a.make} ${a.model} ${a.type} ${a.location} ${a.bay ?? ''} ${c} ${a.rentalNo ?? ''}`.toLowerCase();
        if (!hay.includes(s)) return false;
      }
      return true;
    });
  }, [state.assets, dq, fBranch, fCat, fReady, fStatus, customer]);

  const flagged = useMemo(() => new Set((state.flags ?? []).filter((f) => f.active && f.targetType === 'asset').map((f) => f.targetId)), [state.flags]);

  const counts = useMemo(() => {
    const c = {} as Record<ViewKey, number>;
    for (const v of views) c[v.key] = 0;
    for (const a of base) for (const v of views) if (v.test(a, flagged)) c[v.key]++;
    return c;
  }, [base, flagged]);

  const rows = useMemo(() => {
    const test = views.find((v) => v.key === view)?.test ?? (() => true);
    const val = (a: Asset): string | number => {
      switch (sort.key) {
        case 'assetNo':
          return a.assetNo;
        case 'type':
          return a.type;
        case 'branch':
          return branch.get(a.branchId)?.name ?? '';
        case 'status':
          return rentalStatusOrder.indexOf(a.rentalStatus);
        case 'readiness':
          return readinessOrder.indexOf(a.readiness);
        case 'return':
          return a.expectedReturn ?? '9999';
        case 'inspection':
          return a.inspectionDue;
        case 'hours':
          return a.hours;
        case 'updated':
          return a.dataUpdatedAt;
      }
    };
    return base
      .filter((a) => test(a, flagged))
      .map((a) => ({ a, k: val(a) }))
      .sort((x, y) => (x.k < y.k ? -1 : x.k > y.k ? 1 : 0) * sort.dir)
      .map((r) => r.a);
  }, [base, view, sort, branch, flagged]);

  // Keep the cursor on the open asset when it changes from outside (palette, URL).
  useEffect(() => {
    if (!openId) return;
    const i = rows.findIndex((a) => a.id === openId);
    if (i >= 0) setCursor(i);
  }, [openId, rows]);

  useEffect(() => {
    if (cursor > rows.length - 1) setCursor(Math.max(rows.length - 1, 0));
  }, [rows.length, cursor]);

  useEffect(() => {
    tableRef.current?.querySelector<HTMLElement>(`[data-row="${cursor}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  const openRow = useCallback((i: number) => {
    const a = rows[i];
    if (a) set({ asset: a.id });
  }, [rows, set]);

  // Table keyboard navigation. Ignored while typing in a field or when a modal is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [role="dialog"]') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('.modal-backdrop, .palette-backdrop')) return;
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        setCursor((c) => {
          const n = Math.min(c + 1, rows.length - 1);
          if (openId && rows[n]) set({ asset: rows[n].id });
          return n;
        });
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        setCursor((c) => {
          const n = Math.max(c - 1, 0);
          if (openId && rows[n]) set({ asset: rows[n].id });
          return n;
        });
      } else if (e.key === 'Enter' && !t.closest('button, a')) {
        e.preventDefault();
        openRow(cursor);
      } else if (e.key === 'Escape' && openId) {
        set({ asset: null });
      } else if (e.key === '/') {
        e.preventDefault();
        filterRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rows, cursor, openId, openRow, set]);

  const hasFilters = q || fBranch || fCat || fReady || fStatus;
  const openAsset = openId ? state.assets.find((a) => a.id === openId) : undefined;

  const exportCsv = () => {
    const head = ['Asset #', 'Serial', 'Make', 'Model', 'Year', 'Type', 'Branch', 'Bay', 'Location', 'Rental status', 'Readiness', 'Customer', 'Expected return', 'Inspection due', 'Hours'];
    const lines = rows.map((a) => [
      a.assetNo, a.serial, a.make, a.model, a.year, a.type, branch.get(a.branchId)?.name, a.bay ?? '', a.location,
      rentalStatusMeta[a.rentalStatus].label, readinessMeta[a.readiness].label, a.customerId ? customer.get(a.customerId)?.name : '',
      a.expectedReturn?.slice(0, 10) ?? '', a.inspectionDue.slice(0, 10), a.hours,
    ]);
    const csv = [head, ...lines].map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const el = document.createElement('a');
    el.href = url;
    el.download = `assets-${new Date().toISOString().slice(0, 10)}.csv`;
    el.click();
    URL.revokeObjectURL(url);
  };

  const toggleSort = (k: SortKey) => setSort((s) => ({ key: k, dir: s.key === k ? ((-s.dir) as 1 | -1) : 1 }));

  return (
    <div className={openAsset ? 'workspace has-drawer' : 'workspace'}>
      <div className="ws-head">
        <h1>Assets</h1>
        <div className="ws-actions">
          <button className="btn" onClick={exportCsv}>
            <Download size={14} /> Export
          </button>
          <button className="btn primary" onClick={() => setAdding(true)}>
            <Plus size={14} /> Add asset
          </button>
        </div>
      </div>

      <div className="viewtabs" role="tablist" aria-label="Views">
        {views.map((v) => (
          <button
            key={v.key}
            role="tab"
            aria-selected={view === v.key}
            className={view === v.key ? 'viewtab on' : 'viewtab'}
            onClick={() => set({ view: v.key === 'all' ? null : v.key })}
          >
            {v.label}
            <span className="viewtab-count">{counts[v.key]}</span>
          </button>
        ))}
      </div>

      <div className="toolbar">
        <div className="input-icon">
          <Search size={14} />
          <input
            ref={filterRef}
            className="input"
            placeholder="Filter by asset #, serial, bay, customer"
            value={q}
            onChange={(e) => set({ q: e.target.value || null })}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                if (q) set({ q: null });
                else filterRef.current?.blur();
              }
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                filterRef.current?.blur();
                setCursor(0);
              }
            }}
          />
        </div>
        <select className="select" value={fBranch} onChange={(e) => set({ branch: e.target.value || null })} aria-label="Branch">
          <option value="">All branches</option>
          {state.branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <select className="select" value={fCat} onChange={(e) => set({ category: e.target.value || null })} aria-label="Category">
          <option value="">All categories</option>
          {state.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select className="select" value={fReady} onChange={(e) => set({ readiness: e.target.value || null })} aria-label="Readiness">
          <option value="">Any readiness</option>
          {readinessOrder.map((r) => (
            <option key={r} value={r}>
              {readinessMeta[r].label}
            </option>
          ))}
        </select>
        <select className="select" value={fStatus} onChange={(e) => set({ status: e.target.value || null })} aria-label="Rental status">
          <option value="">Any status</option>
          {rentalStatusOrder.map((r) => (
            <option key={r} value={r}>
              {rentalStatusMeta[r].label}
            </option>
          ))}
        </select>
        {hasFilters && (
          <button className="btn ghost" onClick={() => set({ q: null, branch: null, category: null, readiness: null, status: null })}>
            <X size={14} /> Clear filters
          </button>
        )}
        <span className="toolbar-count">
          {rows.length} {rows.length === 1 ? 'asset' : 'assets'}
        </span>
      </div>

      <div className="ws-body">
        <div className="grid-wrap" ref={tableRef}>
          <table className="grid" aria-rowcount={rows.length}>
            <thead>
              <tr>
                <SortTh k="assetNo" sort={sort} onSort={toggleSort}>Asset # / serial</SortTh>
                <SortTh k="type" sort={sort} onSort={toggleSort}>Equipment</SortTh>
                <SortTh k="branch" sort={sort} onSort={toggleSort}>Branch</SortTh>
                <th>Bay / site</th>
                <SortTh k="status" sort={sort} onSort={toggleSort}>Status</SortTh>
                <SortTh k="readiness" sort={sort} onSort={toggleSort}>Readiness</SortTh>
                <th>Customer</th>
                <SortTh k="return" sort={sort} onSort={toggleSort}>Return</SortTh>
                <SortTh k="inspection" sort={sort} onSort={toggleSort}>Inspection</SortTh>
                <SortTh k="hours" sort={sort} onSort={toggleSort} num>Hours</SortTh>
                <SortTh k="updated" sort={sort} onSort={toggleSort} num>Updated</SortTh>
              </tr>
            </thead>
            <tbody>
              {rows.map((a, i) => (
                <AssetRow
                  key={a.id}
                  a={a}
                  index={i}
                  active={i === cursor}
                  selected={a.id === openId}
                  branchName={branch.get(a.branchId)?.name ?? ''}
                  customerName={a.customerId ? customer.get(a.customerId)?.name : undefined}
                  onOpen={(idx) => {
                    setCursor(idx);
                    openRow(idx);
                  }}
                />
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={11} className="empty">
                    No assets match. Clear a filter or switch to All assets.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {openAsset && <AssetDrawer asset={openAsset} onClose={() => set({ asset: null })} />}
      </div>
      {adding && <AddAssetModal onClose={() => setAdding(false)} onCreated={(id) => set({ asset: id, q: null, view: null })} />}
      <div className="kbd-hint">
        <kbd>↑</kbd>
        <kbd>↓</kbd> move <kbd>↵</kbd> open <kbd>Esc</kbd> close <kbd>/</kbd> filter
      </div>
    </div>
  );
}

function SortTh({
  k,
  sort,
  onSort,
  num,
  children,
}: {
  k: SortKey;
  sort: { key: SortKey; dir: 1 | -1 };
  onSort: (k: SortKey) => void;
  num?: boolean;
  children: React.ReactNode;
}) {
  const on = sort.key === k;
  return (
    <th className={num ? 'num' : undefined} aria-sort={on ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button className="th-btn" onClick={() => onSort(k)}>
        {children}
        {on ? sort.dir === 1 ? <ArrowUp size={11} /> : <ArrowDown size={11} /> : null}
      </button>
    </th>
  );
}

function AssetRow({
  a,
  index,
  active,
  selected,
  branchName,
  customerName,
  onOpen,
}: {
  a: Asset;
  index: number;
  active: boolean;
  selected: boolean;
  branchName: string;
  customerName?: string;
  onOpen: (i: number) => void;
}) {
  const insp = daysFromNow(a.inspectionDue);
  const ret = a.expectedReturn ? daysFromNow(a.expectedReturn) : null;
  const cls = ['row', active ? 'is-active' : '', selected ? 'is-selected' : ''].join(' ');
  return (
    <tr className={cls} data-row={index} onClick={() => onOpen(index)} aria-selected={selected}>
      <td className="cell-id">
        <span className="mono strong">
          {a.assetNo}
          <FlagMark type="asset" id={a.id} />
        </span>
        <span className="mono sub">{a.serial}</span>
      </td>
      <td className="cell-equip">
        <span>{a.type}</span>
        <span className="sub">
          {a.year} {a.make} {a.model}
        </span>
      </td>
      <td className="nowrap">{branchName}</td>
      <td className="cell-site">{a.bay ? <span className="mono">{a.bay}</span> : <span className="muted ellipsis">{a.location}</span>}</td>
      <td>
        <RentalPill value={a.rentalStatus} />
      </td>
      <td>
        <ReadinessPill value={a.readiness} short />
      </td>
      <td className="ellipsis cell-cust">{customerName ?? <span className="faint">–</span>}</td>
      <td className={ret !== null && ret < 0 ? 'nowrap num-cell t-red' : 'nowrap num-cell'}>{a.expectedReturn ? fmtShortDate(a.expectedReturn) : <span className="faint">–</span>}</td>
      <td className={insp < 0 ? 'nowrap num-cell t-red' : insp <= 14 ? 'nowrap num-cell t-amber' : 'nowrap num-cell'}>{fmtShortDate(a.inspectionDue)}</td>
      <td className="num mono">{fmtNumber(a.hours)}</td>
      <td className="num muted nowrap">{timeAgo(a.dataUpdatedAt)}</td>
    </tr>
  );
}
