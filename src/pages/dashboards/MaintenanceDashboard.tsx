import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useLookups, useStore } from '../../data/store';
import { Card, PageHeader, Pill } from '../../components/ui';
import { ReadinessModal } from '../../components/ReadinessModal';
import { InspectionModal } from '../../components/AssetModals';
import { FlaggedCard } from '../../components/Flag';
import { SlaCard } from '../Sla';
import { daysFromNow, fmtNumber, fmtShortDate, timeAgo } from '../../lib/format';
import type { Asset, FlagTarget } from '../../data/types';
import { BranchPicker, Stat, todayLabel } from './common';

const DAY = 86_400_000;
const MAINT_TYPES: FlagTarget[] = ['asset'];

/** Shop and technicians: what needs a decision, what's broken and booked, what's coming due. */
export function MaintenanceDashboard({ branchId, onBranch, switcher }: { branchId: string; onBranch: (id: string) => void; switcher: ReactNode }) {
  const { state } = useStore();
  const { branch, customer } = useLookups();
  const nav = useNavigate();
  const [editing, setEditing] = useState<Asset | null>(null);
  const [inspecting, setInspecting] = useState<Asset | null>(null);
  const inBranch = useCallback((id: string) => id === branchId, [branchId]);
  const all = branchId === 'all';

  const d = useMemo(() => {
    const now = Date.now();
    const scope = state.assets.filter((a) => all || a.branchId === branchId);
    const nextBooking = (a: Asset) => a.reservations.map((r) => r.start).sort()[0];
    const byBooking = (x: Asset, y: Asset) => (nextBooking(x) ?? '9999').localeCompare(nextBooking(y) ?? '9999');
    const review = scope.filter((a) => a.readiness === 'review').sort(byBooking);
    const oos = scope.filter((a) => a.readiness === 'oos').sort(byBooking);
    const inspections = scope
      .filter((a) => new Date(a.inspectionDue).getTime() < now + 30 * DAY)
      .sort((x, y) => x.inspectionDue.localeCompare(y.inspectionDue));
    const service = scope
      .filter((a) => a.nextServiceHours - a.hours <= 50)
      .sort((x, y) => x.nextServiceHours - x.hours - (y.nextServiceHours - y.hours));
    const returning = state.rentals
      .filter((r) => r.status === 'active' && (all || r.branchId === branchId) && new Date(r.end).getTime() < now + 2 * DAY)
      .sort((x, y) => x.end.localeCompare(y.end));
    const failed = state.rentals.filter(
      (r) => (all || r.branchId === branchId) && r.inspection?.result === 'fail' && new Date(r.inspection.date).getTime() > now - 7 * DAY,
    ).length;
    return { review, oos, inspections, service, returning, failed, nextBooking, oosBooked: oos.filter((a) => nextBooking(a)).length };
  }, [state, branchId, all]);

  const where = (a: Asset) => (all ? branch.get(a.branchId)?.name : a.bay ?? a.location);

  return (
    <>
      <PageHeader
        title="Maintenance dashboard"
        meta={`${all ? 'All branches' : branch.get(branchId)?.name}, ${todayLabel()}`}
        actions={
          <>
            {switcher}
            <BranchPicker value={branchId} onChange={onBranch} allowAll />
          </>
        }
      />

      <div className="stats">
        <Stat label="Needs review" value={d.review.length} sub="Tech to decide" tone="orange" />
        <Stat label="Out of service" value={d.oos.length} sub={d.oosBooked ? `${d.oosBooked} already booked` : 'None booked'} tone="red" />
        <Stat label="Inspections due" value={d.inspections.length} sub="Within 30 days" tone={d.inspections.some((a) => daysFromNow(a.inspectionDue) < 0) ? 'red' : 'amber'} />
        <Stat label="Service due" value={d.service.length} sub="Within 50 hours" />
        <Stat label="Coming back" value={d.returning.length} sub="To inspect, next 2 days" />
        <Stat label="Failed inspections" value={d.failed} sub="Last 7 days" tone={d.failed ? 'red' : undefined} />
      </div>

      <div className="grid-2">
        <Card title="Review queue, soonest booking first" flush>
          {d.review.length === 0 ? (
            <div className="empty">Nothing waiting for a decision.</div>
          ) : (
            <table className="table compact">
              <tbody>
                {d.review.map((a) => {
                  const nb = d.nextBooking(a);
                  return (
                    <tr key={a.id}>
                      <td>
                        <div className="cell-2">
                          <span>
                            <span className="mono">{a.assetNo}</span> {a.type}
                          </span>
                          <span className="muted">{a.readinessNote ?? 'No note'}</span>
                        </div>
                      </td>
                      <td className={nb && daysFromNow(nb) <= 3 ? 'nowrap t-red' : 'nowrap muted'}>{nb ? `Booked ${fmtShortDate(nb)}` : 'No booking'}</td>
                      <td className="num">
                        <button className="btn" onClick={() => setEditing(a)}>
                          <ShieldCheck size={14} /> Decide
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="Out of service" flush>
          {d.oos.length === 0 ? (
            <div className="empty">No units out of service.</div>
          ) : (
            <table className="table compact">
              <tbody>
                {d.oos.map((a) => {
                  const nb = d.nextBooking(a);
                  return (
                    <tr key={a.id} className="clickable" onClick={() => nav(`/assets?asset=${a.id}`)}>
                      <td>
                        <div className="cell-2">
                          <span>
                            <span className="mono">{a.assetNo}</span> {a.type}
                          </span>
                          <span className="muted">{a.readinessNote ?? 'No note'}</span>
                        </div>
                      </td>
                      <td className="muted nowrap">{where(a)}</td>
                      <td className="nowrap">{nb ? <Pill tone="red">Booked {fmtShortDate(nb)}</Pill> : <span className="muted">Since {timeAgo(a.dataUpdatedAt)}</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <div className="grid-2">
        <Card title="Inspections due, next 30 days" flush>
          {d.inspections.length === 0 ? (
            <div className="empty">No inspections due.</div>
          ) : (
            <table className="table compact">
              <tbody>
                {d.inspections.slice(0, 10).map((a) => {
                  const days = daysFromNow(a.inspectionDue);
                  return (
                    <tr key={a.id} className="clickable" onClick={() => nav(`/assets?asset=${a.id}`)}>
                      <td>
                        <span className="mono">{a.assetNo}</span> {a.type}
                      </td>
                      <td className="muted nowrap">{where(a)}</td>
                      <td className={days < 0 ? 'num t-red nowrap' : days <= 7 ? 'num t-amber nowrap' : 'num nowrap'}>{days < 0 ? `${-days}d overdue` : fmtShortDate(a.inspectionDue)}</td>
                      <td className="num">
                        <button
                          className="btn"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            setInspecting(a);
                          }}
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>

        <div className="col">
          <SlaCard kind="turnaround" inBranch={branchId === 'all' ? undefined : inBranch} limit={4} hideEmpty />
          <FlaggedCard types={MAINT_TYPES} inBranch={branchId === 'all' ? undefined : inBranch} title="Flagged equipment" limit={4} />
          <Card title="Service due by hours" flush>
            {d.service.length === 0 ? (
              <div className="empty">No services due within 50 hours.</div>
            ) : (
              <table className="table compact">
                <tbody>
                  {d.service.slice(0, 6).map((a) => (
                    <tr key={a.id} className="clickable" onClick={() => nav(`/assets?asset=${a.id}`)}>
                      <td>
                        <span className="mono">{a.assetNo}</span> {a.type}
                      </td>
                      <td className="num mono">{fmtNumber(a.hours)} h</td>
                      <td className="num t-amber nowrap">in {fmtNumber(Math.max(0, a.nextServiceHours - a.hours))} h</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
          <Card title="Coming back for inspection" flush>
            {d.returning.length === 0 ? (
              <div className="empty">No returns in the next 2 days.</div>
            ) : (
              <table className="table compact">
                <tbody>
                  {d.returning.map((r) => (
                    <tr key={r.id} className="clickable" onClick={() => nav(`/rentals?view=all&contract=${r.id}`)}>
                      <td className="nowrap">{fmtShortDate(r.end)}</td>
                      <td className="mono">{state.assets.find((a) => a.id === r.assetId)?.assetNo}</td>
                      <td className="muted">{customer.get(r.customerId)?.name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      </div>

      {editing && <ReadinessModal asset={editing} onClose={() => setEditing(null)} />}
      {inspecting && <InspectionModal asset={inspecting} onClose={() => setInspecting(null)} />}
    </>
  );
}
