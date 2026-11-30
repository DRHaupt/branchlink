import { useState } from 'react';
import { useLookups, useStore } from '../data/store';
import type { Asset } from '../data/types';
import { haulDays, haulKm } from '../lib/geo';
import { Field, Modal } from './ui';

const DAY = 86_400_000;

export function TransferModal({
  asset,
  toBranchId,
  neededBy,
  rentalId,
  onClose,
  onCreated,
}: {
  asset: Asset;
  toBranchId?: string;
  neededBy?: string;
  rentalId?: string;
  onClose: () => void;
  onCreated?: (id: string) => void;
}) {
  const { state, dispatch, newId } = useStore();
  const { me, branch } = useLookups();
  const defaultTo = toBranchId ?? (me.branchId !== asset.branchId ? me.branchId : state.branches.find((b) => b.id !== asset.branchId)!.id);
  const [to, setTo] = useState(defaultTo);
  const [date, setDate] = useState(neededBy ?? new Date(Date.now() + 3 * DAY).toISOString().slice(0, 10));
  const [reason, setReason] = useState(rentalId ? 'Customer booking at destination, no local unit available' : '');

  const days = haulDays(asset.branchId, to);
  const km = haulKm(asset.branchId, to);
  const save = () => {
    const now = new Date().toISOString();
    const max = Math.max(7300, ...state.transfers.map((t) => Number(t.ref.slice(3)) || 0));
    const id = newId('tr');
    dispatch({
      type: 'requestTransfer',
      transfer: {
        id,
        ref: `TR-${max + 1}`,
        assetId: asset.id,
        fromBranchId: asset.branchId,
        toBranchId: to,
        rentalId,
        reason: reason.trim(),
        neededBy: new Date(date + 'T08:00').toISOString(),
        requestedBy: me.id,
        requestedAt: now,
        status: 'requested',
        events: [{ id: newId('tev'), at: now, userId: me.id, text: 'Requested' }],
      },
    });
    onClose();
    onCreated?.(id);
  };

  return (
    <Modal
      title={`Request transfer · ${asset.assetNo}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!reason.trim() || to === asset.branchId} onClick={save}>
            Request transfer
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="From">
          <input className="input" value={branch.get(asset.branchId)?.name} disabled />
        </Field>
        <Field label="To">
          <select className="select" value={to} onChange={(e) => setTo(e.target.value)}>
            {state.branches
              .filter((b) => b.id !== asset.branchId)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
          </select>
        </Field>
      </div>
      <p className="note">
        About <span className="mono">{km}</span> km by road, {days} {days === 1 ? 'day' : 'days'} including loading. The source branch approves before it moves.
      </p>
      <Field label="Needed by">
        <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <Field label="Reason">
        <textarea className="input" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Booking for Westgate Mall from Dec 8, no local 45 ft boom" />
      </Field>
    </Modal>
  );
}
