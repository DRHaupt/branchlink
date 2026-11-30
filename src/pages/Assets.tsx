import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Download, X } from 'lucide-react';
import { useLookups, useStore } from '../data/store';
import { Freshness, PageHeader, ReadinessPill, RentalPill } from '../components/ui';
import { readinessMeta, readinessOrder, rentalStatusMeta, rentalStatusOrder } from '../lib/meta';
import { daysFromNow, fmtNumber, fmtShortDate, freshness } from '../lib/format';
import type { Asset } from '../data/types';

type SortKey = 'assetNo' | 'type' | 'branch' | 'status' | 'readiness' | 'return' | 'inspection' | 'hours';

export function Assets() {
  const { state } = useStore();
  const { branch, customer } = useLookups();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'assetNo', dir: 1 });

  const q = params.get('q') ?? '';
  const fBranch = params.get('branch') ?? '';
  const fCat = params.get('category') ?? '';
  const fReady = params.get('readiness') ?? '';
  const fStatus = params.get('status') ?? '';

  const set = (k: string, v: string) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    setParams(p, { replace: true });
  };

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = state.assets.filter((a) => {
      if (fBranch && a.branchId !== fBranch) return false;
      if (fCat && a.categoryId !== fCat) return false;
      if (fReady && a.readiness !== fReady) return false;
      if (fStatus && a.rentalStatus !== fStatus) return false;
      if (s) {
        const c = a.customerId ? customer.get(a.customerId)?.name ?? '' : '';
        const hay = `${a.assetNo} ${a.serial} ${a.make} ${a.model} ${a.type} ${a.location} ${c} ${a.rentalNo ?? ''}`.toLowerCase();
        if (!hay.includes(s)) return false;
      }
      return true;
    });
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
      }
    };
    return [...list].sort((x, y) => {
      const a = val(x);
      const b = val(y);
      return (a < b ? -1 : a > b ? 1 : 0) * sort.dir;
    });
  }, [state.assets, q, fBranch, fCat, fReady, fStatus, sort, branch, customer]);

  const hasFilters = q || fBranch || fCat || fReady || fStatus;

  const exportCsv = () => {
    const head = ['Asset #', 'Serial', 'Make', 'Model', 'Year', 'Type', 'Branch', 'Location', 'Rental status', 'Readiness', 'Customer', 'Expected return', 'Inspection due', 'Hours'];
    const rows = filtered.map((a) => [
      a.assetNo,
      a.serial,
      a.make,
      a.model,
      a.year,
      a.type,
      branch.get(a.branchId)?.name,
      a.location,
      rentalStatusMeta[a.rentalStatus].label,
      readinessMeta[a.readiness].label,
      a.customerId ? customer.get(a.customerId)?.name : '',
      a.expectedReturn?.slice(0, 10) ?? '',
      a.inspectionDue.slice(0, 10),
      a.hours,
    ]);
    const csv = [head, ...rows].map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const el = document.createElement('a');
    el.href = url;
    el.download = `assets-${new Date().toISOString().slice(0, 10)}.csv`;
    el.click();
    URL.revokeObjectURL(url);
  };

  const Th = ({ k, children, num }: { k: SortKey; children: React.ReactNode; num?: boolean }) => (
    <th className={num ? 'num sortable' : 'sortable'} onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? ((-s.dir) as 1 | -1) : 1 }))}>
      {children}
      {sort.key === k && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
    </th>
  );

  return (
    <>
      <PageHeader
        title="Assets"
        meta={`${filtered.length} of ${state.assets.length} assets`}
        actions={
          <button className="btn" onClick={exportCsv}>
            <Download size={14} /> Export CSV
          </button>
        }
      />

      <div className="filters">
        <input className="input" style={{ width: 260 }} placeholder="Filter by asset #, serial, model, customer…" value={q} onChange={(e) => set('q', e.target.value)} />
        <select className="select" value={fBranch} onChange={(e) => set('branch', e.target.value)}>
          <option value="">All branches</option>
          {state.branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <select className="select" value={fCat} onChange={(e) => set('category', e.target.value)}>
          <option value="">All categories</option>
          {state.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select className="select" value={fReady} onChange={(e) => set('readiness', e.target.value)}>
          <option value="">Any readiness</option>
          {readinessOrder.map((r) => (
            <option key={r} value={r}>
              {readinessMeta[r].label}
            </option>
          ))}
        </select>
        <select className="select" value={fStatus} onChange={(e) => set('status', e.target.value)}>
          <option value="">Any rental status</option>
          {rentalStatusOrder.map((r) => (
            <option key={r} value={r}>
              {rentalStatusMeta[r].label}
            </option>
          ))}
        </select>
        {hasFilters && (
          <button className="btn ghost" onClick={() => setParams({}, { replace: true })}>
            <X size={14} /> Clear
          </button>
        )}
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className="table sticky">
            <thead>
              <tr>
                <Th k="assetNo">Asset #</Th>
                <Th k="type">Equipment</Th>
                <Th k="branch">Branch</Th>
                <th>Location</th>
                <Th k="status">Status</Th>
                <Th k="readiness">Readiness</Th>
                <th>Customer</th>
                <Th k="return">Return</Th>
                <Th k="inspection">Inspection due</Th>
                <Th k="hours" num>
                  Hours
                </Th>
                <th>Data</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((a) => {
                const insp = daysFromNow(a.inspectionDue);
                const ret = a.expectedReturn ? daysFromNow(a.expectedReturn) : null;
                return (
                  <tr key={a.id} className="clickable" onClick={() => nav(`/assets/${a.id}`)}>
                    <td className="mono strong">{a.assetNo}</td>
                    <td>
                      <div className="cell-2">
                        <span>{a.type}</span>
                        <span className="muted">
                          {a.year} {a.make} {a.model}
                        </span>
                      </div>
                    </td>
                    <td className="nowrap">{branch.get(a.branchId)?.name}</td>
                    <td className="ellipsis muted" style={{ maxWidth: 200 }}>
                      {a.location}
                    </td>
                    <td>
                      <RentalPill value={a.rentalStatus} />
                    </td>
                    <td>
                      <ReadinessPill value={a.readiness} short />
                    </td>
                    <td className="ellipsis" style={{ maxWidth: 180 }}>
                      {a.customerId ? customer.get(a.customerId)?.name : <span className="muted">—</span>}
                    </td>
                    <td className={ret !== null && ret < 0 ? 'nowrap t-red' : 'nowrap'}>{a.expectedReturn ? fmtShortDate(a.expectedReturn) : <span className="muted">—</span>}</td>
                    <td className={insp < 0 ? 'nowrap t-red' : insp <= 14 ? 'nowrap t-amber' : 'nowrap'}>{fmtShortDate(a.inspectionDue)}</td>
                    <td className="num">{fmtNumber(a.hours)}</td>
                    <td>
                      <Freshness level={freshness(a.dataUpdatedAt)} />
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={11} className="empty">
                    No assets match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
