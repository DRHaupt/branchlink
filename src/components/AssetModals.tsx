import { useState } from 'react';
import { useStore } from '../data/store';
import type { Asset, Inspection } from '../data/types';
import { validateAction } from '../data/validate';
import { Field, Modal } from './ui';

const today = () => new Date().toISOString().slice(0, 10);

function Footer({ onCancel, onSave, label, problem, show }: { onCancel: () => void; onSave: () => void; label: string; problem: string | null; show: boolean }) {
  return (
    <>
      {problem && show ? <span className="modal-hint">{problem}</span> : null}
      <button className="btn ghost" onClick={onCancel}>
        Cancel
      </button>
      <button className="btn primary" disabled={!!problem} onClick={onSave}>
        {label}
      </button>
    </>
  );
}

/** Correct an asset's record: identity, model, home branch, yard bay, hour meter. */
export function EditAssetModal({ asset: a, onClose }: { asset: Asset; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const [assetNo, setAssetNo] = useState(a.assetNo);
  const [serial, setSerial] = useState(a.serial);
  const [make, setMake] = useState(a.make);
  const [model, setModel] = useState(a.model);
  const [year, setYear] = useState(String(a.year));
  const [categoryId, setCategoryId] = useState(a.categoryId);
  const [type, setType] = useState(a.type);
  const [homeBranchId, setHomeBranchId] = useState(a.homeBranchId);
  const [bay, setBay] = useState(a.bay ?? '');
  const [hours, setHours] = useState(String(a.hours));
  const [nextService, setNextService] = useState(String(a.nextServiceHours));
  const [touched, setTouched] = useState(false);
  const category = state.categories.find((c) => c.id === categoryId)!;

  // Send only what changed, so the activity log says exactly what was edited.
  const patch: Record<string, unknown> = {};
  const put = (k: string, v: unknown, was: unknown) => {
    if (v !== was) patch[k] = v;
  };
  put('assetNo', assetNo.trim().toUpperCase(), a.assetNo);
  put('serial', serial.trim().toUpperCase(), a.serial);
  put('make', make.trim(), a.make);
  put('model', model.trim(), a.model);
  put('year', Number(year), a.year);
  put('categoryId', categoryId, a.categoryId);
  put('type', type, a.type);
  put('homeBranchId', homeBranchId, a.homeBranchId);
  put('bay', bay.trim().toUpperCase() || undefined, a.bay);
  put('hours', Number(hours), a.hours);
  put('nextServiceHours', Number(nextService), a.nextServiceHours);
  const action = { type: 'updateAsset' as const, id: a.id, patch: patch as Partial<Asset> };
  const problem = Object.keys(patch).length === 0 ? 'Nothing has changed.' : validateAction(state, action);

  return (
    <Modal
      title={`Edit asset · ${a.assetNo}`}
      onClose={onClose}
      width={600}
      footer={
        <Footer
          onCancel={onClose}
          onSave={() => {
            dispatch(action);
            onClose();
          }}
          label="Save changes"
          problem={problem}
          show={touched}
        />
      }
    >
      <div className="form-grid" onChange={() => setTouched(true)}>
        <Field label="Asset number">
          <input className="input mono-input" value={assetNo} onChange={(e) => setAssetNo(e.target.value)} />
        </Field>
        <Field label="Serial number">
          <input className="input mono-input" value={serial} onChange={(e) => setSerial(e.target.value)} />
        </Field>
        <Field label="Category">
          <select
            className="select"
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setType(state.categories.find((c) => c.id === e.target.value)!.types[0]);
            }}
          >
            {state.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Equipment type">
          <select className="select" value={type} onChange={(e) => setType(e.target.value)}>
            {category.types.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Field>
        <Field label="Make">
          <input className="input" value={make} onChange={(e) => setMake(e.target.value)} />
        </Field>
        <Field label="Model">
          <input className="input" value={model} onChange={(e) => setModel(e.target.value)} />
        </Field>
        <Field label="Model year">
          <input className="input mono-input" type="number" value={year} onChange={(e) => setYear(e.target.value)} />
        </Field>
        <Field label="Home branch">
          <select className="select" value={homeBranchId} onChange={(e) => setHomeBranchId(e.target.value)}>
            {state.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Yard bay" hint={a.rentalStatus === 'on_rent' ? 'Set when the unit is back on the yard.' : undefined}>
          <input className="input mono-input" value={bay} onChange={(e) => setBay(e.target.value)} placeholder="Y2-C14" disabled={a.rentalStatus === 'on_rent'} />
        </Field>
        <Field label="Hour meter (h)">
          <input className="input mono-input" type="number" min={0} value={hours} onChange={(e) => setHours(e.target.value)} />
        </Field>
        <Field label="Next service due at (h)">
          <input className="input mono-input" type="number" min={0} value={nextService} onChange={(e) => setNextService(e.target.value)} />
        </Field>
      </div>
      <p className="muted small" style={{ margin: 0 }}>
        Readiness, rental status and location change through their own actions, so they stay in step with inspections, check-outs and transfers.
      </p>
    </Modal>
  );
}

/** Record an inspection. A passed annual inspection resets the due date to a year out. */
export function InspectionModal({ asset: a, onClose }: { asset: Asset; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const [kind, setKind] = useState<Inspection['kind']>('Annual');
  const [result, setResult] = useState<Inspection['result']>('pass');
  const [date, setDate] = useState(today());
  const [notes, setNotes] = useState('');
  const action = { type: 'recordInspection' as const, assetId: a.id, kind, result, notes, date: new Date(date + 'T12:00').toISOString() };
  const problem = validateAction(state, action);
  const effect =
    result === 'fail'
      ? 'The unit goes Out of Service and loses transfer eligibility.'
      : result === 'pass_notes'
        ? 'The unit goes to Maintenance Review Required until someone signs it off.'
        : kind === 'Annual' || kind === 'CVIP'
          ? 'The next annual inspection is set to a year from this date.'
          : 'Recorded in the inspection history.';

  return (
    <Modal
      title={`Record inspection · ${a.assetNo}`}
      onClose={onClose}
      width={520}
      footer={
        <Footer
          onCancel={onClose}
          onSave={() => {
            dispatch(action);
            onClose();
          }}
          label="Record inspection"
          problem={problem}
          show={result !== 'pass'}
        />
      }
    >
      <div className="form-grid">
        <Field label="Type">
          <select className="select" value={kind} onChange={(e) => setKind(e.target.value as Inspection['kind'])}>
            <option value="Annual">Annual</option>
            <option value="CVIP">CVIP</option>
            <option value="Pre-rental">Pre-rental</option>
            <option value="Post-rental">Post-rental</option>
          </select>
        </Field>
        <Field label="Date">
          <input className="input" type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      <div className="field">
        <span className="field-label">Result</span>
        <div className="seg">
          {(
            [
              ['pass', 'Pass'],
              ['pass_notes', 'Pass with notes'],
              ['fail', 'Fail'],
            ] as const
          ).map(([v, l]) => (
            <button key={v} type="button" className={result === v ? 'on' : ''} onClick={() => setResult(v)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <Field label={result === 'pass' ? 'Notes (optional)' : 'What was found (required)'}>
        <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <p className="muted small" style={{ margin: 0 }}>
        {effect}
      </p>
    </Modal>
  );
}

/** Record a service. The next service becomes due 250 hours after this one. */
export function ServiceModal({ asset: a, onClose }: { asset: Asset; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const [workOrder, setWorkOrder] = useState('');
  const [description, setDescription] = useState('');
  const [hours, setHours] = useState(String(a.hours));
  const [date, setDate] = useState(today());
  const [touched, setTouched] = useState(false);
  const action = { type: 'recordService' as const, assetId: a.id, workOrder, description, hours: Number(hours), date: new Date(date + 'T12:00').toISOString() };
  const problem = validateAction(state, action);

  return (
    <Modal
      title={`Record service · ${a.assetNo}`}
      onClose={onClose}
      width={520}
      footer={
        <Footer
          onCancel={onClose}
          onSave={() => {
            dispatch(action);
            onClose();
          }}
          label="Record service"
          problem={problem}
          show={touched}
        />
      }
    >
      <div className="form-grid" onChange={() => setTouched(true)}>
        <Field label="Work order">
          <input className="input mono-input" value={workOrder} onChange={(e) => setWorkOrder(e.target.value)} placeholder="WO-88214" autoFocus />
        </Field>
        <Field label="Date">
          <input className="input" type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Hour meter (h)">
          <input className="input mono-input" type="number" min={0} value={hours} onChange={(e) => setHours(e.target.value)} />
        </Field>
      </div>
      <Field label="Work done">
        <textarea className="input" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="250 hr service – engine oil, filters" onInput={() => setTouched(true)} />
      </Field>
      <p className="muted small" style={{ margin: 0 }}>
        Next service will be due at {(Math.max(a.hours, Number(hours) || 0) + 250).toLocaleString('en-CA')} h.
      </p>
    </Modal>
  );
}
