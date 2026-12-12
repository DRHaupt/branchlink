import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, LogIn, LogOut, Plus } from 'lucide-react';
import { useAlerts, useLookups, useStore } from '../../data/store';
import { Card, PageHeader, Pill, ReadinessPill } from '../../components/ui';
import { CheckInModal, CheckOutModal } from '../../components/RentalModals';
import { AddAssetModal } from '../../components/AddAssetModal';
import { FlaggedCard } from '../../components/Flag';
import { SlaCard } from '../Sla';
import { daysFromNow, fmtShortDate } from '../../lib/format';
import { isOverdue } from '../../lib/rentals';
import type { Asset } from '../../data/types';
import { BranchPicker, Stat, todayLabel } from './common';

const DAY = 86_400_000;

/** Counter staff: what leaves today, what comes back, what can be committed, what's moving. */
export function BranchDashboard({ branchId, onBranch, switcher }: { branchId: string; onBranch: (id: string) => void; switcher: ReactNode }) {
  const { state } = useStore();
  const { asset, customer, branch, category } = useLookups();
  const { open: alerts } = useAlerts();
  const nav = useNavigate();
  const [modal, setModal] = useState<null | { kind: 'out' | 'in'; asset: Asset } | { kind: 'add' }>(null);
  const b = branch.get(branchId);

  const data = useMemo(() => {
    const now = Date.now();
    const atBranch = state.assets.filter((a) => a.branchId === branchId);
    const goingOut = state.rentals
      .filter((r) => r.branchId === branchId && r.status === 'reserved' && new Date(r.start).getTime() < now + 3 * DAY)
      .sort((x, y) => x.start.localeCompare(y.start));
    const comingBack = state.rentals
      .filter((r) => r.branchId === branchId && r.status === 'active' && new Date(r.end).getTime() < now + 3 * DAY)
      .sort((x, y) => x.end.localeCompare(y.end));
    const ready = atBranch.filter((a) => a.rentalStatus === 'available' && (a.readiness === 'ready' || a.readiness === 'advisory'));
    const byType = new Map<string, { type: string; categoryId: string; n: number }>();
    for (const a of ready) {
      const e = byType.get(a.type) ?? { type: a.type, categoryId: a.categoryId, n: 0 };
      e.n++;
      byType.set(a.type, e);
    }
    const transfers = state.transfers
      .filter((t) => (t.toBranchId === branchId || t.fromBranchId === branchId) && (t.status === 'requested' || t.status === 'approved' || t.status === 'in_transit'))
      .sort((x, y) => x.neededBy.localeCompare(y.neededBy));
    return {
      atBranch,
      goingOut,
      comingBack,
      overdue: comingBack.filter((r) => isOverdue(r)).length,
      ready,
      byType: [...byType.values()].sort((x, y) => y.n - x.n),
      transfers,
      review: atBranch.filter((a) => a.readiness === 'review').length,
      exceptions: state.exceptions.filter((e) => e.branchId === branchId && e.status !== 'resolved').length,
    };
  }, [state, branchId]);

  const inBranch = useCallback((id: string) => id === branchId, [branchId]);
  const branchAlerts = alerts.filter((a) => a.branchId === branchId).slice(0, 5);

  return (
    <>
      <PageHeader
        title="Branch dashboard"
        meta={`${b?.name ?? ''}, ${todayLabel()}`}
        actions={
          <>
            {switcher}
            <BranchPicker value={branchId} onChange={onBranch} />
            <button className="btn primary" onClick={() => setModal({ kind: 'add' })}>
              <Plus size={14} /> Add asset
            </button>
          </>
        }
      />

      <div className="stats">
        <Stat label="Ready to commit" value={data.ready.length} sub="On the yard now" tone="green" link={`/assets?branch=${branchId}&view=available`} />
        <Stat label="Going out" value={data.goingOut.length} sub="Next 3 days" />
        <Stat label="Coming back" value={data.comingBack.length} sub={data.overdue ? `${data.overdue} overdue` : 'Next 3 days'} tone={data.overdue ? 'red' : undefined} />
        <Stat label="Transfers" value={data.transfers.length} sub="In or out, not finished" link={`/transfers?branch=${branchId}&view=all`} />
        <Stat label="Needs review" value={data.review} sub="Waiting on maintenance" tone={data.review ? 'orange' : undefined} link={`/assets?branch=${branchId}&readiness=review`} />
        <Stat label="Open exceptions" value={data.exceptions} sub="At this branch" tone={data.exceptions ? 'amber' : undefined} link={`/exceptions?branch=${branchId}`} />
      </div>

      <div className="grid-2">
        <Card title="Going out, next 3 days" flush>
          {data.goingOut.length === 0 ? (
            <div className="empty">Nothing booked to leave in the next 3 days.</div>
          ) : (
            <table className="table compact">
              <tbody>
                {data.goingOut.map((r) => {
                  const a = asset.get(r.assetId)!;
                  const canGo = (a.rentalStatus === 'available' || a.rentalStatus === 'reserved') && (a.readiness === 'ready' || a.readiness === 'advisory');
                  return (
                    <tr key={r.id}>
                      <td className={daysFromNow(r.start) < 0 ? 'nowrap t-red' : 'nowrap'} title={daysFromNow(r.start) < 0 ? 'Start date has passed and the unit has not gone out' : undefined}>
                        {daysFromNow(r.start) < 0 ? `Late ${-daysFromNow(r.start)}d` : fmtShortDate(r.start)}
                      </td>
                      <td>
                        <div className="cell-2">
                          <span>{customer.get(r.customerId)?.name}</span>
                          <span className="muted">
                            <span className="mono">{a.assetNo}</span> {a.type}
                          </span>
                        </div>
                      </td>
                      <td>
                        <ReadinessPill value={a.readiness} short />
                      </td>
                      <td className="num">
                        <button className="btn" disabled={!canGo} title={canGo ? 'Check out to the customer' : 'Unit is not rental ready or not on the yard'} onClick={() => setModal({ kind: 'out', asset: a })}>
                          <LogOut size={14} /> Check out
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="Coming back, next 3 days" flush>
          {data.comingBack.length === 0 ? (
            <div className="empty">No returns due in the next 3 days.</div>
          ) : (
            <table className="table compact">
              <tbody>
                {data.comingBack.map((r) => {
                  const a = asset.get(r.assetId)!;
                  const late = isOverdue(r);
                  return (
                    <tr key={r.id}>
                      <td className={late ? 'nowrap t-red' : 'nowrap'}>{late ? `Overdue ${-daysFromNow(r.end)}d` : fmtShortDate(r.end)}</td>
                      <td>
                        <div className="cell-2">
                          <span>{customer.get(r.customerId)?.name}</span>
                          <span className="muted">
                            <span className="mono">{a.assetNo}</span> {a.type}
                          </span>
                        </div>
                      </td>
                      <td className="num">
                        <button className="btn" onClick={() => setModal({ kind: 'in', asset: a })}>
                          <LogIn size={14} /> Check in
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <div className="grid-2">
        <Card title="Ready to commit, by type" flush actions={<Link to="/availability" className="link-sm">Check other branches</Link>}>
          {data.byType.length === 0 ? (
            <div className="empty">No units ready on the yard.</div>
          ) : (
            <table className="table compact">
              <tbody>
                {data.byType.map((t) => (
                  <tr key={t.type} className="clickable" onClick={() => nav(`/assets?branch=${branchId}&view=available&q=${encodeURIComponent(t.type)}`)}>
                    <td>{t.type}</td>
                    <td className="muted">{category.get(t.categoryId)?.name}</td>
                    <td className="num mono">{t.n}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <div className="col">
          <Card title="Transfers in and out" flush actions={<Link to={`/transfers?branch=${branchId}&view=all`} className="link-sm">All transfers</Link>}>
            {data.transfers.length === 0 ? (
              <div className="empty">No transfers in progress.</div>
            ) : (
              <table className="table compact">
                <tbody>
                  {data.transfers.slice(0, 6).map((t) => {
                    const a = asset.get(t.assetId);
                    const inbound = t.toBranchId === branchId;
                    return (
                      <tr key={t.id} className="clickable" onClick={() => nav(`/transfers?view=all&transfer=${t.id}`)}>
                        <td className="mono">{t.ref}</td>
                        <td>
                          <span className="route">
                            {inbound ? 'In from' : 'Out to'} {branch.get(inbound ? t.fromBranchId : t.toBranchId)?.name}
                            <ArrowRight size={12} />
                          </span>
                        </td>
                        <td className="mono">{a?.assetNo}</td>
                        <td>
                          <Pill tone={t.status === 'requested' ? 'amber' : 'slate'}>{t.status === 'requested' ? 'Awaiting approval' : t.status === 'approved' ? 'Approved' : 'In transit'}</Pill>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Card>
          <SlaCard inBranch={inBranch} limit={4} />
          <FlaggedCard inBranch={inBranch} title="Flagged at this branch" limit={4} />
          <Card title="Alerts for this branch" flush actions={<Link to={`/alerts?branch=${branchId}`} className="link-sm">All alerts</Link>}>
            {branchAlerts.length === 0 ? (
              <div className="empty">No open alerts.</div>
            ) : (
              <ul className="alert-list">
                {branchAlerts.map((al) => (
                  <li key={al.key} className={`alert alert-${al.severity} alert-compact`}>
                    <span className="alert-mark" />
                    <div className="alert-body">
                      <div className="alert-title">
                        <Link to={al.link}>{al.title}</Link>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {modal?.kind === 'out' && <CheckOutModal asset={modal.asset} onClose={() => setModal(null)} />}
      {modal?.kind === 'in' && <CheckInModal asset={modal.asset} onClose={() => setModal(null)} />}
      {modal?.kind === 'add' && <AddAssetModal onClose={() => setModal(null)} onCreated={(id) => nav(`/assets?asset=${id}`)} />}
    </>
  );
}
