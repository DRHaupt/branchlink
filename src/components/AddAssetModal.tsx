import { useMemo, useState } from 'react';
import { useLookups, useStore } from '../data/store';
import type { Asset, Readiness } from '../data/types';
import { readinessMeta, readinessOrder } from '../lib/meta';
import { validateAction } from '../data/validate';
import { Field, Modal } from './ui';

const DAY = 86_400_000;

/** Next free number for a category prefix, e.g. EXC-2015. */
function suggestAssetNo(assets: Asset[], prefix: string) {
  let max = 1000;
  for (const a of assets) {
    if (!a.assetNo.startsWith(prefix + '-')) continue;
    const n = Number(a.assetNo.slice(prefix.length + 1));
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${prefix}-${max + 1}`;
}

export function AddAssetModal({ onClose, onCreated }: { onClose: () => void; onCreated?: (id: string) => void }) {
  const { state, dispatch, newId } = useStore();
  const { me, branch } = useLookups();
  const [categoryId, setCategoryId] = useState(state.categories[0].id);
  const category = state.categories.find((c) => c.id === categoryId)!;
  const prefix = categoryId.slice(2).toUpperCase();
  const [type, setType] = useState(category.types[0]);
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [serial, setSerial] = useState('');
  const [assetNo, setAssetNo] = useState(() => suggestAssetNo(state.assets, prefix));
  const [assetNoTouched, setAssetNoTouched] = useState(false);
  const [homeBranchId, setHomeBranchId] = useState(me?.branchId ?? state.branches[0].id);
  const [bay, setBay] = useState('');
  const [hours, setHours] = useState('0');
  const [lastInspection, setLastInspection] = useState(() => new Date().toISOString().slice(0, 10));
  const [readiness, setReadiness] = useState<Readiness>('ready');
  const [transferEligible, setTransferEligible] = useState(true);
  const [note, setNote] = useState('');

  const changeCategory = (id: string) => {
    setCategoryId(id);
    const c = state.categories.find((x) => x.id === id)!;
    setType(c.types[0]);
    if (!assetNoTouched) setAssetNo(suggestAssetNo(state.assets, id.slice(2).toUpperCase()));
  };

  const asset = useMemo<Asset>(() => {
    const now = new Date().toISOString();
    const inspected = new Date(lastInspection + 'T12:00').getTime();
    const h = Number(hours);
    const oos = readiness === 'oos';
    return {
      id: '',
      assetNo: assetNo.trim().toUpperCase(),
      serial: serial.trim().toUpperCase(),
      make: make.trim(),
      model: model.trim(),
      year: Number(year),
      categoryId,
      type,
      homeBranchId,
      branchId: homeBranchId,
      location: `${branch.get(homeBranchId)?.name ?? ''} ${oos ? 'shop' : 'yard'}`,
      bay: bay.trim().toUpperCase() || undefined,
      rentalStatus: oos ? 'in_shop' : 'available',
      readiness,
      readinessNote: note.trim() || undefined,
      hours: h,
      nextServiceHours: h + 250,
      lastInspection: new Date(inspected).toISOString(),
      inspectionDue: new Date(inspected + 365 * DAY).toISOString(),
      transferEligible: oos ? false : transferEligible,
      dataUpdatedAt: now,
      reservations: [],
      inspections: [],
      services: [],
      activity: [],
    };
  }, [assetNo, serial, make, model, year, categoryId, type, homeBranchId, bay, hours, lastInspection, readiness, transferEligible, note, branch]);

  const needsNote = readiness !== 'ready';
  const problem =
    validateAction(state, { type: 'addAsset', asset }) ??
    (!make.trim() || !model.trim() ? 'Enter the make and model.' : null) ??
    (!(Number(year) >= 1980 && Number(year) <= new Date().getFullYear() + 1) ? 'Enter a valid model year.' : null) ??
    (needsNote && !note.trim() ? 'Add a reason for this readiness.' : null);

  const save = () => {
    const id = newId('a');
    const now = new Date().toISOString();
    dispatch({
      type: 'addAsset',
      asset: {
        ...asset,
        id,
        inspections: [{ id: newId('in'), date: asset.lastInspection, kind: 'Annual', result: 'pass', by: me?.name ?? 'Unknown' }],
        activity: [{ id: newId('ac'), at: now, userId: me?.id ?? state.currentUserId, action: 'Added to fleet', detail: `${asset.year} ${asset.make} ${asset.model}, S/N ${asset.serial}` }],
      },
    });
    onClose();
    onCreated?.(id);
  };

  return (
    <Modal
      title="Add asset"
      onClose={onClose}
      width={600}
      footer={
        <>
          {problem && (serial || make) ? <span className="modal-hint">{problem}</span> : null}
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!!problem} onClick={save}>
            Add asset
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Category">
          <select className="select" value={categoryId} onChange={(e) => changeCategory(e.target.value)}>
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
          <input className="input" value={make} onChange={(e) => setMake(e.target.value)} placeholder="Caterpillar" autoFocus />
        </Field>
        <Field label="Model">
          <input className="input" value={model} onChange={(e) => setModel(e.target.value)} placeholder="320" />
        </Field>
        <Field label="Serial number">
          <input className="input mono-input" value={serial} onChange={(e) => setSerial(e.target.value)} placeholder="CAT0320GXKP04512" />
        </Field>
        <Field label="Model year">
          <input className="input mono-input" type="number" value={year} onChange={(e) => setYear(e.target.value)} />
        </Field>
        <Field label="Asset number" hint="Suggested from the category. Change it if your tag says otherwise.">
          <input
            className="input mono-input"
            value={assetNo}
            onChange={(e) => {
              setAssetNo(e.target.value);
              setAssetNoTouched(true);
            }}
          />
        </Field>
        <Field label="Hour meter (h)">
          <input className="input mono-input" type="number" min={0} value={hours} onChange={(e) => setHours(e.target.value)} />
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
        <Field label="Yard bay (optional)">
          <input className="input mono-input" value={bay} onChange={(e) => setBay(e.target.value)} placeholder="Y2-C14" />
        </Field>
        <Field label="Last annual inspection" hint="Next one is due a year after this.">
          <input className="input" type="date" value={lastInspection} onChange={(e) => setLastInspection(e.target.value)} />
        </Field>
        <Field label="Readiness">
          <select className="select" value={readiness} onChange={(e) => setReadiness(e.target.value as Readiness)}>
            {readinessOrder.map((r) => (
              <option key={r} value={r}>
                {readinessMeta[r].label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {needsNote && (
        <Field label="Reason (required)">
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Pre-delivery inspection not done yet" />
        </Field>
      )}
      <label className="switch-row">
        <input type="checkbox" checked={transferEligible && readiness !== 'oos'} disabled={readiness === 'oos'} onChange={(e) => setTransferEligible(e.target.checked)} />
        <span>
          <span className="strong-name">Eligible for transfer</span>
          <span className="muted block">Other branches can request this unit.</span>
        </span>
      </label>
    </Modal>
  );
}
