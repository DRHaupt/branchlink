import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarClock, Check, Pencil, Trash2, Truck as TruckIcon, X } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import { validateAction } from '../data/validate';
import { useLookups, useStore } from '../data/store';
import { Field, Modal, Pill, ReadinessPill } from '../components/ui';
import { ConfidencePill, DeliverySummary, FactorList } from '../components/Confidence';
import { dayKey, windows } from '../data/seedDispatch';
import { checkDelivery, fmtHours, suggestSlot, truckLoad } from '../lib/confidence';
import type { Delivery, DeliveryKind, DeliveryStatus, Rental, Truck, TruckKind } from '../data/types';
import type { Tone } from '../lib/meta';
import { fmtShortDate } from '../lib/format';
import { FlagButton, FlagMark, FlagPanel } from '../components/Flag';

const DAY = 86_400_000;
const HOURS = Array.from({ length: 12 }, (_, i) => 6 + i); // 06:00–17:00

const statusMeta: Record<DeliveryStatus, { label: string; tone: Tone }> = {
  scheduled: { label: 'Scheduled', tone: 'slate' },
  en_route: { label: 'En route', tone: 'amber' },
  completed: { label: 'Completed', tone: 'green' },
  failed: { label: 'Failed', tone: 'red' },
};

interface QueueItem {
  rental: Rental;
  kind: DeliveryKind;
  day: string;
}

