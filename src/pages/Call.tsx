import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Who } from '../components/Who';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Copy, Mail, MessageSquarePlus, Phone, PhoneIncoming, Search } from 'lucide-react';
import { useLookups, useStore } from '../data/store';
import { Card, PageHeader, Pill, ReadinessPill } from '../components/ui';
import { InteractionModal } from '../components/CrmModals';
import { FlagButton, FlagMark, FlagPanel } from '../components/Flag';
import { ContactModal, CustomerModal } from '../components/CustomerModals';
import { creditMeta, incidentTypeMeta, oppStageMeta, channelMeta } from '../lib/meta';
import { daysFromNow, fmtMoney, fmtShortDate, timeAgo } from '../lib/format';
import { isOverdue } from '../lib/rentals';
import { formatPhone, isWithheld, samePhone } from '../lib/phone';
import type { Contact, Customer } from '../data/types';

const RECENT_KEY = 'branchlink.recentCalls';

interface Match {
  customer: Customer;
  contact?: Contact; // the person whose number matched; undefined = the account's main number
}

interface RecentCall {
  number: string;
  at: string;
  customerId?: string;
}

function readRecent(): RecentCall[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as RecentCall[];
  } catch {
    return [];
  }
}

function saveRecent(list: RecentCall[]) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 10)));
  } catch {
    /* per-browser convenience only */
  }
}

/** Find every customer whose main number or a contact's number matches. */
export function matchCaller(customers: Customer[], number: string): Match[] {
  const out: Match[] = [];
  for (const c of customers) {
    const contact = c.contacts?.find((ct) => samePhone(ct.phone, number));
    if (contact) out.push({ customer: c, contact });
    else if (samePhone(c.phone, number)) out.push({ customer: c });
  }
  return out;
}

/**
 * Incoming call screen. 3CX's web client opens /call?number=%CallerNumber% when a
 * call is answered; anyone can also type a number here. It only reads data.
 */
