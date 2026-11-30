import { useState } from 'react';
import { useStore } from '../data/store';
import type { Asset } from '../data/types';
import { Field, Modal } from './ui';

export function NoteModal({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const { dispatch } = useStore();
  const [note, setNote] = useState('');
  return (
    <Modal
      title={`Add note · ${asset.assetNo}`}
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
              dispatch({ type: 'addAssetNote', assetId: asset.id, note: note.trim() });
              onClose();
            }}
          >
            Add note
          </button>
        </>
      }
    >
      <Field label="Note">
        <textarea className="input" rows={4} value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
      </Field>
    </Modal>
  );
}
