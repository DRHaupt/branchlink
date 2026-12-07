import { useCallback, useMemo, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAlerts, useLookups, useStore } from '../../data/store';
import { Card, PageHeader, Pill } from '../../components/ui';
import { dayKey } from '../../data/seedDispatch';
import { fmtHours, truckLoad } from '../../lib/confidence';
import { fmtDateTime, fmtShortDate } from '../../lib/format';
import type { DeliveryStatus, FlagTarget } from '../../data/types';
import type { Tone } from '../../lib/meta';
import { BranchPicker, Stat, todayLabel } from './common';
import { FlaggedCard } from '../../components/Flag';

const DAY = 86_400_000;
const DISPATCH_TYPES: FlagTarget[] = ['delivery', 'rental', 'transfer'];
const statusTone: Record<DeliveryStatus, Tone> = { scheduled: 'slate', en_route: 'amber', completed: 'green', failed: 'red' };
const statusLabel: Record<DeliveryStatus, string> = { scheduled: 'Scheduled', en_route: 'En route', completed: 'Completed', failed: 'Failed' };

/** Dispatchers: today's run, what still needs a truck, what's on the road, capacity this week. */
export function DispatchDashboard({ branchId, onBranch, switcher }: { branchId: string; onBranch: (id: string) => void; switcher: ReactNode }) {
  const { state } = useStore();
  const { asset, customer, branch, truck } = useLookups();
  const { open: alerts } = useAlerts();
  const nav = useNavigate();
  const inBranch = useCallback((id: string) => id === branchId, [branchId]);
  const today = dayKey(Date.now());

  const d = useMemo(() => {
    const now = Date.now();
    const jobs = state.deliveries.filter((x) => x.branchId === branchId && x.date === today).sort((x, y) => x.startHour - y.startHour);
    const booked = new Set(state.deliveries.filter((x) => x.status !== 'failed').map((x) => `${x.rentalId}|${x.kind}`));
    const unbooked = state.rentals
      .filter((r) => r.branchId === branchId)
      .flatMap((r) => {
        const start = new Date(r.start).getTime();
        const end = new Date(r.end).getTime();
        const out: { id: string; kind: 'Delivery' | 'Pickup'; when: string; rentalId: string; customerId: string; assetId: string }[] = [];
        if (r.status === 'reserved' && start < now + 7 * DAY && start > now - DAY && !booked.has(`${r.id}|delivery`))
          out.push({ id: `${r.id}-d`, kind: 'Delivery', when: r.start, rentalId: r.id, customerId: r.customerId, assetId: r.assetId });
        if (r.status === 'active' && end < now + 7 * DAY && !booked.has(`${r.id}|pickup`))
          out.push({ id: `${r.id}-p`, kind: 'Pickup', when: new Date(Math.max(end, now)).toISOString(), rentalId: r.id, customerId: r.customerId, assetId: r.assetId });
        return out;
      })
      .sort((x, y) => x.when.localeCompare(y.when));
    const onRoad = state.transfers
      .filter((t) => t.status === 'in_transit' && (t.toBranchId === branchId || t.fromBranchId === branchId))
      .sort((x, y) => (x.eta ?? '').localeCompare(y.eta ?? ''));
    const week = Array.from({ length: 7 }, (_, i) => {
      const day = dayKey(now + i * DAY);
      const cap = truckLoad(state, branchId, day);
      return { day, booked: cap.booked, slots: cap.slots };
    });
    return { jobs, unbooked, onRoad, week, todayCap: week[0] };
  }, [state, branchId, today]);

  const risk = alerts.filter((a) => a.branchId === branchId && (a.kind === 'delivery_risk' || a.kind === 'transfer_delayed'));
  const late = d.onRoad.filter((t) => t.eta && new Date(t.eta).getTime() < Date.now()).length;
  const weekBooked = d.week.reduce((s, w) => s + w.booked, 0);
  const weekSlots = d.week.reduce((s, w) => s + w.slots, 0);

  return (
    <>
      <PageHeader
        title="Dispatch dashboard"
        meta={`${branch.get(branchId)?.name ?? ''}, ${todayLabel()}`}
        actions={
          <>
            {switcher}
            <BranchPicker value={branchId} onChange={onBranch} />
            <Link to={`/dispatch?branch=${branchId}`} className="btn primary">
              Open dispatch board
            </Link>
          </>
        }
      />

      <div className="stats">
        <Stat label="Jobs today" value={d.jobs.filter((j) => j.status !== 'failed').length} sub={`of ${d.todayCap.slots} truck slots`} link={`/dispatch?branch=${branchId}&date=${today}`} />
        <Stat label="Needs a truck" value={d.unbooked.length} sub="Next 7 days, not booked" tone={d.unbooked.length ? 'amber' : undefined} link={`/dispatch?branch=${branchId}`} />
        <Stat label="At risk" value={risk.length} sub="Deliveries and transfers" tone={risk.length ? 'red' : undefined} link={`/alerts?branch=${branchId}`} />
        <Stat label="On the road" value={d.onRoad.length} sub={late ? `${late} past ETA` : 'Transfers in transit'} tone={late ? 'red' : undefined} />
        <Stat label="Failed today" value={d.jobs.filter((j) => j.status === 'failed').length} sub="Need rebooking" />
        <Stat label="Week capacity" value={`${weekSlots ? Math.round((weekBooked / weekSlots) * 100) : 0}%`} sub={`${weekBooked} of ${weekSlots} slots`} />
      </div>

      <div className="grid-2">
        <Card title="Today's run" flush actions={<Link to={`/dispatch?branch=${branchId}&date=${today}`} className="link-sm">Board</Link>}>
          {d.jobs.length === 0 ? (
            <div className="empty">No jobs booked today.</div>
          ) : (
            <table className="table compact">
              <tbody>
                {d.jobs.map((j) => (
                  <tr key={j.id} className="clickable" onClick={() => nav(`/dispatch?branch=${branchId}&date=${j.date}&job=${j.id}`)}>
                    <td className="nowrap mono">{fmtHours(j.startHour, j.endHour)}</td>
                    <td className="mono">{truck.get(j.truckId)?.unit}</td>
                    <td>
                      <div className="cell-2">
                        <span>
                          {j.kind === 'pickup' ? 'Pickup' : 'Delivery'}, {customer.get(j.customerId)?.name}
                        </span>
                        <span className="muted">
                          <span className="mono">{asset.get(j.assetId)?.assetNo}</span> {j.jobsite}
                        </span>
                      </div>
                    </td>
                    <td>
                      <Pill tone={statusTone[j.status]}>{statusLabel[j.status]}</Pill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="Needs a truck, next 7 days" flush actions={<Link to={`/dispatch?branch=${branchId}`} className="link-sm">Schedule</Link>}>
          {d.unbooked.length === 0 ? (
            <div className="empty">Everything is booked.</div>
          ) : (
            <table className="table compact">
              <tbody>
                {d.unbooked.slice(0, 8).map((u) => (
                  <tr key={u.id} className="clickable" onClick={() => nav(`/dispatch?branch=${branchId}&date=${dayKey(new Date(u.when).getTime())}`)}>
                    <td className="nowrap">{fmtShortDate(u.when)}</td>
                    <td>
                      <Pill tone="slate" dot={false}>
                        {u.kind}
                      </Pill>
                    </td>
                    <td className="ellipsis">{customer.get(u.customerId)?.name}</td>
                    <td className="mono">{asset.get(u.assetId)?.assetNo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <FlaggedCard types={DISPATCH_TYPES} inBranch={inBranch} title="Flagged jobs, rentals and transfers" limit={4} hideEmpty />

      <div className="grid-2">
        <Card title="Transfers on the road" flush actions={<Link to="/transfers?view=in_transit" className="link-sm">All transfers</Link>}>
          {d.onRoad.length === 0 ? (
            <div className="empty">No transfers in transit for this branch.</div>
          ) : (
            <table className="table compact">
              <tbody>
                {d.onRoad.map((t) => {
                  const isLate = t.eta && new Date(t.eta).getTime() < Date.now();
                  return (
                    <tr key={t.id} className="clickable" onClick={() => nav(`/transfers?view=all&transfer=${t.id}`)}>
                      <td className="mono">{t.ref}</td>
                      <td className="mono">{asset.get(t.assetId)?.assetNo}</td>
                      <td>
                        {branch.get(t.fromBranchId)?.code} to {branch.get(t.toBranchId)?.code}
                      </td>
                      <td className={isLate ? 'num t-red nowrap' : 'num nowrap'}>{isLate ? 'Past ETA' : `ETA ${fmtDateTime(t.eta)}`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="Truck capacity, next 7 days" flush>
          <table className="table compact">
            <thead>
              <tr>
                <th>Day</th>
                <th>Load</th>
                <th className="num">Booked</th>
              </tr>
            </thead>
            <tbody>
              {d.week.map((w) => {
                const dt = new Date(w.day + 'T12:00');
                const pct = w.slots ? w.booked / w.slots : 0;
                return (
                  <tr key={w.day} className="clickable" onClick={() => nav(`/dispatch?branch=${branchId}&date=${w.day}`)}>
                    <td className="nowrap">{w.day === today ? 'Today' : dt.toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric' })}</td>
                    <td style={{ width: '50%' }}>
                      <span className="day-bar">
                        <i style={{ width: `${Math.min(100, pct * 100)}%` }} className={pct >= 1 ? 'full' : pct >= 0.7 ? 'busy' : ''} />
                      </span>
                    </td>
                    <td className="num mono">
                      {w.booked}/{w.slots}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      </div>
    </>
  );
}
