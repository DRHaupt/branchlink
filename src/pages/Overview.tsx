import { useCallback, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLookups, useStore } from '../data/store';
import { Plus } from 'lucide-react';
import { AddAssetModal } from '../components/AddAssetModal';
import { FlaggedCard } from '../components/Flag';
import { SlaCard } from './Sla';
import { Card, ExStatusPill, PageHeader, PriorityTag, ReadinessPill } from '../components/ui';
import { readinessMeta, readinessOrder, exceptionTypeMeta } from '../lib/meta';
import { daysFromNow, fmtShortDate, relativeDays } from '../lib/format';
import type { Readiness } from '../data/types';

export function Overview({ switcher }: { switcher?: React.ReactNode } = {}) {
  const { state } = useStore();
  const { branch, customer, user, asset: assetById } = useLookups();
  const nav = useNavigate();
  const [adding, setAdding] = useState(false);
  const [region, setRegion] = useState<'all' | 'North' | 'Central' | 'South'>('all');

  const branchIds = useMemo(
    () => new Set(state.branches.filter((b) => region === 'all' || b.region === region).map((b) => b.id)),
    [state.branches, region],
  );
  const inRegion = useCallback((id: string) => branchIds.has(id), [branchIds]);
  const assets = useMemo(() => state.assets.filter((a) => branchIds.has(a.branchId)), [state.assets, branchIds]);

  const totals = useMemo(() => {
    const c: Record<Readiness, number> = { ready: 0, advisory: 0, review: 0, oos: 0 };
    let onRent = 0;
    let availableReady = 0;
    for (const a of assets) {
      c[a.readiness]++;
      if (a.rentalStatus === 'on_rent') onRent++;
      if (a.rentalStatus === 'available' && (a.readiness === 'ready' || a.readiness === 'advisory')) availableReady++;
    }
    return { c, onRent, availableReady, total: assets.length };
  }, [assets]);

  const openEx = state.exceptions.filter((e) => e.status !== 'resolved' && branchIds.has(e.branchId));

  const rows = state.branches
    .filter((b) => branchIds.has(b.id))
    .map((b) => {
      const list = assets.filter((a) => a.branchId === b.id);
      const c: Record<Readiness, number> = { ready: 0, advisory: 0, review: 0, oos: 0 };
      list.forEach((a) => c[a.readiness]++);
      const onRent = list.filter((a) => a.rentalStatus === 'on_rent').length;
      const avail = list.filter((a) => a.rentalStatus === 'available' && (a.readiness === 'ready' || a.readiness === 'advisory')).length;
      const ex = openEx.filter((e) => e.branchId === b.id).length;
      return { b, total: list.length, c, onRent, avail, ex };
    });

  const returns = assets
    .filter((a) => a.rentalStatus === 'on_rent' && a.expectedReturn && daysFromNow(a.expectedReturn) <= 7)
    .sort((x, y) => x.expectedReturn!.localeCompare(y.expectedReturn!))
    .slice(0, 8);

  const attention = assets
    .filter((a) => a.readiness === 'review' || (a.readiness === 'advisory' && a.rentalStatus !== 'on_rent'))
    .sort((x, y) => (x.readiness === y.readiness ? x.inspectionDue.localeCompare(y.inspectionDue) : x.readiness === 'review' ? -1 : 1))
    .slice(0, 8);

  const pct = (n: number) => (totals.total ? Math.round((n / totals.total) * 100) : 0);

  return (
    <>
      <PageHeader
        title="Operations overview"
        meta={
          <>
            {new Date().toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' })}
          </>
        }
        actions={
          <>
            {switcher}
            <select className="select" value={region} onChange={(e) => setRegion(e.target.value as typeof region)} aria-label="Region">
              {(['all', 'North', 'Central', 'South'] as const).map((r) => (
                <option key={r} value={r}>
                  {r === 'all' ? 'All regions' : `${r} region`}
                </option>
              ))}
            </select>
            <button className="btn primary" onClick={() => setAdding(true)}>
              <Plus size={14} /> Add asset
            </button>
          </>
        }
      />

      <div className="stats">
        <Stat label="Fleet" value={totals.total} sub={`${rows.length} branches`} />
        <Stat label="Available & ready" value={totals.availableReady} sub="Can be committed now" tone="green" />
        <Stat label="On rent" value={totals.onRent} sub={`${pct(totals.onRent)}% time utilization`} />
        <Stat label="Maintenance review" value={totals.c.review} sub="Awaiting tech decision" tone="orange" />
        <Stat label="Out of service" value={totals.c.oos} sub={`${pct(totals.c.oos)}% of fleet`} tone="red" />
        <Stat label="Open exceptions" value={openEx.length} sub={`${openEx.filter((e) => !e.ownerId).length} unassigned`} tone={openEx.length ? 'amber' : undefined} link="/exceptions" />
      </div>

      <FlaggedCard inBranch={region === 'all' ? undefined : inRegion} limit={4} hideEmpty />
      <SlaCard inBranch={region === 'all' ? undefined : inRegion} limit={5} hideEmpty />

      <Card
        title="Readiness by branch"
        flush
        actions={
          <div className="legend">
            {readinessOrder.map((r) => (
              <span key={r}>
                <i className={`sw sw-${readinessMeta[r].tone}`} />
                {readinessMeta[r].short}
              </span>
            ))}
          </div>
        }
      >
        <table className="table">
          <thead>
            <tr>
              <th>Branch</th>
              <th className="num">Assets</th>
              <th style={{ width: '32%' }}>Readiness mix</th>
              <th className="num">Ready</th>
              <th className="num">Advisory</th>
              <th className="num">Review</th>
              <th className="num">OOS</th>
              <th className="num">On rent</th>
              <th className="num">Avail. now</th>
              <th className="num">Exceptions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ b, total, c, onRent, avail, ex }) => (
              <tr key={b.id} className="clickable" onClick={() => nav(`/assets?branch=${b.id}`)}>
                <td>
                  <span className="strong">{b.name}</span> <span className="muted mono">{b.code}</span>
                </td>
                <td className="num">{total}</td>
                <td>
                  <div className="stack">
                    {readinessOrder.map((r) =>
                      c[r] ? <span key={r} className={`seg-${readinessMeta[r].tone}`} style={{ flexGrow: c[r] }} title={`${readinessMeta[r].label}: ${c[r]}`} /> : null,
                    )}
                  </div>
                </td>
                <td className="num">{c.ready}</td>
                <td className="num">{c.advisory || <span className="muted">0</span>}</td>
                <td className="num">{c.review ? <span className="t-orange">{c.review}</span> : <span className="muted">0</span>}</td>
                <td className="num">{c.oos ? <span className="t-red">{c.oos}</span> : <span className="muted">0</span>}</td>
                <td className="num">{onRent}</td>
                <td className="num strong">{avail}</td>
                <td className="num">{ex ? <span className="t-amber strong">{ex}</span> : <span className="muted">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <div className="grid-2">
        <Card title="Returns due · next 7 days" flush actions={<Link to="/assets?status=on_rent" className="link-sm">All on rent</Link>}>
          {returns.length === 0 ? (
            <div className="empty">No returns due.</div>
          ) : (
            <table className="table compact">
              <tbody>
                {returns.map((a) => {
                  const d = daysFromNow(a.expectedReturn!);
                  return (
                    <tr key={a.id} className="clickable" onClick={() => nav(`/assets/${a.id}`)}>
                      <td className="mono strong">{a.assetNo}</td>
                      <td className="ellipsis">{a.type}</td>
                      <td className="ellipsis muted" style={{ maxWidth: 170 }}>
                        {customer.get(a.customerId!)?.name}
                      </td>
                      <td className="muted">{branch.get(a.branchId)?.code}</td>
                      <td className={d < 0 ? 't-red nowrap num' : 'nowrap num'} title={relativeDays(a.expectedReturn)}>
                        {d < 0 ? `Overdue ${-d}d` : fmtShortDate(a.expectedReturn)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="Open exceptions" flush actions={<Link to="/exceptions" className="link-sm">View all</Link>}>
          {openEx.length === 0 ? (
            <div className="empty">No open exceptions.</div>
          ) : (
            <table className="table compact">
              <tbody>
                {openEx
                  .sort((x, y) => ({ high: 0, medium: 1, low: 2 })[x.priority] - ({ high: 0, medium: 1, low: 2 })[y.priority])
                  .slice(0, 8)
                  .map((e) => (
                    <tr key={e.id} className="clickable" onClick={() => nav(`/exceptions/${e.id}`)}>
                      <td>
                        <PriorityTag value={e.priority} />
                      </td>
                      <td className="ellipsis" style={{ maxWidth: 220 }}>
                        {exceptionTypeMeta[e.type].label} · <span className="mono">{assetById.get(e.assetId)?.assetNo}</span>
                      </td>
                      <td className="muted nowrap">{e.ownerId ? user.get(e.ownerId)?.name : 'Unassigned'}</td>
                      <td>
                        <ExStatusPill value={e.status} />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <Card title="Needs attention before commitment" flush actions={<Link to="/assets?readiness=review" className="link-sm">All in review</Link>}>
        {attention.length === 0 ? (
          <div className="empty">Nothing waiting.</div>
        ) : (
          <table className="table compact">
            <thead>
              <tr>
                <th>Asset</th>
                <th>Type</th>
                <th>Branch</th>
                <th>Readiness</th>
                <th>Reason</th>
                <th>Next reservation</th>
              </tr>
            </thead>
            <tbody>
              {attention.map((a) => (
                <tr key={a.id} className="clickable" onClick={() => nav(`/assets/${a.id}`)}>
                  <td className="mono strong">{a.assetNo}</td>
                  <td className="ellipsis">{a.type}</td>
                  <td>{branch.get(a.branchId)?.name}</td>
                  <td>
                    <ReadinessPill value={a.readiness} short />
                  </td>
                  <td className="ellipsis muted">{a.readinessNote}</td>
                  <td className="nowrap">{a.reservations[0] ? fmtShortDate(a.reservations[0].start) : <span className="muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {adding && <AddAssetModal onClose={() => setAdding(false)} onCreated={(id) => nav(`/assets?asset=${id}`)} />}
    </>
  );
}

function Stat({ label, value, sub, tone, link }: { label: string; value: number; sub: string; tone?: string; link?: string }) {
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
