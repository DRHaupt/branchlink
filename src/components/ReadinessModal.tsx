import { useState } from 'react';
import { useStore } from '../data/store';
import type { Asset, Readiness } from '../data/types';
import { readinessMeta, readinessOrder } from '../lib/meta';
import { Field, Modal } from './ui';

export function ReadinessModal({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const { dispatch } = useStore();
  const [value, setValue] = useState<Readiness>(asset.readiness);
  const [note, setNote] = useState(asset.readiness === value ? asset.readinessNote ?? '' : '');
  const needsNote = value === 'review' || value === 'oos' || value === 'advisory';
  const canSave = (!needsNote || note.trim().length > 0) && (value !== asset.readiness || note !== (asset.readinessNote ?? ''));

  const save = () => {
    dispatch({ type: 'setReadiness', assetId: asset.id, readiness: value, note: note.trim() });
    onClose();
  };

  return (
    <Modal
      title={`Update readiness · ${asset.assetNo}`}
      onClose={onClose}
      width={540}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!canSave} onClick={save}>
            Save
          </button>
        </>
      }
    >
      <div className="radio-list">
        {readinessOrder.map((r) => {
          const m = readinessMeta[r];
          return (
            <label key={r} className={value === r ? 'radio-card on' : 'radio-card'}>
              <input type="radio" name="readiness" checked={value === r} onChange={() => setValue(r)} />
              <span>
                <span className="radio-title">
                  <i className={`sw sw-${m.tone}`} />
                  {m.label}
                </span>
                <span className="radio-desc">{m.rule}</span>
              </span>
            </label>
          );
        })}
      </div>
      <Field label={needsNote ? 'Reason (required)' : 'Note (optional)'} hint="Recorded in the asset's activity log.">
        <textarea className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Hydraulic seep at boom cylinder, awaiting seal kit" />
      </Field>
      {value === 'oos' && asset.rentalStatus === 'available' && <p className="note">This asset will move to In Shop and lose transfer eligibility.</p>}
      {value === 'oos' && asset.reservations.length > 0 && (
        <p className="note warn">This asset has {asset.reservations.length} upcoming reservation(s). Notify the branch so they can be reassigned.</p>
      )}
    </Modal>
  );
}
