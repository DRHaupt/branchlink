import { useDeferredValue, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search, X } from 'lucide-react';
import { CustomerModal } from '../components/CustomerModals';
import { FlagMark } from '../components/Flag';
import { useLookups, useStore } from '../data/store';
import { Pill } from '../components/ui';
import { creditMeta } from '../lib/meta';
import { fmtMoney, timeAgo } from '../lib/format';
import { contractValue } from '../lib/rentals';
import { useRowNav } from '../lib/useRowNav';
import type { Customer } from '../data/types';

type ViewKey = 'all' | 'flagged' | 'active' | 'credit' | 'incidents';

interface Row {
  c: Customer;
  onRent: number;
  reserved: number;
  ytd: number;
  pipeline: number;
  incidents: number;
  flagged: boolean;
  lastContact?: string;
}

const views: { key: ViewKey; label: string; test: (r: Row) => boolean }[] = [
  { key: 'all', label: 'All customers', test: () => true },
  { key: 'flagged', label: 'Flagged', test: (r) => r.flagged },
  { key: 'active', label: 'Equipment on rent', test: (r) => r.onRent > 0 },
  { key: 'credit', label: 'Credit attention', test: (r) => r.c.creditStatus === 'review' || r.c.creditStatus === 'hold' },
  { key: 'incidents', label: 'Open incidents', test: (r) => r.incidents > 0 },
];

