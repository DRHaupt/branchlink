import { useState } from 'react';
import { useStore } from '../data/store';
import type { Asset, ExceptionType, OpsException, Priority } from '../data/types';
import { exceptionTypeMeta } from '../lib/meta';
import { Field, Modal } from './ui';

const systems = ['Rental system', 'Telematics', 'Maintenance system', 'Yard count', 'Field observation'];

export function ExceptionModal({ asset, onClose, onCreated }: { asset: Asset; onClose: () => void; onCreated?: (id: string) => void }) {
  const { state, dispatch, newId } = useStore();
  const [type, setType] = useState<ExceptionType>('location_conflict');
  const [priority, setPriority] = useState<Priority>('medium');
  const [ownerId, setOwnerId] = useState('');
  const [sources, setSources] = useState([
    { system: 'Rental system', value: '' },
    { system: 'Field observation', value: '' },
  ]);
  const [comment, setComment] = useState('');

  const valid = sources.every((s) => s.value.trim());

  const save = () => {
    const now = new Date().toISOString();
    const me = state.currentUserId;
    const id = newId('ex');
    const maxRef = Math.max(...state.exceptions.map((e) => Number(e.ref.slice(3)) || 0), 2310);
    const owner = state.users.find((u) => u.id === ownerId);
    const events: OpsException['events'] = [{ id: newId('ev'), at: now, userId: me, kind: 'created', text: 'Reported manually' }];
    if (owner) events.push({ id: newId('ev'), at: now, userId: me, kind: 'assigned', text: `Assigned to ${owner.name}` });
    if (comment.trim()) events.push({ id: newId('ev'), at: now, userId: me, kind: 'comment', text: comment.trim() });
    dispatch({
      type: 'createException',
      exception: {
        id,
        ref: `EX-${maxRef + 1}`,
        type,
        assetId: asset.id,
        branchId: asset.branchId,
        priority,
        status: 'open',
        ownerId: owner?.id ?? null,
        createdAt: now,
        updatedAt: now,
        sources: sources.map((s) => ({ system: s.system, value: s.value.trim(), observedAt: now })),
        events,
      },
    });
    onClose();
    onCreated?.(id);
  };

  return (
    <Modal
      title={`Report exception · ${asset.assetNo}`}
      onClose={onClose}
      width={560}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!valid} onClick={save}>
            Create exception
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Type">
          <select className="select" value={type} onChange={(e) => setType(e.target.value as ExceptionType)}>
            {Object.entries(exceptionTypeMeta).map(([k, m]) => (
              <option key={k} value={k}>
                {m.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Priority">
          <select className="select" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </Field>
      </div>
      <div className="field">
        <span className="field-label">Conflicting information</span>
        {sources.map((s, i) => (
          <div key={i} className="source-row">
            <select
              className="select"
              value={s.system}
              onChange={(e) => setSources((ss) => ss.map((x, j) => (j === i ? { ...x, system: e.target.value } : x)))}
            >
              {systems.map((sys) => (
                <option key={sys}>{sys}</option>
              ))}
            </select>
            <input
              className="input"
              placeholder={i === 0 ? 'e.g. Edmonton yard' : 'e.g. Seen at Calgary North'}
              value={s.value}
              onChange={(e) => setSources((ss) => ss.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))}
            />
          </div>
        ))}
      </div>
      <Field label="Owner">
        <select className="select" value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
          <option value="">Unassigned</option>
          {state.users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} – {u.role}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Comment (optional)">
        <textarea className="input" rows={2} value={comment} onChange={(e) => setComment(e.target.value)} />
      </Field>
    </Modal>
  );
}
