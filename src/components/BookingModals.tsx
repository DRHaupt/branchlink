import { useMemo, useState } from 'react';
import { useLookups, useStore } from '../data/store';
import type { Asset, Customer, Rental } from '../data/types';
import { validateAction } from '../data/validate';
import { rateFor } from '../data/seedCrm';
import { creditMeta } from '../lib/meta';
import { checkDelivery } from '../lib/confidence';
import { daysBetween, fmtMoney, fmtShortDate } from '../lib/format';
import { isoDay, nextContractNo } from './RentalModals';
import { ConfidencePill } from './Confidence';
import { Field, Modal, Pill, ReadinessPill } from './ui';

const DAY = 86_400_000;
const startIso = (d: string) => new Date(d + 'T08:00').toISOString();
const endIso = (d: string) => new Date(d + 'T17:00').toISOString();

function Footer({ onCancel, onSave, label, problem, show, back }: { onCancel: () => void; onSave: () => void; label: string; problem: string | null; show: boolean; back?: () => void }) {
  return (
    <>
      {problem && show ? <span className="modal-hint">{problem}</span> : null}
      {back && (
        <button className="btn ghost" onClick={back}>
          Back
        </button>
      )}
      <button className="btn ghost" onClick={onCancel}>
        Cancel
      </button>
      <button className="btn primary" disabled={!!problem} onClick={onSave}>
        {label}
      </button>
    </>
  );
}

/** Book a specific unit for a future rental. */
export function ReserveModal({
  asset: a,
  customer: fixedCustomer,
  from,
  to,
  onClose,
  onBack,
}: {
  asset: Asset;
  customer?: Customer;
  from?: string;
  to?: string;
  onClose: () => void;
  onBack?: () => void;
}) {
  const { state, dispatch, newId } = useStore();
  const { customer } = useLookups();
  const [customerId, setCustomerId] = useState(fixedCustomer?.id ?? '');
  const [start, setStart] = useState(from ?? isoDay(Date.now() + DAY));
  const [end, setEnd] = useState(to ?? isoDay(Date.now() + 8 * DAY));
  const [jobsite, setJobsite] = useState('');
  const [po, setPo] = useState('');
  const [rate, setRate] = useState(String(rateFor(a, state.categories)));
  const [touched, setTouched] = useState(false);
  const customers = useMemo(() => [...state.customers].sort((x, y) => x.name.localeCompare(y.name)), [state.customers]);
  const chosen = customerId ? customer.get(customerId) : undefined;

  const rental: Rental = {
    id: 'rt-new',
    rentalNo: nextContractNo(state.rentals),
    customerId,
    assetId: a.id,
    branchId: a.branchId,
    jobsite: jobsite.trim(),
    poNumber: po.trim() || undefined,
    createdAt: new Date().toISOString(),
    start: startIso(start),
    end: endIso(end),
    status: 'reserved',
    dailyRate: Number(rate),
  };
  const problem = validateAction(state, { type: 'reserve', rental });
  const days = daysBetween(rental.start, rental.end);

  return (
    <Modal
      title={`Reserve · ${a.assetNo}`}
      onClose={onClose}
      width={560}
      footer={
        <Footer
          onCancel={onClose}
          back={onBack}
          onSave={() => {
            dispatch({ type: 'reserve', rental: { ...rental, id: newId('rt') } });
            onClose();
          }}
          label="Reserve"
          problem={problem}
          show={touched || !!fixedCustomer}
        />
      }
    >
      <p className="note">
        {a.type}, {a.year} {a.make} {a.model}, at {state.branches.find((b) => b.id === a.branchId)?.name}. <ReadinessPill value={a.readiness} short />
      </p>
      <div onChange={() => setTouched(true)}>
        <Field label="Customer">
          <select className="select" value={customerId} onChange={(e) => setCustomerId(e.target.value)} disabled={!!fixedCustomer}>
            <option value="">Choose a customer</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.accountNo}){c.creditStatus === 'hold' ? ' – credit hold' : ''}
              </option>
            ))}
          </select>
        </Field>
        {chosen?.creditStatus && chosen.creditStatus !== 'good' && (
          <p className={chosen.creditStatus === 'hold' ? 'note warn' : 'note'}>
            <Pill tone={creditMeta[chosen.creditStatus].tone}>{creditMeta[chosen.creditStatus].label}</Pill> {creditMeta[chosen.creditStatus].desc}
          </p>
        )}
        <div className="form-grid">
          <Field label="Start">
            <input className="input" type="date" value={start} min={isoDay(Date.now())} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="Return">
            <input className="input" type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
        <Field label="Jobsite">
          <input className="input" value={jobsite} onChange={(e) => setJobsite(e.target.value)} placeholder="e.g. Westgate Mall Renovation" />
        </Field>
        <div className="form-grid">
          <Field label="Daily rate (CAD)">
            <input className="input mono-input" type="number" min={0} step={5} value={rate} onChange={(e) => setRate(e.target.value)} />
          </Field>
          <Field label="Customer PO (optional)">
            <input className="input mono-input" value={po} onChange={(e) => setPo(e.target.value)} placeholder="PO-48211" />
          </Field>
        </div>
      </div>
      <p className="muted small" style={{ margin: 0 }}>
        Contract <span className="mono">{rental.rentalNo}</span>, {days} {days === 1 ? 'day' : 'days'} at <span className="mono">{fmtMoney(Number(rate) || 0)}</span> ={' '}
        <span className="mono">{fmtMoney(days * (Number(rate) || 0))}</span>. Dispatch sees it in their queue to book a delivery.
      </p>
    </Modal>
  );
}

