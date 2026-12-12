import { useEffect, useMemo, useState } from 'react';
import { Who } from '../components/Who';
import { Link, useParams } from 'react-router-dom';
import { AlertCircle, CalendarPlus, ChevronLeft, Landmark, Mail, MessageSquarePlus, Pencil, Phone, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import { BookEquipmentModal } from '../components/BookingModals';
import { useLookups, useStore } from '../data/store';
import { Avatar, Card, Empty, PageHeader, Pill } from '../components/ui';
import { LifecycleBar } from '../components/Lifecycle';
import { RentalDrawer } from '../components/RentalDrawer';
import { FlagButton, FlagIconButton, FlagMark, FlagPanel } from '../components/Flag';
import { ContactModal, CreditModal, CustomerModal } from '../components/CustomerModals';
import { CloseIncidentModal, IncidentModal, InteractionModal, OpportunityModal } from '../components/CrmModals';
import { channelMeta, contractStatusMeta, creditMeta, incidentTypeMeta, oppStageMeta, oppStageOrder } from '../lib/meta';
import { fmtDate, fmtDateTime, fmtMoney, fmtShortDate, timeAgo } from '../lib/format';
import { contractValue, isOverdue } from '../lib/rentals';
import type { Contact, OppStage, Opportunity, Rental } from '../data/types';

type Tab = 'overview' | 'rentals' | 'incidents' | 'interactions' | 'opportunities' | 'contacts';

export function CustomerDetail() {
  const { id } = useParams();
  const { state, dispatch } = useStore();
  const { customer, branch, user, asset, rentalsByCustomer, category } = useLookups();
  const [tab, setTab] = useState<Tab>('overview');
  const [modal, setModal] = useState<null | 'interaction' | 'opportunity' | 'incident' | 'details' | 'newContact' | 'credit' | 'book'>(null);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [editingOpp, setEditingOpp] = useState<Opportunity | null>(null);
  const auth = useAuth();
  const isAdmin = auth.mode === 'server' ? !!auth.me?.isAdmin : true;
  const [openRental, setOpenRental] = useState<Rental | null>(null);
  const [closing, setClosing] = useState<{ id: string; ref: string } | null>(null);
  const [rentalFilter, setRentalFilter] = useState<'all' | 'active' | 'reserved' | 'returned'>('all');

  const c = id ? customer.get(id) : undefined;
  const rentals = (id && rentalsByCustomer.get(id)) || [];
  const incidents = useMemo(() => state.incidents.filter((i) => i.customerId === id).sort((x, y) => y.openedAt.localeCompare(x.openedAt)), [state.incidents, id]);
  const interactions = useMemo(() => state.interactions.filter((i) => i.customerId === id), [state.interactions, id]);
  const opps = useMemo(() => state.opportunities.filter((o) => o.customerId === id).sort((x, y) => x.expectedClose.localeCompare(y.expectedClose)), [state.opportunities, id]);

  const stats = useMemo(() => {
    const yearStart = new Date(new Date().getFullYear(), 0, 1).toISOString();
    let onRent = 0;
    let reserved = 0;
    let ytd = 0;
    let overdue = 0;
    for (const r of rentals) {
      if (r.status === 'active') onRent++;
      if (r.status === 'reserved') reserved++;
      if (isOverdue(r)) overdue++;
      if ((r.status === 'active' || r.status === 'returned') && r.start >= yearStart) ytd += contractValue(r);
    }
    let pipeline = 0;
    for (const o of opps) if (o.stage !== 'won' && o.stage !== 'lost') pipeline += o.value;
    return { onRent, reserved, ytd, overdue, pipeline, openInc: incidents.filter((i) => i.status === 'open').length };
  }, [rentals, opps, incidents]);

  if (!c) {
    return (
      <>
        <PageHeader title="Customer not found" />
        <Empty>
          <Link to="/customers">Back to customers</Link>
        </Empty>
      </>
    );
  }

  const credit = c.creditStatus ? creditMeta[c.creditStatus] : undefined;
  const manager = c.accountManagerId ? user.get(c.accountManagerId) : undefined;
  const contactName = (cid?: string) => c.contacts?.find((x) => x.id === cid)?.name;
  const active = rentals.filter((r) => r.status === 'active' || r.status === 'reserved').sort((x, y) => x.end.localeCompare(y.end));
  const shownRentals = rentalFilter === 'all' ? rentals : rentals.filter((r) => r.status === rentalFilter);

  const rentalRow = (r: Rental, cols: 'short' | 'full') => {
    const a = asset.get(r.assetId)!;
    const overdue = isOverdue(r);
    return (
      <tr key={r.id} className={openRental?.id === r.id ? 'clickable row-hl' : 'clickable'} onClick={() => setOpenRental(r)}>
        <td className="mono strong-mono nowrap">
          {r.rentalNo}
          <FlagMark type="rental" id={r.id} />
        </td>
        <td>
          <div className="cell-2">
            <span>
              <span className="mono">{a.assetNo}</span> {a.type}
            </span>
            <span className="muted">{r.jobsite}</span>
          </div>
        </td>
        {cols === 'full' && (
          <td>
            <Pill tone="slate" dot={false}>
              {contractStatusMeta[r.status].label}
            </Pill>
          </td>
        )}
        <td className="nowrap">{fmtShortDate(r.start)}</td>
        <td className={overdue ? 'nowrap t-red' : 'nowrap'}>{r.returnedAt ? fmtShortDate(r.returnedAt) : fmtShortDate(r.end)}</td>
        {cols === 'full' && <td className="num mono">{fmtMoney(contractValue(r))}</td>}
        <td>
          <LifecycleBar rental={r} />
        </td>
      </tr>
    );
  };

  const rentalHead = (cols: 'short' | 'full') => (
    <thead>
      <tr>
        <th>Contract</th>
        <th>Asset and site</th>
        {cols === 'full' && <th>Status</th>}
        <th>Out</th>
        <th>{cols === 'full' ? 'Due / back' : 'Due'}</th>
        {cols === 'full' && <th className="num">Value</th>}
        <th>Lifecycle</th>
      </tr>
    </thead>
  );

  return (
    <>
      <Link to="/customers" className="back">
        <ChevronLeft size={14} /> Customers
      </Link>
      <PageHeader
        title={
          <span className="title-row">
            <span>{c.name}</span>
            <span className="mono title-code">{c.accountNo}</span>
          </span>
        }
        meta={
          <span className="meta-row">
            {credit && <Pill tone={credit.tone}>{credit.label}</Pill>}
            <span>{c.industry}</span>
            <span>{c.city}</span>
            <span>Customer since {c.since ? new Date(c.since).getFullYear() : '–'}</span>
            {manager && (
              <span className="owner">
                <Avatar initials={manager.initials} size={18} /> {manager.name}
              </span>
            )}
          </span>
        }
        actions={
          <>
            <FlagButton type="customer" id={c.id} label={c.name} />
            <button className="btn" onClick={() => setModal('details')}>
              <Pencil size={14} /> Edit details
            </button>
            {isAdmin && (
              <button className="btn" onClick={() => setModal('credit')} title="Credit status and limit">
                <Landmark size={14} /> Credit
              </button>
            )}
            <button className="btn" onClick={() => setModal('book')} disabled={c.creditStatus === 'hold'} title={c.creditStatus === 'hold' ? 'On credit hold: no new bookings' : 'Reserve equipment for this customer'}>
              <CalendarPlus size={14} /> Book equipment
            </button>
            <button className="btn" onClick={() => setModal('incident')}>
              <AlertCircle size={14} /> Report incident
            </button>
            <button className="btn" onClick={() => setModal('opportunity')}>
              <Plus size={14} /> New opportunity
            </button>
            <button className="btn primary" onClick={() => setModal('interaction')}>
              <MessageSquarePlus size={14} /> Log interaction
            </button>
          </>
        }
      />

      <FlagPanel type="customer" id={c.id} label={c.name} />

      {credit && c.creditStatus !== 'good' && (
        <div className={c.creditStatus === 'hold' ? 'banner banner-red' : 'banner banner-amber'}>
          <AlertCircle size={14} />
          <span>
            {credit.desc} Balance <span className="mono">{fmtMoney(c.balance ?? 0)}</span> of <span className="mono">{fmtMoney(c.creditLimit ?? 0)}</span> limit.
          </span>
        </div>
      )}

      <div className="stats">
        <Metric label="On rent" value={String(stats.onRent)} sub={stats.overdue ? `${stats.overdue} overdue` : 'None overdue'} warn={stats.overdue > 0} />
        <Metric label="Reserved" value={String(stats.reserved)} sub="Upcoming" />
        <Metric label="Revenue this year" value={fmtMoney(stats.ytd, { compact: true })} sub="Year to date" />
        <Metric label="Balance" value={fmtMoney(c.balance ?? 0, { compact: true })} sub={`of ${fmtMoney(c.creditLimit ?? 0, { compact: true })} limit`} warn={c.creditStatus === 'hold'} />
        <Metric label="Open pipeline" value={fmtMoney(stats.pipeline, { compact: true })} sub={`${opps.filter((o) => o.stage !== 'won' && o.stage !== 'lost').length} opportunities`} />
        <Metric label="Open incidents" value={String(stats.openInc)} sub={`${incidents.length} all time`} warn={stats.openInc > 0} />
      </div>

      <div className="tabs" role="tablist">
        {(
          [
            ['overview', 'Overview'],
            ['rentals', 'Rentals', rentals.length],
            ['incidents', 'Incidents', incidents.length],
            ['interactions', 'Interactions', interactions.length],
            ['opportunities', 'Opportunities', opps.length],
            ['contacts', 'Contacts', c.contacts?.length ?? 0],
          ] as [Tab, string, number?][]
        ).map(([k, l, n]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'tab on' : 'tab'} onClick={() => setTab(k)}>
            {l}
            {n !== undefined && <span className="tab-count">{n}</span>}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid-2 wide-left">
          <div className="col">
            <Card title="Active and upcoming rentals" flush actions={<button className="link-btn" onClick={() => setTab('rentals')}>All rentals</button>}>
              {active.length === 0 ? (
                <div className="empty">No equipment on rent or reserved.</div>
              ) : (
                <table className="table compact">
                  {rentalHead('short')}
                  <tbody>{active.map((r) => rentalRow(r, 'short'))}</tbody>
                </table>
              )}
            </Card>
            <Card title="Recent interactions" actions={<button className="link-btn" onClick={() => setTab('interactions')}>View all</button>}>
              <InteractionList items={interactions.slice(0, 5)} contactName={contactName} />
            </Card>
          </div>
          <div className="col">
            <Card
              title="Contacts"
              actions={
                <span className="card-links">
                  <button className="link-btn" onClick={() => setModal('newContact')}>
                    Add
                  </button>
                  <button className="link-btn" onClick={() => setTab('contacts')}>
                    Manage
                  </button>
                </span>
              }
            >
              {!c.contacts?.length && <div className="empty">No contacts yet. Add the people you deal with.</div>}
              <ul className="contact-list">
                {c.contacts?.slice(0, 3).map((ct) => (
                  <li key={ct.id}>
                    <div>
                      <span className="strong-name">{ct.name}</span>
                      {ct.primary && <span className="tag">Primary</span>}
                      <div className="muted small">{ct.title}</div>
                    </div>
                    <div className="contact-links">
                      <button className="icon-btn" title="Edit contact" aria-label={`Edit ${ct.name}`} onClick={() => setEditingContact(ct)}>
                        <Pencil size={14} />
                      </button>
                      {ct.phone && (
                        <a href={`tel:${ct.phone}`} className="icon-btn" title={ct.phone} aria-label={`Call ${ct.name}`}>
                          <Phone size={14} />
                        </a>
                      )}
                      {ct.email && (
                        <a href={`mailto:${ct.email}`} className="icon-btn" title={ct.email} aria-label={`Email ${ct.name}`}>
                          <Mail size={14} />
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="Open opportunities" flush actions={<button className="link-btn" onClick={() => setTab('opportunities')}>Pipeline</button>}>
              {opps.filter((o) => o.stage !== 'won' && o.stage !== 'lost').length === 0 ? (
                <div className="empty">No open opportunities.</div>
              ) : (
                <table className="table compact">
                  <tbody>
                    {opps
                      .filter((o) => o.stage !== 'won' && o.stage !== 'lost')
                      .map((o) => (
                        <tr key={o.id}>
                          <td>
                            <div className="cell-2">
                              <span>
                                {o.title}
                                <FlagMark type="opportunity" id={o.id} />
                              </span>
                              <span className="muted">Close {fmtShortDate(o.expectedClose)}</span>
                            </div>
                          </td>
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
            </Card>
            <Card title="Open incidents" flush actions={<button className="link-btn" onClick={() => setTab('incidents')}>All incidents</button>}>
              {incidents.filter((i) => i.status === 'open').length === 0 ? (
                <div className="empty">No open incidents.</div>
              ) : (
                <table className="table compact">
                  <tbody>
                    {incidents
                      .filter((i) => i.status === 'open')
                      .map((i) => (
                        <tr key={i.id}>
                          <td>
                            <div className="cell-2">
                              <span>
                                <span className="mono">{i.ref}</span> {incidentTypeMeta[i.type].label}
                              </span>
                              <span className="muted ellipsis" style={{ maxWidth: 280 }}>
                                {i.summary}
                              </span>
                            </div>
                          </td>
                          <td className="muted nowrap">{timeAgo(i.openedAt)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              )}
            </Card>
          </div>
        </div>
      )}

      {tab === 'rentals' && (
        <>
          <div className="seg" style={{ alignSelf: 'flex-start' }}>
            {(['all', 'active', 'reserved', 'returned'] as const).map((k) => (
              <button key={k} className={rentalFilter === k ? 'on' : ''} onClick={() => setRentalFilter(k)}>
                {k === 'all' ? 'All' : k === 'active' ? 'Out on rent' : k === 'reserved' ? 'Reserved' : 'Returned'}
                <span className="seg-count">{k === 'all' ? rentals.length : rentals.filter((r) => r.status === k).length}</span>
              </button>
            ))}
          </div>
          <Card flush>
            {shownRentals.length === 0 ? (
              <div className="empty">No contracts in this view.</div>
            ) : (
              <table className="table">
                {rentalHead('full')}
                <tbody>{shownRentals.map((r) => rentalRow(r, 'full'))}</tbody>
              </table>
            )}
          </Card>
        </>
      )}

      {tab === 'incidents' && (
        <Card flush>
          {incidents.length === 0 ? (
            <div className="empty">No incidents on this account.</div>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Ref</th>
                  <th>Type</th>
                  <th>Summary</th>
                  <th>Asset</th>
                  <th>Owner</th>
                  <th>Opened</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {incidents.map((i) => {
                  const a = i.assetId ? asset.get(i.assetId) : undefined;
                  return (
                    <tr key={i.id}>
                      <td className="mono">{i.ref}</td>
                      <td className="nowrap">{incidentTypeMeta[i.type].label}</td>
                      <td>
                        <div className="cell-2">
                          <span>{i.summary}</span>
                          {i.resolution && <span className="muted">{i.resolution}</span>}
                        </div>
                      </td>
                      <td className="mono">{a ? <Link to={`/assets?asset=${a.id}`}>{a.assetNo}</Link> : '–'}</td>
                      <td>
                        <select
                          className="select select-sm"
                          value={i.ownerId ?? ''}
                          onChange={(e) => dispatch({ type: 'assignIncident', id: i.id, ownerId: e.target.value || null })}
                          aria-label={`Owner for ${i.ref}`}
                        >
                          <option value="">Unassigned</option>
                          {state.users.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="nowrap muted">{fmtShortDate(i.openedAt)}</td>
                      <td>
                        <Pill tone={i.status === 'open' ? 'red' : 'green'}>{i.status === 'open' ? 'Open' : 'Closed'}</Pill>
                      </td>
                      <td className="num">
                        {i.status === 'open' ? (
                          <button className="btn" onClick={() => setClosing({ id: i.id, ref: i.ref })}>
                            Close
                          </button>
                        ) : (
                          <button className="btn ghost" onClick={() => dispatch({ type: 'reopenIncident', id: i.id })}>
                            Reopen
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {tab === 'interactions' && (
        <Card
          title="Branch interactions"
          actions={
            <button className="btn" onClick={() => setModal('interaction')}>
              <MessageSquarePlus size={14} /> Log interaction
            </button>
          }
        >
          <InteractionList items={interactions} contactName={contactName} showBranch />
        </Card>
      )}

      {tab === 'opportunities' && (
        <Card flush>
          {opps.length === 0 ? (
            <div className="empty">No opportunities yet. Create one from the header.</div>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Opportunity</th>
                  <th>Category</th>
                  <th className="num">Units</th>
                  <th className="num">Value</th>
                  <th>Expected close</th>
                  <th>Owner</th>
                  <th>Stage</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {opps.map((o) => (
                  <tr key={o.id}>
                    <td>{o.title}</td>
                    <td className="muted">{o.categoryId ? category.get(o.categoryId)?.name : '–'}</td>
                    <td className="num mono">{o.units}</td>
                    <td className="num mono">{fmtMoney(o.value)}</td>
                    <td className="nowrap">{fmtDate(o.expectedClose)}</td>
                    <td>{user.get(o.ownerId)?.name}</td>
                    <td>
                      <select
                        className={`select select-sm stage-${o.stage}`}
                        value={o.stage}
                        onChange={(e) => dispatch({ type: 'setOppStage', id: o.id, stage: e.target.value as OppStage })}
                        aria-label={`Stage for ${o.title}`}
                      >
                        {oppStageOrder.map((s) => (
                          <option key={s} value={s}>
                            {oppStageMeta[s].label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="num nowrap">
                      <FlagIconButton type="opportunity" id={o.id} label={o.title} />
                      <button className="icon-btn" title="Edit opportunity" aria-label={`Edit ${o.title}`} onClick={() => setEditingOpp(o)}>
                        <Pencil size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {tab === 'contacts' && (
        <Card
          flush
          title={`Contacts (${c.contacts?.length ?? 0})`}
          actions={
            <button className="btn" onClick={() => setModal('newContact')}>
              <Plus size={14} /> Add contact
            </button>
          }
        >
          {!c.contacts?.length ? (
            <div className="empty">No contacts yet. Add the people you deal with so BranchLink can recognise them when they call.</div>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Title</th>
                  <th>Phone</th>
                  <th>Email</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {c.contacts.map((ct) => (
                  <tr key={ct.id}>
                    <td>
                      {ct.name}
                      {ct.primary && <span className="tag">Primary</span>}
                    </td>
                    <td className="muted">{ct.title || '–'}</td>
                    <td className="mono">{ct.phone ? <a href={`tel:${ct.phone}`}>{ct.phone}</a> : <span className="faint">–</span>}</td>
                    <td>{ct.email ? <a href={`mailto:${ct.email}`}>{ct.email}</a> : <span className="faint">–</span>}</td>
                    <td className="num nowrap">
                      <button className="icon-btn" title="Edit contact" aria-label={`Edit ${ct.name}`} onClick={() => setEditingContact(ct)}>
                        <Pencil size={14} />
                      </button>
                      <button
                        className="icon-btn"
                        title="Remove contact"
                        aria-label={`Remove ${ct.name}`}
                        onClick={() => {
                          if (confirm(`Remove ${ct.name} from ${c.name}? Past interactions stay on the record.`)) dispatch({ type: 'removeContact', customerId: c.id, contactId: ct.id });
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      <div className="muted small">Home branch {c.homeBranchId ? branch.get(c.homeBranchId)?.name : '–'}. Phone {c.phone}.</div>

      {openRental && <RentalDrawer rental={rentals.find((r) => r.id === openRental.id) ?? openRental} onClose={() => setOpenRental(null)} floating />}
      {modal === 'interaction' && <InteractionModal customer={c} onClose={() => setModal(null)} />}
      {modal === 'opportunity' && <OpportunityModal customer={c} onClose={() => setModal(null)} />}
      {modal === 'incident' && <IncidentModal customer={c} onClose={() => setModal(null)} />}
      {modal === 'details' && <CustomerModal customer={c} onClose={() => setModal(null)} />}
      {modal === 'credit' && <CreditModal customer={c} onClose={() => setModal(null)} />}
      {modal === 'book' && <BookEquipmentModal customer={c} onClose={() => setModal(null)} />}
      {editingOpp && <OpportunityModal customer={c} opportunity={editingOpp} onClose={() => setEditingOpp(null)} />}
      {modal === 'newContact' && <ContactModal customer={c} onClose={() => setModal(null)} />}
      {editingContact && <ContactModal customer={c} contact={editingContact} onClose={() => setEditingContact(null)} />}
      {closing && (
        <CloseIncidentModal
          incidentRef={closing.ref}
          onClose={() => setClosing(null)}
          onConfirm={(resolution) => dispatch({ type: 'closeIncident', id: closing.id, resolution })}
        />
      )}
      <EscToClose active={!!openRental} onEscape={() => setOpenRental(null)} />
    </>
  );
}

function Metric({ label, value, sub, warn }: { label: string; value: string; sub: string; warn?: boolean }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className={warn ? 'stat-value t-red' : 'stat-value'}>{value}</div>
      <div className="stat-sub">{sub}</div>
    </div>
  );
}

function InteractionList({
  items,
  contactName,
  showBranch,
}: {
  items: import('../data/types').Interaction[];
  contactName: (id?: string) => string | undefined;
  showBranch?: boolean;
}) {
  const { branch } = useLookups();
  if (items.length === 0) return <div className="empty">No interactions logged yet.</div>;
  return (
    <ul className="ix-list">
      {items.map((ix) => (
        <li key={ix.id}>
          <span className={`ix-channel ix-${ix.channel}`}>{channelMeta[ix.channel].label}</span>
          <div className="ix-body">
            <div>{ix.summary}</div>
            <div className="muted small">
              <Who id={ix.userId} />
              {contactName(ix.contactId) && <> with {contactName(ix.contactId)}</>}
              {showBranch && <>, {branch.get(ix.branchId)?.name}</>}
            </div>
          </div>
          <span className="muted small nowrap" title={fmtDateTime(ix.at)}>
            {timeAgo(ix.at)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function EscToClose({ active, onEscape }: { active: boolean; onEscape: () => void }) {
  useEffect(() => {
    if (!active) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.modal-backdrop, .palette-backdrop')) onEscape();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [active, onEscape]);
  return null;
}
