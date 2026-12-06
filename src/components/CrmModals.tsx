import { useState } from 'react';
import { useLookups, useStore } from '../data/store';
import type { Channel, Customer, IncidentType, OppStage, Opportunity } from '../data/types';
import { channelMeta, incidentTypeMeta, oppStageMeta, oppStageOrder } from '../lib/meta';
import { Field, Modal } from './ui';

function Footer({ onCancel, onSave, label, disabled }: { onCancel: () => void; onSave: () => void; label: string; disabled?: boolean }) {
  return (
    <>
      <button className="btn ghost" onClick={onCancel}>
        Cancel
      </button>
      <button className="btn primary" disabled={disabled} onClick={onSave}>
        {label}
      </button>
    </>
  );
}

export function InteractionModal({
  customer,
  onClose,
  initialContactId,
  initialSummary,
  title,
}: {
  customer: Customer;
  onClose: () => void;
  initialContactId?: string;
  initialSummary?: string;
  title?: string;
}) {
  const { state, dispatch, newId } = useStore();
  const { me } = useLookups();
  const [channel, setChannel] = useState<Channel>('call');
  const [contactId, setContactId] = useState(initialContactId ?? customer.contacts?.find((c) => c.primary)?.id ?? '');
  const [branchId, setBranchId] = useState(me.branchId);
  const [summary, setSummary] = useState(initialSummary ?? '');

  const save = () => {
    dispatch({
      type: 'logInteraction',
      interaction: {
        id: newId('ix'),
        customerId: customer.id,
        contactId: contactId || undefined,
        branchId,
        userId: me.id,
        at: new Date().toISOString(),
        channel,
        summary: summary.trim(),
      },
    });
    onClose();
  };

  return (
    <Modal title={title ?? `Log interaction · ${customer.name}`} onClose={onClose} footer={<Footer onCancel={onClose} onSave={save} label="Log interaction" disabled={!summary.trim()} />}>
      <div className="field">
        <span className="field-label">Type</span>
        <div className="seg">
          {(Object.keys(channelMeta) as Channel[]).map((c) => (
            <button key={c} className={channel === c ? 'on' : ''} onClick={() => setChannel(c)} type="button">
              {channelMeta[c].label}
            </button>
          ))}
        </div>
      </div>
      <div className="form-grid">
        <Field label="Contact">
          <select className="select" value={contactId} onChange={(e) => setContactId(e.target.value)}>
            <option value="">No specific contact</option>
            {customer.contacts?.map((c) => (
              <option key={c.id} value={c.id}>
                {[c.name, c.title].filter(Boolean).join(', ')}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Branch">
          <select className="select" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
            {state.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Summary">
        <textarea className="input" rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="e.g. Asked for two 45 ft booms from Jan 6 for the Westgate job" autoFocus />
      </Field>
    </Modal>
  );
}

export function OpportunityModal({ customer, opportunity: op, onClose }: { customer: Customer; opportunity?: Opportunity; onClose: () => void }) {
  const { state, dispatch, newId } = useStore();
  const { me } = useLookups();
  const [title, setTitle] = useState(op?.title ?? '');
  const [categoryId, setCategoryId] = useState(op?.categoryId ?? state.categories[0].id);
  const [units, setUnits] = useState(String(op?.units ?? 1));
  const [value, setValue] = useState(op ? String(op.value) : '');
  const [stage, setStage] = useState<OppStage>(op?.stage ?? 'lead');
  const [close, setClose] = useState(() => (op ? op.expectedClose : new Date(Date.now() + 30 * 86_400_000).toISOString()).slice(0, 10));

  const valid = title.trim() && Number(value) > 0 && Number(units) > 0;
  const save = () => {
    const now = new Date().toISOString();
    if (op) {
      dispatch({
        type: 'updateOpportunity',
        id: op.id,
        patch: { title: title.trim(), categoryId, units: Number(units), value: Number(value), expectedClose: new Date(close + 'T12:00').toISOString() },
      });
      if (stage !== op.stage) dispatch({ type: 'setOppStage', id: op.id, stage });
      onClose();
      return;
    }
    dispatch({
      type: 'addOpportunity',
      opportunity: {
        id: newId('op'),
        customerId: customer.id,
        title: title.trim(),
        categoryId,
        units: Number(units),
        value: Number(value),
        stage,
        expectedClose: new Date(close + 'T12:00').toISOString(),
        ownerId: me.id,
        branchId: customer.homeBranchId ?? me.branchId,
        createdAt: now,
        updatedAt: now,
      },
    });
    onClose();
  };

  return (
    <Modal
      title={op ? `Edit opportunity · ${op.title}` : `New opportunity · ${customer.name}`}
      onClose={onClose}
      footer={<Footer onCancel={onClose} onSave={save} label={op ? 'Save changes' : 'Create opportunity'} disabled={!valid} />}
    >
      <Field label="Title">
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Boom lifts for spring steel package" autoFocus />
      </Field>
      <div className="form-grid">
        <Field label="Equipment category">
          <select className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            {state.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Units">
          <input className="input mono-input" type="number" min={1} value={units} onChange={(e) => setUnits(e.target.value)} />
        </Field>
        <Field label="Estimated value (CAD)">
          <input className="input mono-input" type="number" min={0} step={100} value={value} onChange={(e) => setValue(e.target.value)} placeholder="18000" />
        </Field>
        <Field label="Expected close">
          <input className="input" type="date" value={close} onChange={(e) => setClose(e.target.value)} />
        </Field>
      </div>
      <Field label="Stage">
        <select className="select" value={stage} onChange={(e) => setStage(e.target.value as OppStage)}>
          {oppStageOrder.map((s) => (
            <option key={s} value={s}>
              {oppStageMeta[s].label}
            </option>
          ))}
        </select>
      </Field>
    </Modal>
  );
}

export function IncidentModal({
  customer,
  rentalId,
  onClose,
}: {
  customer: Customer;
  rentalId?: string;
  onClose: () => void;
}) {
  const { state, dispatch, newId } = useStore();
  const { asset, rentalsByCustomer } = useLookups();
  const contracts = (rentalsByCustomer.get(customer.id) ?? []).slice(0, 25);
  const [type, setType] = useState<IncidentType>('breakdown');
  const [rid, setRid] = useState(rentalId ?? contracts.find((r) => r.status === 'active')?.id ?? '');
  const [ownerId, setOwnerId] = useState('');
  const [summary, setSummary] = useState('');

  const save = () => {
    const r = state.rentals.find((x) => x.id === rid);
    const maxRef = Math.max(4179, ...state.incidents.map((i) => Number(i.ref.slice(4)) || 0));
    dispatch({
      type: 'addIncident',
      incident: {
        id: newId('in'),
        ref: `INC-${maxRef + 1}`,
        customerId: customer.id,
        rentalId: r?.id,
        assetId: r?.assetId,
        type,
        summary: summary.trim(),
        openedAt: new Date().toISOString(),
        status: 'open',
        ownerId: ownerId || null,
      },
    });
    onClose();
  };

  return (
    <Modal title={`Report incident · ${customer.name}`} onClose={onClose} width={540} footer={<Footer onCancel={onClose} onSave={save} label="Report incident" disabled={!summary.trim()} />}>
      <div className="form-grid">
        <Field label="Type">
          <select className="select" value={type} onChange={(e) => setType(e.target.value as IncidentType)}>
            {(Object.keys(incidentTypeMeta) as IncidentType[]).map((t) => (
              <option key={t} value={t}>
                {incidentTypeMeta[t].label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Owner">
          <select className="select" value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
            <option value="">Unassigned</option>
            {state.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Contract">
        <select className="select" value={rid} onChange={(e) => setRid(e.target.value)}>
          <option value="">Not tied to a contract</option>
          {contracts.map((r) => (
            <option key={r.id} value={r.id}>
              {r.rentalNo} – {asset.get(r.assetId)?.assetNo} {asset.get(r.assetId)?.type} ({r.status === 'active' ? 'out' : r.status})
            </option>
          ))}
        </select>
      </Field>
      <Field label="What happened">
        <textarea className="input" rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} autoFocus />
      </Field>
    </Modal>
  );
}

export function CloseIncidentModal({ incidentRef, onClose, onConfirm }: { incidentRef: string; onClose: () => void; onConfirm: (resolution: string) => void }) {
  const [text, setText] = useState('');
  return (
    <Modal
      title={`Close ${incidentRef}`}
      onClose={onClose}
      footer={
        <Footer
          onCancel={onClose}
          onSave={() => {
            onConfirm(text.trim());
            onClose();
          }}
          label="Close incident"
          disabled={!text.trim()}
        />
      }
    >
      <Field label="Resolution" hint="What was done, and whether the customer was credited.">
        <textarea className="input" rows={3} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
      </Field>
    </Modal>
  );
}
