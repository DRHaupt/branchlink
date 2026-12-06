import { useState } from 'react';
import { useLookups, useStore } from '../data/store';
import type { Contact, Customer } from '../data/types';
import { validateAction } from '../data/validate';
import { Field, Modal } from './ui';
import { tidyPhone } from '../lib/phone';

function nextAccountNo(customers: Customer[]) {
  let max = 10400;
  for (const c of customers) {
    const n = Number(c.accountNo.replace(/\D/g, ''));
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `C${max + 1}`;
}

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

/** Create a customer (with a first contact) or edit an existing one's details. */
export function CustomerModal({
  customer,
  initialPhone,
  onClose,
  onCreated,
}: {
  customer?: Customer;
  initialPhone?: string;
  onClose: () => void;
  onCreated?: (id: string) => void;
}) {
  const { state, dispatch, newId } = useStore();
  const { me } = useLookups();
  const editing = !!customer;
  const [name, setName] = useState(customer?.name ?? '');
  const [phone, setPhone] = useState(customer?.phone ?? initialPhone ?? '');
  const [industry, setIndustry] = useState(customer?.industry ?? '');
  const [city, setCity] = useState(customer?.city ?? '');
  const [homeBranchId, setHomeBranchId] = useState(customer?.homeBranchId ?? me?.branchId ?? state.branches[0].id);
  const [accountManagerId, setAccountManagerId] = useState(customer?.accountManagerId ?? me?.id ?? '');
  // First contact, for new customers only.
  const [cName, setCName] = useState('');
  const [cTitle, setCTitle] = useState('');
  const [cPhone, setCPhone] = useState(initialPhone ?? '');
  const [cEmail, setCEmail] = useState('');
  const [touched, setTouched] = useState(false);

  const patch = { name: name.trim(), phone: tidyPhone(phone), industry: industry.trim() || undefined, city: city.trim() || undefined, homeBranchId, accountManagerId: accountManagerId || undefined };
  const firstContact: Contact | undefined = cName.trim()
    ? { id: 'ct-new', name: cName.trim(), title: cTitle.trim(), phone: tidyPhone(cPhone), email: cEmail.trim(), primary: true }
    : undefined;
  const draft: Customer = {
    id: 'cu-new',
    accountNo: nextAccountNo(state.customers),
    contact: firstContact?.name ?? '',
    creditStatus: 'good',
    creditLimit: 25_000,
    balance: 0,
    since: new Date().toISOString(),
    contacts: firstContact ? [firstContact] : [],
    ...patch,
  };
  const problem = editing ? validateAction(state, { type: 'updateCustomer', id: customer.id, patch }) : validateAction(state, { type: 'addCustomer', customer: draft });

  const save = () => {
    if (editing) {
      dispatch({ type: 'updateCustomer', id: customer.id, patch });
      onClose();
      return;
    }
    const id = newId('cu');
    dispatch({ type: 'addCustomer', customer: { ...draft, id, contacts: firstContact ? [{ ...firstContact, id: newId('ct') }] : [] } });
    onClose();
    onCreated?.(id);
  };

  return (
    <Modal
      title={editing ? `Edit details · ${customer.name}` : 'New customer'}
      onClose={onClose}
      width={580}
      footer={<Footer onCancel={onClose} onSave={save} label={editing ? 'Save changes' : 'Create customer'} problem={problem} show={touched} />}
    >
      <div className="form-grid" onChange={() => setTouched(true)}>
        <Field label="Company name">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label="Main phone">
          <input className="input mono-input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="403-555-0140" />
        </Field>
        <Field label="Industry">
          <input className="input" value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="Civil construction" />
        </Field>
        <Field label="City">
          <input className="input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Calgary" />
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
        <Field label="Account manager">
          <select className="select" value={accountManagerId} onChange={(e) => setAccountManagerId(e.target.value)}>
            <option value="">None</option>
            {state.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {!editing && (
        <>
          <div className="form-section">Primary contact (optional)</div>
          <div className="form-grid" onChange={() => setTouched(true)}>
            <Field label="Name">
              <input className="input" value={cName} onChange={(e) => setCName(e.target.value)} />
            </Field>
            <Field label="Title">
              <input className="input" value={cTitle} onChange={(e) => setCTitle(e.target.value)} placeholder="Project manager" />
            </Field>
            <Field label="Phone">
              <input className="input mono-input" value={cPhone} onChange={(e) => setCPhone(e.target.value)} />
            </Field>
            <Field label="Email">
              <input className="input" type="email" value={cEmail} onChange={(e) => setCEmail(e.target.value)} />
            </Field>
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            New accounts start in good standing with a $25,000 credit limit. Account number {draft.accountNo}.
          </p>
        </>
      )}
    </Modal>
  );
}

/** Add a contact to a customer, or edit one. */
export function ContactModal({
  customer,
  contact,
  initialPhone,
  onClose,
}: {
  customer: Customer;
  contact?: Contact;
  initialPhone?: string;
  onClose: () => void;
}) {
  const { state, dispatch, newId } = useStore();
  const [name, setName] = useState(contact?.name ?? '');
  const [title, setTitle] = useState(contact?.title ?? '');
  const [phone, setPhone] = useState(contact?.phone ?? initialPhone ?? '');
  const [email, setEmail] = useState(contact?.email ?? '');
  const [primary, setPrimary] = useState(contact?.primary ?? !(customer.contacts?.length));
  const [touched, setTouched] = useState(false);

  const value: Contact = { id: contact?.id ?? 'ct-new', name: name.trim(), title: title.trim(), phone: tidyPhone(phone), email: email.trim(), primary };
  const problem = validateAction(state, { type: 'saveContact', customerId: customer.id, contact: value });

  return (
    <Modal
      title={contact ? `Edit contact · ${contact.name}` : `Add contact · ${customer.name}`}
      onClose={onClose}
      footer={
        <Footer
          onCancel={onClose}
          onSave={() => {
            dispatch({ type: 'saveContact', customerId: customer.id, contact: contact ? value : { ...value, id: newId('ct') } });
            onClose();
          }}
          label={contact ? 'Save contact' : 'Add contact'}
          problem={problem}
          show={touched}
        />
      }
    >
      <div className="form-grid" onChange={() => setTouched(true)}>
        <Field label="Name">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label="Title">
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Site superintendent" />
        </Field>
        <Field label="Phone" hint="Used to recognise them when they call.">
          <input className="input mono-input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="780-555-2217" />
        </Field>
        <Field label="Email">
          <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
      </div>
      <label className="switch-row">
        <input type="checkbox" checked={primary} disabled={contact?.primary} onChange={(e) => setPrimary(e.target.checked)} />
        <span>
          <span className="strong-name">Primary contact</span>
          <span className="muted block">{contact?.primary ? 'To change the primary contact, mark someone else as primary.' : 'Shown first on the customer record.'}</span>
        </span>
      </label>
    </Modal>
  );
}

/** Administrators: credit standing and limit. "Credit hold" blocks new contracts and bookings. */
export function CreditModal({ customer: c, onClose }: { customer: Customer; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const [status, setStatus] = useState<NonNullable<Customer['creditStatus']>>(c.creditStatus ?? 'good');
  const [limit, setLimit] = useState(String(c.creditLimit ?? 0));
  const action = { type: 'setCredit' as const, id: c.id, creditStatus: status, creditLimit: Number(limit) };
  const unchanged = status === (c.creditStatus ?? 'good') && Number(limit) === (c.creditLimit ?? 0);
  const problem = unchanged ? 'Nothing has changed.' : validateAction(state, action);
  return (
    <Modal
      title={'Credit · ' + c.name}
      onClose={onClose}
      footer={
        <Footer
          onCancel={onClose}
          onSave={() => {
            dispatch(action);
            onClose();
          }}
          label="Save credit"
          problem={problem}
          show={!unchanged}
        />
      }
    >
      <div className="field">
        <span className="field-label">Credit status</span>
        <div className="radio-list" style={{ marginBottom: 0 }}>
          {(
            [
              ['good', 'Good standing', 'Can rent without approval.'],
              ['review', 'Credit review', 'Near the limit. New contracts need branch manager approval.'],
              ['hold', 'Credit hold', 'No new check-outs or bookings until the balance is paid down.'],
            ] as const
          ).map(([v, l, d]) => (
            <label key={v} className={status === v ? 'radio-card on' : 'radio-card'}>
              <input type="radio" name="credit" checked={status === v} onChange={() => setStatus(v)} />
              <span>
                <span className="radio-title">{l}</span>
                <span className="radio-desc">{d}</span>
              </span>
            </label>
          ))}
        </div>
      </div>
      <Field label="Credit limit (CAD)" hint={'Current balance ' + (c.balance ?? 0).toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }) + '.'}>
        <input className="input mono-input" type="number" min={0} step={1000} value={limit} onChange={(e) => setLimit(e.target.value)} />
      </Field>
    </Modal>
  );
}