export function Dispatch() {
  const { state } = useStore();
  const { me, asset, customer, truck } = useLookups();
  const [params, setParams] = useSearchParams();
  const branchId = params.get('branch') ?? me.branchId;
  const today = dayKey(Date.now());
  const date = params.get('date') ?? today;
  const jobId = params.get('job');
  const [trucksOpen, setTrucksOpen] = useState(false);
  const auth = useAuth();
  const isAdmin = auth.mode === 'server' ? !!auth.me?.isAdmin : true;
  const [scheduling, setScheduling] = useState<{ rental: Rental; kind: DeliveryKind; existing?: Delivery } | null>(null);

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

  const ctx = useMemo(
    () => ({ branches: state.branches, trucks: state.trucks, deliveries: state.deliveries, transfers: state.transfers, exceptions: state.exceptions }),
    [state.branches, state.trucks, state.deliveries, state.transfers, state.exceptions],
  );

  const days = useMemo(() => {
    const start = new Date();
    start.setHours(12, 0, 0, 0);
    return Array.from({ length: 8 }, (_, i) => dayKey(start.getTime() + i * DAY));
  }, []);

  const trucks = state.trucks.filter((t) => t.branchId === branchId);
  const jobs = state.deliveries.filter((d) => d.branchId === branchId && d.date === date);
  const cap = truckLoad(ctx, branchId, date);
  const job = jobId ? state.deliveries.find((d) => d.id === jobId) : undefined;

  // Contracts at this branch that need a truck in the next 7 days.
  const queue = useMemo<QueueItem[]>(() => {
    const booked = new Set(state.deliveries.filter((d) => d.status !== 'failed').map((d) => `${d.rentalId}|${d.kind}`));
    const horizon = Date.now() + 7 * DAY;
    const items: QueueItem[] = [];
    for (const r of state.rentals) {
      if (r.branchId !== branchId) continue;
      const start = new Date(r.start).getTime();
      const end = new Date(r.end).getTime();
      if (r.status === 'reserved' && start < horizon && start > Date.now() - DAY && !booked.has(`${r.id}|delivery`)) items.push({ rental: r, kind: 'delivery', day: dayKey(start) });
      if (r.status === 'active' && end < horizon && !booked.has(`${r.id}|pickup`)) items.push({ rental: r, kind: 'pickup', day: dayKey(Math.max(end, Date.now())) });
    }
    return items.sort((x, y) => x.day.localeCompare(y.day));
  }, [state.rentals, state.deliveries, branchId]);

  const checks = useMemo(() => {
    const m = new Map<string, ReturnType<typeof checkDelivery>>();
    for (const q of queue) {
      if (q.kind !== 'delivery') continue;
      const a = asset.get(q.rental.assetId);
      if (a) m.set(q.rental.id, checkDelivery(a, branchId, q.day, dayKey(new Date(q.rental.end).getTime()), ctx, { ownRentalId: q.rental.id }));
    }
    return m;
  }, [queue, asset, branchId, ctx]);

  useEffect(() => {
    if (!job) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.modal-backdrop, .palette-backdrop') && set({ job: null });
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job]);

  const dayCount = (d: string) => state.deliveries.filter((x) => x.branchId === branchId && x.date === d && x.status !== 'failed').length;

  return (
    <>
      <div className="page-header">
        <h1>Dispatch</h1>
        <div className="page-actions">
          {isAdmin && (
            <button className="btn" onClick={() => setTrucksOpen(true)}>
              <TruckIcon size={14} /> Trucks
            </button>
          )}
          <select className="select" value={branchId} onChange={(e) => set({ branch: e.target.value, job: null })} aria-label="Branch">
            {state.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="daystrip" role="tablist" aria-label="Day">
        {days.map((d) => {
          const dt = new Date(d + 'T12:00');
          const n = dayCount(d);
          const slots = trucks.reduce((s, t) => s + t.slots, 0);
          return (
            <button key={d} role="tab" aria-selected={d === date} className={d === date ? 'day on' : 'day'} onClick={() => set({ date: d, job: null })} disabled={dt.getDay() === 0}>
              <span className="day-name">{d === today ? 'Today' : dt.toLocaleDateString('en-CA', { weekday: 'short' })}</span>
              <span className="day-date">{dt.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}</span>
              <span className="day-load">
                <span className="day-bar">
                  <i style={{ width: `${Math.min(100, (n / Math.max(slots, 1)) * 100)}%` }} className={n >= slots ? 'full' : n / slots >= 0.7 ? 'busy' : ''} />
                </span>
                <span className="mono">
                  {n}/{slots}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="card board">
        <div className="board-head">
          <div className="board-lane-label">
            <span className="strong-name">{new Date(date + 'T12:00').toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' })}</span>
            <span className="muted small">
              {cap.booked} of {cap.slots} slots booked
            </span>
          </div>
          <div className="board-hours">
            {HOURS.map((h) => (
              <span key={h}>{String(h).padStart(2, '0')}</span>
            ))}
          </div>
        </div>
        {trucks.map((t) => {
          const lane = jobs.filter((j) => j.truckId === t.id);
          return (
            <div key={t.id} className="board-lane">
              <div className="board-lane-label">
                <span>
                  <span className="mono strong-mono">{t.unit}</span> {t.kind}
                </span>
                <span className="muted small">
                  {t.driver}, {lane.filter((j) => j.status !== 'failed').length}/{t.slots}
                </span>
              </div>
              <div className="board-track">
                {HOURS.map((h) => (
                  <i key={h} className="board-gridline" />
                ))}
                {lane.map((j) => {
                  const a = asset.get(j.assetId);
                  const left = ((j.startHour - 6) / HOURS.length) * 100;
                  const width = ((j.endHour - j.startHour) / HOURS.length) * 100;
                  return (
                    <button
                      key={j.id}
                      className={`job job-${j.kind} job-${j.status} ${j.id === jobId ? 'is-selected' : ''}`}
                      style={{ left: `${left}%`, width: `calc(${width}% - 4px)` }}
                      onClick={() => set({ job: j.id })}
                      title={`${j.ref} ${j.kind} ${fmtHours(j.startHour, j.endHour)}`}
                    >
                      <span className="job-top">
                        <span className="mono">
                          {a?.assetNo}
                          <FlagMark type="delivery" id={j.id} />
                          <FlagMark type="rental" id={j.rentalId} />
                        </span>
                        {j.status === 'completed' && <Check size={12} />}
                      </span>
                      <span className="job-sub">
                        {j.kind === 'pickup' ? 'Pickup' : 'Delivery'}, {customer.get(j.customerId)?.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
        {trucks.length === 0 && <div className="empty">No trucks at this branch.</div>}
      </div>

      <div className="legend board-legend">
        <span>
          <i className="lg-delivery" /> Delivery
        </span>
        <span>
          <i className="lg-pickup" /> Pickup
        </span>
        <span>
          <i className="lg-failed" /> Failed
        </span>
      </div>

      <div className="card">
        <header className="card-head">
          <h2>Needs a truck, next 7 days</h2>
          <span className="muted small">{queue.length} jobs. Suggestions only; you confirm each booking.</span>
        </header>
        <div className="card-body flush">
          {queue.length === 0 ? (
            <div className="empty">Every delivery and pickup at this branch is booked.</div>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Needed</th>
                  <th>Job</th>
                  <th>Customer and site</th>
                  <th>Asset</th>
                  <th>Suggested window</th>
                  <th>Confidence</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {queue.map((q) => {
                  const a = asset.get(q.rental.assetId)!;
                  const check = checks.get(q.rental.id);
                  const sug = q.kind === 'pickup' ? suggestSlot(ctx, branchId, q.day) : undefined;
                  const w = check?.window ?? (sug ? { date: q.day, ...sug } : undefined);
                  return (
                    <tr key={`${q.rental.id}-${q.kind}`}>
                      <td className="nowrap">{fmtShortDate(q.day + 'T12:00')}</td>
                      <td>
                        <Pill tone="slate" dot={false}>
                          {q.kind === 'delivery' ? 'Delivery' : 'Pickup'}
                        </Pill>
                      </td>
                      <td>
                        <div className="cell-2">
                          <span>
                            {customer.get(q.rental.customerId)?.name}
                            <FlagMark type="rental" id={q.rental.id} />
                            <FlagMark type="customer" id={q.rental.customerId} />
                          </span>
                          <span className="muted">{q.rental.jobsite}</span>
                        </div>
                      </td>
                      <td>
                        <div className="cell-2">
                          <span className="mono">{a.assetNo}</span>
                          <span className="muted">{a.type}</span>
                        </div>
                      </td>
                      <td className="nowrap">
                        {w ? (
                          <>
                            {w.date !== q.day && <span className="t-amber">{fmtShortDate(w.date + 'T12:00')} </span>}
                            {fmtHours(w.startHour, w.endHour)} <span className="muted">{w.truckId ? truck.get(w.truckId)?.unit : ''}</span>
                          </>
                        ) : (
                          <span className="muted">None</span>
                        )}
                      </td>
                      <td>{check ? <ConfidencePill value={check.confidence} /> : <span className="muted small">Not needed for pickup</span>}</td>
                      <td className="num">
                        <button className="btn" onClick={() => setScheduling({ rental: q.rental, kind: q.kind })} disabled={check?.confidence === 'none'}>
                          <CalendarClock size={14} /> Schedule
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {job && <JobDrawer job={job} onClose={() => set({ job: null })} onReschedule={(r) => setScheduling({ rental: r, kind: job.kind, existing: job })} />}
      {trucksOpen && <TrucksModal branchId={branchId} onClose={() => setTrucksOpen(false)} />}
      {scheduling && (
        <ScheduleModal
          rental={scheduling.rental}
          kind={scheduling.kind}
          existing={scheduling.existing}
          onClose={() => setScheduling(null)}
          onSaved={(d) => set({ date: d.date, job: d.id })}
        />
      )}
    </>
  );
}

function JobDrawer({ job: j, onClose, onReschedule }: { job: Delivery; onClose: () => void; onReschedule: (r: Rental) => void }) {
  const { state, dispatch } = useStore();
  const { asset, customer, truck, rental, user } = useLookups();
  const [failing, setFailing] = useState(false);
  const a = asset.get(j.assetId)!;
  const r = rental.get(j.rentalId);
  const t = truck.get(j.truckId);
  const check = useMemo(
    () =>
      j.kind === 'delivery' && j.status === 'scheduled'
        ? checkDelivery(a, j.branchId, j.date, r ? dayKey(new Date(r.end).getTime()) : j.date, state, { ownRentalId: j.rentalId, ignoreDeliveryId: j.id })
        : undefined,
    [a, j, r, state],
  );
  const c = customer.get(j.customerId);

  return (
    <>
      <div className="drawer-scrim" onClick={onClose} />
      <aside className="drawer floating" aria-label={`Job ${j.ref}`}>
        <header className="drawer-head">
          <div className="drawer-title">
            <span className="mono strong">{j.ref}</span>
            <span className="drawer-sub">{j.kind === 'delivery' ? 'Delivery' : 'Pickup'}</span>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </header>
        <div className="drawer-body">
          <div className="drawer-status">
            <Pill tone={statusMeta[j.status].tone}>{statusMeta[j.status].label}</Pill>
            <ReadinessPill value={a.readiness} short />
          </div>
          {j.note && <p className="drawer-note">{j.note}</p>}
          <FlagPanel type="delivery" id={j.id} label={j.ref} compact />
          {r && <FlagPanel type="rental" id={r.id} label={r.rentalNo} compact activeOnly title={`Important contract · ${r.rentalNo}`} />}
          <div className="drawer-actions">
            {j.status === 'scheduled' && (
              <button className="btn primary" onClick={() => dispatch({ type: 'updateDelivery', id: j.id, patch: { status: 'en_route' } })}>
                <TruckIcon size={14} /> Mark en route
              </button>
            )}
            {j.status === 'en_route' && (
              <button className="btn primary" onClick={() => dispatch({ type: 'updateDelivery', id: j.id, patch: { status: 'completed' } })}>
                <Check size={14} /> Mark completed
              </button>
            )}
            {(j.status === 'scheduled' || j.status === 'en_route') && (
              <button className="btn" onClick={() => setFailing(true)}>
                Mark failed
              </button>
            )}
            {r && j.status !== 'completed' && (
              <button className="btn" onClick={() => onReschedule(r)}>
                <CalendarClock size={14} /> Reschedule
              </button>
            )}
            {j.status === 'scheduled' && (
              <button
                className="btn ghost"
                onClick={() => {
                  if (confirm(`Cancel ${j.ref}? The contract goes back to the "Needs a truck" queue.`)) {
                    dispatch({ type: 'removeDelivery', id: j.id });
                    onClose();
                  }
                }}
              >
                Cancel job
              </button>
            )}
            <FlagButton type="delivery" id={j.id} label={j.ref} />
          </div>

          {check && (
            <section className="drawer-section">
              <h3>Delivery check</h3>
              <DeliverySummary check={check} />
              <FactorList factors={check.factors} />
            </section>
          )}

          <section className="drawer-section">
            <h3>Job</h3>
            <dl className="props">
              <dt>When</dt>
              <dd>
                {fmtShortDate(j.date + 'T12:00')}, {fmtHours(j.startHour, j.endHour)}
              </dd>
              <dt>Truck</dt>
              <dd>
                <span className="mono">{t?.unit}</span> {t?.kind}, {t?.driver}
              </dd>
              <dt>Customer</dt>
              <dd>{c ? <Link to={`/customers/${c.id}`}>{c.name}</Link> : '–'}</dd>
              <dt>Site contact</dt>
              <dd>
                {c?.contact}, <span className="mono">{c?.phone}</span>
              </dd>
              <dt>Jobsite</dt>
              <dd>{j.jobsite}</dd>
              <dt>Asset</dt>
              <dd>
                <Link to={`/assets?asset=${a.id}`} className="mono">
                  {a.assetNo}
                </Link>{' '}
                {a.type}, {a.bay ? <span className="mono">{a.bay}</span> : a.location}
              </dd>
              <dt>Contract</dt>
              <dd>
                {r ? (
                  <Link to={`/rentals?view=all&contract=${r.id}`} className="mono">
                    {r.rentalNo}
                  </Link>
                ) : (
                  '–'
                )}
              </dd>
              <dt>Booked by</dt>
              <dd>{user.get(j.scheduledBy)?.name}</dd>
            </dl>
          </section>
        </div>
      </aside>
      {failing && (
        <FailModal
          onClose={() => setFailing(false)}
          onConfirm={(note) => dispatch({ type: 'updateDelivery', id: j.id, patch: { status: 'failed', note } })}
        />
      )}
    </>
  );
}

function FailModal({ onClose, onConfirm }: { onClose: () => void; onConfirm: (note: string) => void }) {
  const [note, setNote] = useState('');
  return (
    <Modal
      title="Mark job failed"
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={!note.trim()}
            onClick={() => {
              onConfirm(note.trim());
              onClose();
            }}
          >
            Mark failed
          </button>
        </>
      }
    >
      <Field label="What happened" hint="The job returns to the queue so it can be rebooked.">
        <textarea className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
      </Field>
    </Modal>
  );
}

function ScheduleModal({
  rental: r,
  kind,
  existing,
  onClose,
  onSaved,
}: {
  rental: Rental;
  kind: DeliveryKind;
  existing?: Delivery;
  onClose: () => void;
  onSaved: (d: Delivery) => void;
}) {
  const { state, dispatch, newId } = useStore();
  const { asset, customer, me } = useLookups();
  const a = asset.get(r.assetId)!;
  const initialDay = existing?.date ?? dayKey(Math.max(new Date(kind === 'delivery' ? r.start : r.end).getTime(), Date.now()));
  const check = useMemo(
    () => (kind === 'delivery' ? checkDelivery(a, r.branchId, initialDay, dayKey(new Date(r.end).getTime()), state, { ownRentalId: r.id, ignoreDeliveryId: existing?.id }) : undefined),
    [a, r, kind, initialDay, state, existing],
  );
  const sug = check?.window ?? (() => {
    const s = suggestSlot(state, r.branchId, initialDay, existing?.id);
    return s ? { date: initialDay, ...s } : undefined;
  })();

  const [date, setDate] = useState(existing?.date ?? sug?.date ?? initialDay);
  const [truckId, setTruckId] = useState(existing?.truckId ?? sug?.truckId ?? state.trucks.find((t) => t.branchId === r.branchId)?.id ?? '');
  const [win, setWin] = useState(() => {
    const s = existing?.startHour ?? sug?.startHour ?? 8;
    return Math.max(0, windows.findIndex(([ws]) => ws === s));
  });

  const trucks = state.trucks.filter((t) => t.branchId === r.branchId);
  const load = truckLoad(state, r.branchId, date, existing?.id).load;
  const [ws, we] = windows[win];
  const overlap = state.deliveries.find((d) => d.truckId === truckId && d.date === date && d.id !== existing?.id && d.status !== 'failed' && ws < d.endHour && we > d.startHour);
  const tk = trucks.find((t) => t.id === truckId);
  const full = tk ? (load.get(tk.id) ?? 0) >= tk.slots : false;

  const save = () => {
    const max = Math.max(51200, ...state.deliveries.map((d) => Number(d.ref.slice(3)) || 0));
    const d: Delivery = {
      id: existing?.id ?? newId('dl'),
      ref: existing?.ref ?? `DL-${max + 1}`,
      kind,
      rentalId: r.id,
      assetId: r.assetId,
      customerId: r.customerId,
      branchId: r.branchId,
      jobsite: r.jobsite,
      date,
      startHour: ws,
      endHour: we,
      truckId,
      status: 'scheduled',
      scheduledBy: me.id,
      scheduledAt: new Date().toISOString(),
    };
    dispatch({ type: 'scheduleDelivery', delivery: d });
    onClose();
    onSaved(d);
  };

  return (
    <Modal
      title={`${existing ? 'Reschedule' : 'Schedule'} ${kind} · ${r.rentalNo}`}
      onClose={onClose}
      width={560}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!truckId || !!overlap} onClick={save}>
            {existing ? 'Save new time' : `Book ${kind}`}
          </button>
        </>
      }
    >
      <p className="note">
        {customer.get(r.customerId)?.name}, {r.jobsite}. <span className="mono">{a.assetNo}</span> {a.type}.
      </p>
      {check && (
        <>
          <DeliverySummary check={check} />
          <FactorList factors={check.factors} />
        </>
      )}
      <div className="form-grid" style={{ marginTop: 14 }}>
        <Field label="Date">
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Window">
          <select className="select" value={win} onChange={(e) => setWin(Number(e.target.value))}>
            {windows.map(([s, e], i) => (
              <option key={i} value={i}>
                {fmtHours(s, e)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Truck">
        <select className="select" value={truckId} onChange={(e) => setTruckId(e.target.value)}>
          {trucks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.unit} {t.kind}, {t.driver} ({load.get(t.id) ?? 0} of {t.slots} booked)
            </option>
          ))}
        </select>
      </Field>
      {overlap && <p className="note warn">This truck already has {overlap.ref} in that window. Pick another window or truck.</p>}
      {!overlap && full && <p className="note warn">This truck is at its daily limit. You can still book it if the driver agrees.</p>}
    </Modal>
  );
}

const TRUCK_KINDS: TruckKind[] = ['Lowbed', 'Tilt deck', 'Flatdeck', 'Service truck'];

/** Administrators: the trucks a branch dispatches with, and how many jobs each can run a day. */
function TrucksModal({ branchId, onClose }: { branchId: string; onClose: () => void }) {
  const { state, dispatch, newId } = useStore();
  const trucks = state.trucks.filter((t) => t.branchId === branchId);
  const blank: Truck = { id: '', unit: '', kind: 'Lowbed', branchId, driver: '', slots: 3 };
  const [draft, setDraft] = useState<Truck>(blank);
  const [error, setError] = useState<string | null>(null);
  const editing = !!draft.id;
  const problem = validateAction(state, { type: 'saveTruck', truck: { ...draft, id: draft.id || 'tk-new' } });

  const save = () => {
    dispatch({ type: 'saveTruck', truck: { ...draft, unit: draft.unit.trim(), driver: draft.driver.trim(), id: draft.id || newId('tk') } });
    setDraft(blank);
  };
  const remove = (t: Truck) => {
    const p = validateAction(state, { type: 'removeTruck', id: t.id });
    if (p) return setError(p);
    if (confirm(`Remove ${t.unit} from ${state.branches.find((b) => b.id === branchId)?.name}?`)) dispatch({ type: 'removeTruck', id: t.id });
  };

  return (
    <Modal title={`Trucks · ${state.branches.find((b) => b.id === branchId)?.name}`} onClose={onClose} width={620} footer={<button className="btn" onClick={onClose}>Done</button>}>
      {error && <p className="note warn">{error}</p>}
      <table className="table compact">
        <thead>
          <tr>
            <th>Unit</th>
            <th>Type</th>
            <th>Driver</th>
            <th className="num">Jobs a day</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {trucks.map((t) => (
            <tr key={t.id} className={draft.id === t.id ? 'row-hl' : undefined}>
              <td className="mono">{t.unit}</td>
              <td>{t.kind}</td>
              <td>{t.driver}</td>
              <td className="num mono">{t.slots}</td>
              <td className="num nowrap">
                <button className="icon-btn" aria-label={`Edit ${t.unit}`} title="Edit" onClick={() => { setDraft(t); setError(null); }}>
                  <Pencil size={14} />
                </button>
                <button className="icon-btn" aria-label={`Remove ${t.unit}`} title="Remove" onClick={() => remove(t)}>
                  <Trash2 size={14} />
                </button>
              </td>
            </tr>
          ))}
          {trucks.length === 0 && (
            <tr>
              <td colSpan={5} className="empty">
                No trucks at this branch yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <div className="form-section">{editing ? `Edit ${draft.unit}` : 'Add a truck'}</div>
      <div className="form-grid four">
        <Field label="Unit">
          <input className="input mono-input" value={draft.unit} onChange={(e) => setDraft({ ...draft, unit: e.target.value })} placeholder="T-31" />
        </Field>
        <Field label="Type">
          <select className="select" value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as TruckKind })}>
            {TRUCK_KINDS.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </Field>
        <Field label="Driver">
          <input className="input" value={draft.driver} onChange={(e) => setDraft({ ...draft, driver: e.target.value })} placeholder="B. Halvorsen" />
        </Field>
        <Field label="Jobs a day">
          <input className="input mono-input" type="number" min={1} max={12} value={draft.slots} onChange={(e) => setDraft({ ...draft, slots: Number(e.target.value) })} />
        </Field>
      </div>
      <div className="row-actions">
        {(draft.unit || draft.driver) && problem ? <span className="modal-hint">{problem}</span> : null}
        {editing && (
          <button className="btn ghost" onClick={() => setDraft(blank)}>
            Cancel edit
          </button>
        )}
        <button className="btn primary" disabled={!!problem} onClick={save}>
          {editing ? 'Save truck' : 'Add truck'}
        </button>
      </div>
    </Modal>
  );
}