export function Customers() {
  const { state } = useStore();
  const { branch, user } = useLookups();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const q = params.get('q') ?? '';
  const dq = useDeferredValue(q);
  const view = (params.get('view') as ViewKey) || 'all';
  const fBranch = params.get('branch') ?? '';

  const set = (k: string, v: string | null) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (v) p.set(k, v);
        else p.delete(k);
        return p;
      },
      { replace: true },
    );

  // One pass over each collection to build account rollups.
  const all = useMemo<Row[]>(() => {
    const yearStart = new Date(new Date().getFullYear(), 0, 1).toISOString();
    const acc = new Map<string, Row>(state.customers.map((c) => [c.id, { c, onRent: 0, reserved: 0, ytd: 0, pipeline: 0, incidents: 0, flagged: false }]));
    for (const r of state.rentals) {
      const row = acc.get(r.customerId);
      if (!row) continue;
      if (r.status === 'active') row.onRent++;
      if (r.status === 'reserved') row.reserved++;
      if ((r.status === 'active' || r.status === 'returned') && r.start >= yearStart) row.ytd += contractValue(r);
    }
    for (const o of state.opportunities) {
      const row = acc.get(o.customerId);
      if (row && o.stage !== 'won' && o.stage !== 'lost') row.pipeline += o.value;
    }
    for (const i of state.incidents) {
      const row = acc.get(i.customerId);
      if (row && i.status === 'open') row.incidents++;
    }
    for (const ix of state.interactions) {
      const row = acc.get(ix.customerId);
      if (row && (!row.lastContact || ix.at > row.lastContact)) row.lastContact = ix.at;
    }
    for (const f of state.flags ?? []) {
      const row = f.active && f.targetType === 'customer' ? acc.get(f.targetId) : undefined;
      if (row) row.flagged = true;
    }
    return [...acc.values()];
  }, [state.customers, state.rentals, state.opportunities, state.incidents, state.interactions, state.flags]);

  const base = useMemo(() => {
    const s = dq.trim().toLowerCase();
    return all.filter((r) => {
      if (fBranch && r.c.homeBranchId !== fBranch) return false;
      if (s) {
        const hay = `${r.c.name} ${r.c.accountNo} ${r.c.industry ?? ''} ${r.c.city ?? ''} ${r.c.contacts?.map((x) => x.name).join(' ') ?? ''}`.toLowerCase();
        if (!hay.includes(s)) return false;
      }
      return true;
    });
  }, [all, dq, fBranch]);

  const counts = useMemo(() => {
    const c = { all: 0, flagged: 0, active: 0, credit: 0, incidents: 0 } as Record<ViewKey, number>;
    for (const r of base) for (const v of views) if (v.test(r)) c[v.key]++;
    return c;
  }, [base]);

  const rows = useMemo(() => {
    const test = views.find((v) => v.key === view)!.test;
    return base.filter(test).sort((x, y) => y.ytd - x.ytd);
  }, [base, view]);

  const { cursor, setCursor, ref } = useRowNav(rows.length, (i) => rows[i] && nav(`/customers/${rows[i].c.id}`));

  const totals = useMemo(() => {
    let ytd = 0;
    let pipeline = 0;
    for (const r of rows) {
      ytd += r.ytd;
      pipeline += r.pipeline;
    }
    return { ytd, pipeline };
  }, [rows]);

  return (
    <div className="workspace">
      <div className="ws-head">
        <h1>Customers</h1>
        <div className="ws-actions">
          <button className="btn primary" onClick={() => setAdding(true)}>
            <Plus size={14} /> New customer
          </button>
        </div>
      </div>
      {adding && <CustomerModal onClose={() => setAdding(false)} onCreated={(id) => nav(`/customers/${id}`)} />}

      <div className="viewtabs" role="tablist" aria-label="Views">
        {views.map((v) => (
          <button key={v.key} role="tab" aria-selected={view === v.key} className={view === v.key ? 'viewtab on' : 'viewtab'} onClick={() => set('view', v.key === 'all' ? null : v.key)}>
            {v.label}
            <span className="viewtab-count">{counts[v.key]}</span>
          </button>
        ))}
      </div>

      <div className="toolbar">
        <div className="input-icon">
          <Search size={14} />
          <input className="input" placeholder="Filter by name, account #, contact, city" value={q} onChange={(e) => set('q', e.target.value || null)} />
        </div>
        <select className="select" value={fBranch} onChange={(e) => set('branch', e.target.value || null)} aria-label="Home branch">
          <option value="">All home branches</option>
          {state.branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        {(q || fBranch) && (
          <button
            className="btn ghost"
            onClick={() => {
              set('q', null);
              set('branch', null);
            }}
          >
            <X size={14} /> Clear filters
          </button>
        )}
        <span className="toolbar-count">
          <span className="mono">{fmtMoney(totals.ytd, { compact: true })}</span> YTD, <span className="mono">{fmtMoney(totals.pipeline, { compact: true })}</span> open pipeline
        </span>
      </div>

      <div className="ws-body">
        <div className="grid-wrap" ref={ref}>
          <table className="grid">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Home branch</th>
                <th>Account manager</th>
                <th className="num">On rent</th>
                <th className="num">Reserved</th>
                <th className="num">YTD revenue</th>
                <th className="num">Open pipeline</th>
                <th className="num">Incidents</th>
                <th className="num">Last contact</th>
                <th>Credit</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr
                  key={r.c.id}
                  data-row={i}
                  className={i === cursor ? 'row is-active' : 'row'}
                  onClick={() => {
                    setCursor(i);
                    nav(`/customers/${r.c.id}`);
                  }}
                >
                  <td className="cell-id">
                    <span className="strong-name">
                      {r.c.name}
                      <FlagMark type="customer" id={r.c.id} />
                    </span>
                    <span className="sub">
                      <span className="mono">{r.c.accountNo}</span> {r.c.industry}
                    </span>
                  </td>
                  <td>{r.c.homeBranchId ? branch.get(r.c.homeBranchId)?.name : '–'}</td>
                  <td>{r.c.accountManagerId ? user.get(r.c.accountManagerId)?.name : '–'}</td>
                  <td className="num mono">{r.onRent || <span className="faint">0</span>}</td>
                  <td className="num mono">{r.reserved || <span className="faint">0</span>}</td>
                  <td className="num mono">{fmtMoney(r.ytd)}</td>
                  <td className="num mono">{r.pipeline ? fmtMoney(r.pipeline) : <span className="faint">–</span>}</td>
                  <td className="num mono">{r.incidents ? <span className="t-red">{r.incidents}</span> : <span className="faint">0</span>}</td>
                  <td className="num muted">{r.lastContact ? timeAgo(r.lastContact) : '–'}</td>
                  <td>
                    {r.c.creditStatus && (
                      <Pill tone={creditMeta[r.c.creditStatus].tone}>{creditMeta[r.c.creditStatus].label}</Pill>
                    )}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={10} className="empty">
                    No customers match. Clear a filter or switch to All customers.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
