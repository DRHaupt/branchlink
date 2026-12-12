import { Fragment, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CheckCircle2, Copy, ExternalLink, LifeBuoy } from 'lucide-react';
import { useLookups, useStore } from '../data/store';
import { useAuth } from '../auth/AuthProvider';
import { api, ApiError } from '../lib/api';
import { Field, Modal } from './ui';

export const HELPDESK_URL = 'https://helpdesk.drhaupt.ca';

const CATEGORIES = ['Something isn’t working', 'Data looks wrong', 'How do I…?', 'Account or access', 'Idea or request'];

/** Page names for the ticket, from the address. */
function pageName(path: string) {
  const first = path.split('/')[1] ?? '';
  const names: Record<string, string> = {
    '': 'Dashboard',
    assets: 'Assets',
    availability: 'Availability',
    exceptions: 'Exceptions',
    field: 'Field check',
    customers: 'Customers',
    call: 'Call lookup',
    rentals: 'Rentals',
    dispatch: 'Dispatch',
    transfers: 'Transfers',
    alerts: 'Alerts',
    sla: 'SLA tracker',
    activity: 'Recent changes',
    standards: 'Data standards',
    admin: 'Users and access',
  };
  return names[first] ?? path;
}

function browserName() {
  const ua = navigator.userAgent;
  const b = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Other browser';
  const os = /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? (/(iPhone|iPad)/.test(ua) ? 'iOS' : 'macOS') : /Android/.test(ua) ? 'Android' : /Linux/.test(ua) ? 'Linux' : 'Other';
  return `${b} on ${os}`;
}

/** The record open on screen, if any, so the help desk can find it. */
function openItem(path: string, search: URLSearchParams, l: ReturnType<typeof useLookups>) {
  const [, page, id] = path.split('/');
  const asset = (aid: string | null) => (aid ? l.asset.get(aid) : undefined);
  if (page === 'assets' && (id || search.get('asset'))) {
    const a = asset(id ?? search.get('asset'));
    if (a) return `Asset ${a.assetNo} (${a.type})`;
  }
  if (page === 'customers' && id) {
    const c = l.customer.get(id);
    if (c) return `Customer ${c.name} (${c.accountNo})`;
  }
  if (page === 'rentals' && search.get('contract')) {
    const r = l.rental.get(search.get('contract')!);
    if (r) return `Contract ${r.rentalNo}`;
  }
  if (page === 'transfers' && search.get('transfer')) return `Transfer ${search.get('transfer')}`;
  if (page === 'dispatch' && search.get('job')) return `Dispatch job ${search.get('job')}`;
  if (page === 'exceptions' && id) return `Exception ${id}`;
  return '';
}

interface HelpConfig {
  enabled: boolean;
  url: string;
  portalUrl: string;
}

/** Top-bar button on every page: opens a ticket form with the basics already filled in. */
export function HelpButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn help-btn" onClick={() => setOpen(true)} title="Get help from IT">
        <LifeBuoy size={14} /> <span className="help-label">Get help</span>
      </button>
      {open && <HelpModal onClose={() => setOpen(false)} />}
    </>
  );
}