export function Call() {
  const { state } = useStore();
  const [params, setParams] = useSearchParams();
  const number = params.get('number') ?? '';
  const pickedId = params.get('customer');
  const [input, setInput] = useState(number);
  const [recent, setRecent] = useState<RecentCall[]>(readRecent);

  const matches = useMemo(() => (number && !isWithheld(number) ? matchCaller(state.customers, number) : []), [state.customers, number]);
  const match = matches.length === 1 ? matches[0] : matches.find((m) => m.customer.id === pickedId);

  // Remember each looked-up number in this browser, newest first.
  useEffect(() => {
    if (!number) return;
    setRecent((prev) => {
      const next = [{ number, at: new Date().toISOString(), customerId: matches.length === 1 ? matches[0].customer.id : undefined }, ...prev.filter((r) => r.number !== number)];
      saveRecent(next);
      return next;
    });
    setInput(number);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [number]);

  const lookup = (e: FormEvent) => {
    e.preventDefault();
    if (input.trim()) setParams({ number: input.trim() });
  };

  return (
    <>
      <PageHeader
        title={number ? 'Incoming call' : 'Call lookup'}
        meta={number ? (isWithheld(number) ? 'Caller ID withheld' : formatPhone(number)) : 'Find the customer behind a phone number'}
      />

      <form className="toolbar" onSubmit={lookup}>
        <div className="input-icon">
          <Phone size={14} />
          <input className="input mono-input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Phone number, e.g. 403-555-2113" aria-label="Phone number" />
        </div>
        <button className="btn" type="submit" disabled={!input.trim()}>
          <Search size={14} /> Look up
        </button>
      </form>

      {number && isWithheld(number) && (
        <Card>
          <p style={{ margin: 0 }}>The caller's number is withheld, so it can't be matched. Ask who's calling, then search customers.</p>
          <Link to="/customers" className="btn" style={{ marginTop: 12 }}>
            Search customers
          </Link>
        </Card>
      )}

      {number && !isWithheld(number) && matches.length === 0 && <UnknownCaller number={number} />}

      {matches.length > 1 && !match && (
        <Card title={`${matches.length} customers share this number`} flush>
          <table className="table compact">
            <tbody>
              {matches.map((m) => (
                <tr key={m.customer.id} className="clickable" onClick={() => setParams({ number, customer: m.customer.id })}>
                  <td>{m.customer.name}</td>
                  <td className="muted">{m.contact ? [m.contact.name, m.contact.title].filter(Boolean).join(', ') : 'Main number'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {match && <CallerCard match={match} number={number} />}

      {!number && <SetupHelp />}

      {recent.length > 0 && (
        <Card title="Recent lookups on this computer" flush>
          <table className="table compact">
            <tbody>
              {recent.map((r) => {
                const c = r.customerId ? state.customers.find((x) => x.id === r.customerId) : undefined;
                return (
                  <tr key={r.number + r.at} className="clickable" onClick={() => setParams({ number: r.number })}>
                    <td className="mono nowrap">{isWithheld(r.number) ? 'Withheld' : formatPhone(r.number)}</td>
                    <td>{c ? c.name : <span className="muted">No single match</span>}</td>
                    <td className="num muted nowrap">{timeAgo(r.at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}

function CallerCard({ match, number }: { match: Match; number: string }) {
  const { state } = useStore();
  const { asset, rentalsByCustomer } = useLookups();
  const [logging, setLogging] = useState(false);
  const [editingContact, setEditingContact] = useState(false);
  const c = match.customer;
  const rentals = rentalsByCustomer.get(c.id) ?? [];
  const active = rentals.filter((r) => r.status === 'active').sort((x, y) => x.end.localeCompare(y.end));
  const reserved = rentals.filter((r) => r.status === 'reserved').sort((x, y) => x.start.localeCompare(y.start));
  const incidents = state.incidents.filter((i) => i.customerId === c.id && i.status === 'open');
  const recentIx = state.interactions.filter((i) => i.customerId === c.id).slice(0, 3);
  const opps = state.opportunities.filter((o) => o.customerId === c.id && o.stage !== 'won' && o.stage !== 'lost');
  const overdue = active.filter((r) => isOverdue(r)).length;
  const credit = c.creditStatus ? creditMeta[c.creditStatus] : undefined;

  return (
    <>
      <div className="caller">
        <span className="caller-icon" aria-hidden>
          <PhoneIncoming size={18} />
        </span>
        <div className="caller-main">
          <div className="caller-name">
            <Link to={`/customers/${c.id}`}>{c.name}</Link>
            <FlagMark type="customer" id={c.id} /> <span className="mono muted">{c.accountNo}</span>
          </div>
          <div className="muted">
            {match.contact ? [match.contact.name, match.contact.title].filter(Boolean).join(', ') : 'Calling from the main account number'}
            , <span className="mono">{formatPhone(number)}</span>
          </div>
        </div>
        <div className="caller-pills">
          {credit && <Pill tone={credit.tone}>{credit.label}</Pill>}
          {overdue > 0 && <Pill tone="red">{overdue} overdue</Pill>}
          {incidents.length > 0 && <Pill tone="amber">{incidents.length} open incident{incidents.length > 1 ? 's' : ''}</Pill>}
        </div>
        <div className="caller-actions">
          <button className="btn primary" onClick={() => setLogging(true)}>
            <MessageSquarePlus size={14} /> Log this call
          </button>
          {match.contact && (
            <button className="btn" onClick={() => setEditingContact(true)}>
              Edit contact
            </button>
          )}
          <FlagButton type="customer" id={c.id} label={c.name} />
          <Link to={`/customers/${c.id}`} className="btn">
            Open customer
          </Link>
        </div>
      </div>

      <FlagPanel type="customer" id={c.id} label={c.name} activeOnly compact />

      {credit && c.creditStatus !== 'good' && (
        <div className={c.creditStatus === 'hold' ? 'banner banner-red' : 'banner banner-amber'}>
          {credit.desc} Balance <span className="mono">{fmtMoney(c.balance ?? 0)}</span> of <span className="mono">{fmtMoney(c.creditLimit ?? 0)}</span>.
        </div>
      )}

      <div className="grid-2">
        <Card title={`On rent (${active.length})`} flush>
          {active.length === 0 ? (
            <div className="empty">Nothing on rent.</div>
          ) : (
            <table className="table compact">
              <tbody>
                {active.map((r) => {
                  const a = asset.get(r.assetId)!;
                  const late = isOverdue(r);
                  return (
                    <tr key={r.id}>
                      <td>
                        <div className="cell-2">
                          <span>
                            <span className="mono">{a.assetNo}</span> {a.type}
                          </span>
                          <span className="muted">{r.jobsite}</span>
                        </div>
                      </td>
                      <td>
                        <ReadinessPill value={a.readiness} short />
                      </td>
                      <td className={late ? 'num t-red nowrap' : 'num nowrap'}>{late ? `Overdue ${-daysFromNow(r.end)}d` : `Due ${fmtShortDate(r.end)}`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
        <div className="col">
          <Card title={`Coming up (${reserved.length})`} flush>
            {reserved.length === 0 ? (
              <div className="empty">No upcoming reservations.</div>
            ) : (
              <table className="table compact">
                <tbody>
                  {reserved.slice(0, 5).map((r) => {
                    const a = asset.get(r.assetId)!;
                    return (
                      <tr key={r.id}>
                        <td>
                          <span className="mono">{a.assetNo}</span> {a.type}
                        </td>
                        <td className="num nowrap">{fmtShortDate(r.start)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Card>
          {incidents.length > 0 && (
            <Card title="Open incidents" flush>
              <table className="table compact">
                <tbody>
                  {incidents.map((i) => (
                    <tr key={i.id}>
                      <td>
                        <div className="cell-2">
                          <span>
                            <span className="mono">{i.ref}</span> {incidentTypeMeta[i.type].label}
                          </span>
                          <span className="muted">{i.summary}</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      </div>

      <div className="grid-2">
        <Card title="Last contact">
          {recentIx.length === 0 ? (
            <div className="empty">No interactions logged yet.</div>
          ) : (
            <ul className="ix-list">
              {recentIx.map((ix) => (
                <li key={ix.id}>
                  <span className={`ix-channel ix-${ix.channel}`}>{channelMeta[ix.channel].label}</span>
                  <div className="ix-body">
                    <div>{ix.summary}</div>
                    <div className="muted small"><Who id={ix.userId} /></div>
                  </div>
                  <span className="muted small nowrap">{timeAgo(ix.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Open opportunities" flush>
          {opps.length === 0 ? (
            <div className="empty">None open.</div>
          ) : (
            <table className="table compact">
              <tbody>
                {opps.map((o) => (
                  <tr key={o.id}>
                    <td>{o.title}</td>
                    <td>
                      <Pill tone={oppStageMeta[o.stage].tone} dot={false}>
                        {oppStageMeta[o.stage].label}
                      </Pill>
                    </td>
                    <td className="num mono">{fmtMoney(o.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {match.contact && (
            <div className="caller-contact">
              <a href={`mailto:${match.contact.email}`} className="link-sm">
                <Mail size={12} /> {match.contact.email}
              </a>
            </div>
          )}
        </Card>
      </div>

      {editingContact && match.contact && <ContactModal customer={c} contact={match.contact} onClose={() => setEditingContact(false)} />}
      {logging && (
        <InteractionModal
          customer={c}
          initialContactId={match.contact?.id}
          title={`Log call · ${c.name}`}
          onClose={() => setLogging(false)}
        />
      )}
    </>
  );
}

/** No match: add the caller as a new customer, or as a contact on an existing one. */
function UnknownCaller({ number }: { number: string }) {
  const { state } = useStore();
  const nav = useNavigate();
  const [mode, setMode] = useState<null | 'customer' | 'contact'>(null);
  const [customerId, setCustomerId] = useState('');
  const customers = useMemo(() => [...state.customers].sort((x, y) => x.name.localeCompare(y.name)), [state.customers]);
  const chosen = state.customers.find((c) => c.id === customerId);
  return (
    <Card title="Unknown caller">
      <p style={{ marginTop: 0 }}>
        No customer or contact has <span className="mono">{formatPhone(number)}</span>. Save the number now so BranchLink recognises them next time.
      </p>
      <div className="unknown-actions">
        <button className="btn primary" onClick={() => setMode('customer')}>
          New customer
        </button>
        <span className="muted">or add to</span>
        <select className="select" value={customerId} onChange={(e) => setCustomerId(e.target.value)} aria-label="Existing customer">
          <option value="">Choose an existing customer</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button className="btn" disabled={!chosen} onClick={() => setMode('contact')}>
          Add as contact
        </button>
      </div>
      {mode === 'customer' && <CustomerModal initialPhone={number} onClose={() => setMode(null)} onCreated={() => nav(`/call?number=${encodeURIComponent(number)}`, { replace: true })} />}
      {mode === 'contact' && chosen && <ContactModal customer={chosen} initialPhone={number} onClose={() => setMode(null)} />}
    </Card>
  );
}

/** How to have 3CX calls open this page. */
function SetupHelp() {
  const url = `${window.location.origin}/call?number=%CallerNumber%`;
  const [copied, setCopied] = useState(false);
  return (
    <Card title="Open this page automatically when a call comes in">
      <p style={{ marginTop: 0 }}>
        <span className="strong-name">Free 3CX plan:</span> install the BranchLink caller ID extension in Chrome or Edge. While your 3CX web client is open, it opens this
        page with the caller's number for each incoming call. Ask your administrator for the extension folder and follow its install steps.
      </p>
      <p>
        <span className="strong-name">3CX plans with integrations:</span> in the 3CX web client settings, turn on "Open Contact URL" and paste this address:
      </p>
      <div className="setup-url">
        <span className="mono">{url}</span>
        <button className="icon-btn" aria-label="Copy address" title="Copy" onClick={() => navigator.clipboard?.writeText(url).then(() => setCopied(true))}>
          <Copy size={14} />
        </button>
        {copied && <span className="muted small">Copied</span>}
      </div>
      <p className="muted small" style={{ marginBottom: 0 }}>
        Either way, you can always type or paste a number in the box above.
      </p>
    </Card>
  );
}
