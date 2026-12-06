import { useMemo, useState } from 'react';
import { useLookups, useStore } from '../data/store';
import type { Asset, Rental } from '../data/types';
import { validateAction } from '../data/validate';
import { rateFor } from '../data/seedCrm';
import { creditMeta } from '../lib/meta';
import { daysBetween, fmtMoney, fmtShortDate } from '../lib/format';
import { Field, Modal, Pill } from './ui';

const DAY = 86_400_000;
export const isoDay = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function nextContractNo(rentals: Rental[]) {
  let max = 238400;
  for (const r of rentals) {
    const n = Number(r.rentalNo.slice(2));
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `R-${max + 1}`;
}

/** Hand a unit to a customer: creates the contract (or fulfils a reservation) and puts the unit on rent. */
export function CheckOutModal({ asset: a, reservation, onClose }: { asset: Asset; reservation?: Rental; onClose: () => void }) {
  const { state, dispatch, newId } = useStore();
  const { customer, rentalsByAsset } = useLookups();

  // The booking being fulfilled: the one given, or one starting within 3 days.
  const upcoming =
    reservation ??
    (rentalsByAsset.get(a.id) ?? [])
      .filter((r) => r.status === 'reserved' && new Date(r.start).getTime() < Date.now() + 3 * DAY)
      .sort((x, y) => x.start.localeCompare(y.start))[0];

  const [fulfil, setFulfil] = useState(!!upcoming);
  const [customerId, setCustomerId] = useState(upcoming?.customerId ?? '');
  const [jobsite, setJobsite] = useState(upcoming?.jobsite ?? '');
  const [po, setPo] = useState(upcoming?.poNumber ?? '');
  const [end, setEnd] = useState(() => isoDay(upcoming ? new Date(upcoming.end).getTime() : Date.now() + 7 * DAY));
  const [rate, setRate] = useState(String(upcoming?.dailyRate ?? rateFor(a, state.categories)));

  const useReservation = (on: boolean) => {
    setFulfil(on);
    if (on && upcoming) {
      setCustomerId(upcoming.customerId);
      setJobsite(upcoming.jobsite);
      setPo(upcoming.poNumber ?? '');
      setEnd(isoDay(new Date(upcoming.end).getTime()));
      setRate(String(upcoming.dailyRate));
    }
  };

  const customers = useMemo(() => [...state.customers].sort((x, y) => x.name.localeCompare(y.name)), [state.customers]);
  const chosen = customerId ? customer.get(customerId) : undefined;
  const now = new Date();
  const endIso = new Date(end + 'T17:00').toISOString();

  const rental: Rental = {
    id: 'rt-new', // replaced with a real id on save
    rentalNo: nextContractNo(state.rentals),
    customerId,
    assetId: a.id,
    branchId: a.branchId,
    jobsite: jobsite.trim(),
    poNumber: po.trim() || undefined,
    createdAt: now.toISOString(),
    start: now.toISOString(),
    end: endIso,
    status: 'active',
    dailyRate: Number(rate),
  };
  const action = { type: 'checkOut' as const, assetId: a.id, rental, replacesReservationId: fulfil && upcoming ? upcoming.id : undefined };
  const problem = validateAction(state, action);
  const days = daysBetween(rental.start, rental.end);

  const save = () => {
    dispatch({ ...action, rental: { ...rental, id: newId('rt') } });
    onClose();
  };

  return (
    <Modal
      title={`Check out · ${a.assetNo}`}
      onClose={onClose}
      width={560}
      footer={
        <>
          {problem && customerId ? <span className="modal-hint">{problem}</span> : null}
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!!problem} onClick={save}>
            Check out
          </button>
        </>
      }
    >
      <p className="note">
        {a.type}, {a.year} {a.make} {a.model}. Leaves today from {a.bay ? <span className="mono">{a.bay}</span> : a.location}.
      </p>
      {upcoming && (
        <label className="switch-row" style={{ marginBottom: 14 }}>
          <input type="checkbox" checked={fulfil} onChange={(e) => useReservation(e.target.checked)} />
          <span>
            <span className="strong-name">
              Fulfil reservation <span className="mono">{upcoming.rentalNo}</span>
            </span>
            <span className="muted block">
              {customer.get(upcoming.customerId)?.name}, {fmtShortDate(upcoming.start)} to {fmtShortDate(upcoming.end)}
            </span>
          </span>
        </label>
      )}
      <Field label="Customer">
        <select className="select" value={customerId} onChange={(e) => setCustomerId(e.target.value)} disabled={fulfil && !!upcoming}>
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
      <Field label="Jobsite">
        <input className="input" value={jobsite} onChange={(e) => setJobsite(e.target.value)} placeholder="e.g. Seton Phase 4, SE Calgary" />
      </Field>
      <div className="form-grid">
        <Field label="Expected return">
          <input className="input" type="date" value={end} min={isoDay(Date.now() + DAY)} onChange={(e) => setEnd(e.target.value)} />
        </Field>
        <Field label="Daily rate (CAD)">
          <input className="input mono-input" type="number" min={0} step={5} value={rate} onChange={(e) => setRate(e.target.value)} />
        </Field>
      </div>
      <Field label="Customer PO (optional)">
        <input className="input mono-input" value={po} onChange={(e) => setPo(e.target.value)} placeholder="PO-48211" />
      </Field>
      <p className="muted small" style={{ margin: 0 }}>
        Contract <span className="mono">{fulfil && upcoming ? upcoming.rentalNo : rental.rentalNo}</span>, {days} {days === 1 ? 'day' : 'days'} at{' '}
        <span className="mono">{fmtMoney(Number(rate) || 0)}</span> = <span className="mono">{fmtMoney(days * (Number(rate) || 0))}</span>
      </p>
    </Modal>
  );
}