/** From a customer: pick a type and dates, see which units are free across all branches, then reserve one. */
export function BookEquipmentModal({ customer: c, onClose }: { customer: Customer; onClose: () => void }) {
  const { state } = useStore();
  const { branch } = useLookups();
  const types = useMemo(() => state.categories.flatMap((cat) => cat.types), [state.categories]);
  const [type, setType] = useState(types[0]);
  const [from, setFrom] = useState(isoDay(Date.now() + DAY));
  const [to, setTo] = useState(isoDay(Date.now() + 8 * DAY));
  const [branchId, setBranchId] = useState(c.homeBranchId ?? state.branches[0].id);
  const [picked, setPicked] = useState<Asset | null>(null);

  const units = useMemo(() => {
    const ctx = { branches: state.branches, trucks: state.trucks, deliveries: state.deliveries, transfers: state.transfers, exceptions: state.exceptions };
    const s = startIso(from);
    const e = endIso(to);
    return state.assets
      .filter((a) => a.type === type && a.readiness !== 'oos')
      .map((a) => {
        const busy = state.rentals.find((r) => r.assetId === a.id && (r.status === 'reserved' || r.status === 'active') && s < r.end && e > r.start);
        return { a, busy, check: checkDelivery(a, branchId, from, to, ctx) };
      })
      .sort((x, y) => Number(!!x.busy) - Number(!!y.busy) || Number(x.a.branchId !== branchId) - Number(y.a.branchId !== branchId) || x.a.assetNo.localeCompare(y.a.assetNo));
  }, [state, type, from, to, branchId]);

  if (picked) return <ReserveModal asset={picked} customer={c} from={from} to={to} onClose={onClose} onBack={() => setPicked(null)} />;

  return (
    <Modal title={`Book equipment · ${c.name}`} onClose={onClose} width={720} footer={<button className="btn ghost" onClick={onClose}>Cancel</button>}>
      <div className="form-grid four">
        <Field label="Equipment">
          <select className="select" value={type} onChange={(e) => setType(e.target.value)}>
            {state.categories.map((cat) => (
              <optgroup key={cat.id} label={cat.name}>
                {cat.types.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </Field>
        <Field label="Deliver from">
          <select className="select" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
            {state.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Start">
          <input className="input" type="date" value={from} min={isoDay(Date.now())} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="Return">
          <input className="input" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </Field>
      </div>
      <div className="pick-list">
        {units.length === 0 && <div className="empty">No units of this type in the fleet.</div>}
        {units.map(({ a, busy, check }) => (
          <button key={a.id} className="pick-row" disabled={!!busy} onClick={() => setPicked(a)}>
            <span className="cell-2">
              <span>
                <span className="mono strong">{a.assetNo}</span> {a.year} {a.make} {a.model}
              </span>
              <span className="muted">
                {branch.get(a.branchId)?.name}
                {a.branchId !== branchId && !busy ? ', needs a transfer' : ''}
              </span>
            </span>
            <ReadinessPill value={a.readiness} short />
            {busy ? (
              <span className="muted small">
                {busy.status === 'active' ? 'On rent' : 'Booked'} until {fmtShortDate(busy.end)}
              </span>
            ) : (
              <ConfidencePill value={check.confidence} />
            )}
          </button>
        ))}
      </div>
      <p className="muted small" style={{ margin: '10px 0 0' }}>
        Free units are listed first, then units already at {branch.get(branchId)?.name}. Confidence is for delivery from that branch on the start date.
      </p>
    </Modal>
  );
}

/** Extend a rental, or move a booking's dates. */
export function ChangeDatesModal({ rental: r, onClose }: { rental: Rental; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const { asset } = useLookups();
  const reserved = r.status === 'reserved';
  const [start, setStart] = useState(isoDay(new Date(r.start).getTime()));
  const [end, setEnd] = useState(isoDay(new Date(r.end).getTime()));
  const [note, setNote] = useState('');
  const action = { type: 'changeRentalDates' as const, rentalId: r.id, start: reserved ? startIso(start) : undefined, end: endIso(end), note: note.trim() || undefined };
  const changed = action.end.slice(0, 10) !== r.end.slice(0, 10) || (reserved && action.start!.slice(0, 10) !== r.start.slice(0, 10));
  const problem = changed ? validateAction(state, action) : 'Pick a different date.';
  const days = daysBetween(reserved ? action.start! : r.start, action.end);

  return (
    <Modal
      title={reserved ? `Change booking dates · ${r.rentalNo}` : `Extend or shorten · ${r.rentalNo}`}
      onClose={onClose}
      footer={
        <Footer
          onCancel={onClose}
          onSave={() => {
            dispatch(action);
            onClose();
          }}
          label="Save dates"
          problem={problem}
          show={changed}
        />
      }
    >
      <p className="note">
        <span className="mono">{asset.get(r.assetId)?.assetNo}</span> {asset.get(r.assetId)?.type}. Currently {fmtShortDate(r.start)} to {fmtShortDate(r.end)}.
      </p>
      <div className="form-grid">
        <Field label="Start">
          <input className="input" type="date" value={start} disabled={!reserved} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="Return">
          <input className="input" type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
        </Field>
      </div>
      <Field label="Note (optional)">
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Customer called to extend, PO updated" />
      </Field>
      <p className="muted small" style={{ margin: 0 }}>
        New length {days} {days === 1 ? 'day' : 'days'}, {fmtMoney(days * r.dailyRate)} at {fmtMoney(r.dailyRate)} a day.
      </p>
    </Modal>
  );
}

/** Cancel an upcoming booking. Any truck booked for its delivery is released. */
export function CancelBookingModal({ rental: r, onClose }: { rental: Rental; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const [reason, setReason] = useState('');
  const action = { type: 'cancelReservation' as const, rentalId: r.id, reason: reason.trim() };
  const problem = validateAction(state, action);
  const delivery = state.deliveries.some((d) => d.rentalId === r.id && d.status === 'scheduled');
  return (
    <Modal
      title={`Cancel booking · ${r.rentalNo}`}
      onClose={onClose}
      footer={
        <Footer
          onCancel={onClose}
          onSave={() => {
            dispatch(action);
            onClose();
          }}
          label="Cancel booking"
          problem={problem}
          show={false}
        />
      }
    >
      <Field label="Reason" hint="Kept on the asset's activity log.">
        <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Project delayed to spring" autoFocus />
      </Field>
      {delivery && <p className="note warn">The delivery booked for this contract will be removed from the dispatch board.</p>}
    </Modal>
  );
}