function HelpModal({ onClose }: { onClose: () => void }) {
  const { mode, syncError } = useStore();
  const lookups = useLookups();
  const { me, branch } = lookups;
  const auth = useAuth();
  const loc = useLocation();
  const [config, setConfig] = useState<HelpConfig | null>(null);
  const [category, setCategory] = useState(CATEGORIES[0]);
  const page = pageName(loc.pathname);
  const [subject, setSubject] = useState(`Problem on ${page}`);
  const [description, setDescription] = useState('');
  const [urgency, setUrgency] = useState<'low' | 'normal' | 'high'>('normal');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ number: string; url: string } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (mode !== 'server') {
      setConfig({ enabled: false, url: HELPDESK_URL, portalUrl: `${HELPDESK_URL}/portal/new` });
      return;
    }
    api<HelpConfig>('/api/help')
      .then(setConfig)
      .catch(() => setConfig({ enabled: false, url: HELPDESK_URL, portalUrl: `${HELPDESK_URL}/portal/new` }));
  }, [mode]);

  const item = openItem(loc.pathname, new URLSearchParams(loc.search), lookups);
  const context: Record<string, string> = {
    Page: page,
    Address: window.location.href,
    'Open record': item,
    Browser: browserName(),
    Screen: `${window.innerWidth}×${window.innerHeight}`,
    'Connection message': syncError ?? '',
    Time: new Date().toLocaleString('en-CA'),
  };
  const basics: [string, string][] = [
    ['Name', me?.name ?? ''],
    ['Email', auth.me?.email ?? ''],
    ['Role', me?.role ?? ''],
    ['Branch', (me && branch.get(me.branchId)?.name) ?? ''],
    ...(Object.entries(context).filter(([, v]) => v) as [string, string][]),
  ];

  const plainText = () =>
    [`BranchLink: ${subject}`, '', description.trim() || '(Describe the problem here.)', '', `Category: ${category}`, `Urgency: ${urgency}`, ...basics.map(([k, v]) => `${k}: ${v}`)].join('\n');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(plainText());
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const submit = async () => {
    setSending(true);
    setError(null);
    try {
      const t = await api<{ number: string; url: string }>('/api/help', { body: { subject, category, description, urgency, context } });
      setDone(t);
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  };

  if (done)
    return (
      <Modal
        title="Ticket created"
        onClose={onClose}
        footer={
          <>
            <button className="btn ghost" onClick={onClose}>
              Close
            </button>
            <a className="btn primary" href={done.url} target="_blank" rel="noreferrer">
              <ExternalLink size={14} /> Open ticket
            </a>
          </>
        }
      >
        <div className="help-done">
          <CheckCircle2 size={20} />
          <div>
            <div className="strong">
              Ticket <span className="mono">{done.number}</span> is with the help desk.
            </div>
            <p className="muted">You'll get email updates at {auth.me?.email}. You can follow it at helpdesk.drhaupt.ca.</p>
          </div>
        </div>
      </Modal>
    );

  const direct = !!config?.enabled;
  return (
    <Modal
      title="Get help"
      width={560}
      onClose={onClose}
      footer={
        direct ? (
          <>
            <button className="btn ghost" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" disabled={sending || subject.trim().length < 3} onClick={submit}>
              {sending ? 'Sending…' : 'Send to help desk'}
            </button>
          </>
        ) : (
          <>
            <button className="btn ghost" onClick={onClose}>
              Cancel
            </button>
            <button className="btn" onClick={copy}>
              <Copy size={14} /> {copied ? 'Copied' : 'Copy details'}
            </button>
            <a
              className="btn primary"
              href={config?.portalUrl ?? `${HELPDESK_URL}/portal/new`}
              target="_blank"
              rel="noreferrer"
              onClick={() => {
                void copy();
              }}
            >
              <ExternalLink size={14} /> Copy and open help desk
            </a>
          </>
        )
      }
    >
      {!direct && config && <p className="muted small modal-note">This opens helpdesk.drhaupt.ca with the details copied, so you can paste them into the ticket.</p>}
      <div className="form-grid">
        <Field label="What kind of problem?">
          <select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="How urgent?">
          <select className="select" value={urgency} onChange={(e) => setUrgency(e.target.value as typeof urgency)}>
            <option value="low">Low, whenever</option>
            <option value="normal">Normal</option>
            <option value="high">High, blocking my work</option>
          </select>
        </Field>
      </div>
      <Field label="Summary">
        <input className="input" value={subject} maxLength={150} onChange={(e) => setSubject(e.target.value)} />
      </Field>
      <Field label="What happened?" hint="What you were doing, what you expected, and what you saw instead.">
        <textarea className="input" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} autoFocus />
      </Field>
      <div className="help-basics">
        <div className="field-label">Sent with the ticket</div>
        <dl className="props">
          {basics.map(([k, v]) => (
            <Fragment key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </Fragment>
          ))}
        </dl>
      </div>
      {error && <p className="modal-hint">{error}</p>}
    </Modal>
  );
}