/** Take a unit back: closes the contract, records the post-rental inspection, sets readiness from the result. */
export function CheckInModal({ asset: a, onClose }: { asset: Asset; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const { customer, rentalsByAsset } = useLookups();
  const rental = (rentalsByAsset.get(a.id) ?? []).find((r) => r.status === 'active');
  const [hours, setHours] = useState(String(a.hours));
  const [result, setResult] = useState<'pass' | 'pass_notes' | 'fail'>('pass');
  const [notes, setNotes] = useState('');
  const [bay, setBay] = useState('');

  if (!rental) {
    return (
      <Modal title={`Check in · ${a.assetNo}`} onClose={onClose} footer={<button className="btn" onClick={onClose}>Close</button>}>
        <p>No open contract found for this unit.</p>
      </Modal>
    );
  }

  const action = { type: 'checkIn' as const, assetId: a.id, rentalId: rental.id, hours: Number(hours), result, notes, bay };
  const problem = validateAction(state, action);
  const late = Math.max(0, Math.ceil((Date.now() - new Date(rental.end).getTime()) / DAY));
  const outcome =
    result === 'pass' ? 'Unit goes back to Rental Ready on the yard.' : result === 'pass_notes' ? 'Unit goes to Maintenance Review Required until a technician signs off.' : 'Unit goes Out of Service and into the shop.';

  return (
    <Modal
      title={`Check in · ${a.assetNo}`}
      onClose={onClose}
      width={540}
      footer={
        <>
          {problem && (result !== 'pass' || hours !== String(a.hours)) ? <span className="modal-hint">{problem}</span> : null}
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={!!problem}
            onClick={() => {
              dispatch(action);
              onClose();
            }}
          >
            Check in
          </button>
        </>
      }
    >
      <p className="note">
        <span className="mono">{rental.rentalNo}</span> for {customer.get(rental.customerId)?.name}, out since {fmtShortDate(rental.start)}, due {fmtShortDate(rental.end)}
        {late > 0 && <span className="t-red"> ({late} {late === 1 ? 'day' : 'days'} late)</span>}.
      </p>
      <div className="form-grid">
        <Field label="Hour meter (h)" hint={`Was ${a.hours.toLocaleString('en-CA')} h when it went out.`}>
          <input className="input mono-input" type="number" min={a.hours} value={hours} onChange={(e) => setHours(e.target.value)} />
        </Field>
        <Field label="Yard bay (optional)">
          <input className="input mono-input" value={bay} onChange={(e) => setBay(e.target.value)} placeholder="Y1-B07" />
        </Field>
      </div>
      <div className="field">
        <span className="field-label">Post-rental inspection</span>
        <div className="radio-list" style={{ marginBottom: 0 }}>
          {(
            [
              ['pass', 'Pass', 'No damage or concerns.'],
              ['pass_notes', 'Pass with notes', 'Minor issue a technician should look at.'],
              ['fail', 'Fail', 'Damage or a fault. Not safe to rent.'],
            ] as const
          ).map(([v, label, desc]) => (
            <label key={v} className={result === v ? 'radio-card on' : 'radio-card'}>
              <input type="radio" name="inspection" checked={result === v} onChange={() => setResult(v)} />
              <span>
                <span className="radio-title">{label}</span>
                <span className="radio-desc">{desc}</span>
              </span>
            </label>
          ))}
        </div>
      </div>
      {result !== 'pass' && (
        <Field label="What was found (required)">
          <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Hydraulic seep at boom cylinder; photos sent to customer" />
        </Field>
      )}
      <p className="muted small" style={{ margin: 0 }}>
        {outcome}
      </p>
    </Modal>
  );
}
