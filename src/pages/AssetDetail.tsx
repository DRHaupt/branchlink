import { useState } from 'react';
import { Who } from '../components/Who';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CalendarPlus, ChevronLeft, ClipboardCheck, Flag, LogIn, LogOut, MessageSquarePlus, Pencil, ShieldCheck, Wrench } from 'lucide-react';
import { useLookups, useStore } from '../data/store';
import { Card, Empty, ExStatusPill, Freshness, KV, PageHeader, Pill, PriorityTag, ReadinessPill, RentalPill } from '../components/ui';
import { FlagButton, FlagPanel } from '../components/Flag';
import { exceptionTypeMeta, readinessMeta } from '../lib/meta';
import { daysFromNow, fmtDate, fmtDateTime, fmtNumber, fmtShortDate, freshness, relativeDays, timeAgo } from '../lib/format';
import { ReadinessModal } from '../components/ReadinessModal';
import { ExceptionModal } from '../components/ExceptionModal';
import { NoteModal } from '../components/NoteModal';
import { LifecycleBar } from '../components/Lifecycle';
import { RentalDrawer } from '../components/RentalDrawer';
import { CheckInModal, CheckOutModal } from '../components/RentalModals';
import { EditAssetModal, InspectionModal, ServiceModal } from '../components/AssetModals';
import { ReserveModal } from '../components/BookingModals';

type Tab = 'overview' | 'rentals' | 'inspections' | 'service' | 'activity';

export function AssetDetail() {
  const { id } = useParams();
  const { state, dispatch } = useStore();
  const { branch, customer, category, rentalsByAsset } = useLookups();
  const [openRental, setOpenRental] = useState<string | null>(null);
  const nav = useNavigate();
  const [tab, setTab] = useState<Tab>('overview');
  const [modal, setModal] = useState<null | 'readiness' | 'exception' | 'note' | 'checkout' | 'checkin' | 'reserve' | 'edit' | 'inspection' | 'service'>(null);

  const a = state.assets.find((x) => x.id === id);
  if (!a) {
    return (
      <>
        <PageHeader title="Asset not found" />
        <Empty>
          <Link to="/assets">Back to assets</Link>
        </Empty>
      </>
    );
  }

  const b = branch.get(a.branchId)!;
  const home = branch.get(a.homeBranchId)!;
  const cust = a.customerId ? customer.get(a.customerId) : undefined;
  const exs = state.exceptions.filter((e) => e.assetId === a.id);
  const openExs = exs.filter((e) => e.status !== 'resolved');
  const inspDays = daysFromNow(a.inspectionDue);
  const serviceIn = a.nextServiceHours - a.hours;
  const nextRes = a.reservations[0];
  const committable = a.readiness === 'ready' || a.readiness === 'advisory';

  const availability = (() => {
    if (a.rentalStatus === 'available') return committable ? 'Available now' : 'On yard – not committable';
    if (a.rentalStatus === 'on_rent') return a.expectedReturn ? `On rent until ${fmtShortDate(a.expectedReturn)}` : 'On rent';
    if (a.rentalStatus === 'reserved') return nextRes ? `Reserved from ${fmtShortDate(nextRes.start)}` : 'Reserved';
    if (a.rentalStatus === 'in_transit') return `In transit to ${b.name}`;
    return 'In shop';
  })();

  const delivery: { value: string; tone: string } = (() => {
    if (!committable) return { value: a.readiness === 'oos' ? 'No – out of service' : 'Not until approved', tone: 'red' };
    if (a.rentalStatus === 'available') return { value: 'Yes', tone: 'green' };
    if (a.rentalStatus === 'on_rent' && a.expectedReturn)
      return { value: `After return · ${fmtShortDate(new Date(new Date(a.expectedReturn).getTime() + 86_400_000).toISOString())}`, tone: 'amber' };
    if (a.rentalStatus === 'in_transit') return { value: 'On arrival', tone: 'amber' };
    if (a.rentalStatus === 'reserved') return { value: 'Committed to reservation', tone: 'amber' };
    return { value: 'No', tone: 'red' };
  })();

  return (
    <>
      <Link to="/assets" className="back">
        <ChevronLeft size={14} /> Assets
      </Link>
      <PageHeader
        title={
          <span className="title-row">
            <span className="mono">{a.assetNo}</span>
            <span className="title-sub">{a.type}</span>
          </span>
        }
        meta={
          <span className="meta-row">
            <span>
              {a.year} {a.make} {a.model}
            </span>
            <span>S/N {a.serial}</span>
            <span>{category.get(a.categoryId)?.name}</span>
            <span>
              Updated {timeAgo(a.dataUpdatedAt)} <Freshness level={freshness(a.dataUpdatedAt)} />
            </span>
          </span>
        }
        actions={
          <>
            <button className="btn" onClick={() => setModal('note')}>
              <MessageSquarePlus size={14} /> Add note
            </button>
            <button className="btn" onClick={() => setModal('exception')}>
              <Flag size={14} /> Report exception
            </button>
            {(a.rentalStatus === 'available' || a.rentalStatus === 'reserved') && (
              <button className="btn" onClick={() => setModal('checkout')} disabled={a.readiness === 'oos' || a.readiness === 'review'}>
                <LogOut size={14} /> Check out
              </button>
            )}
            {a.rentalStatus === 'on_rent' && (
              <button className="btn" onClick={() => setModal('checkin')}>
                <LogIn size={14} /> Check in
              </button>
            )}
            <button className="btn primary" onClick={() => setModal('readiness')}>
              <ShieldCheck size={14} /> Update readiness
            </button>
          </>
        }
      />

      <div className="page-tools">
        <button className="btn ghost" onClick={() => setModal('reserve')} disabled={a.readiness === 'oos'}>
          <CalendarPlus size={14} /> Reserve
        </button>
        <button className="btn ghost" onClick={() => setModal('inspection')}>
          <ClipboardCheck size={14} /> Record inspection
        </button>
        <button className="btn ghost" onClick={() => setModal('service')}>
          <Wrench size={14} /> Record service
        </button>
        <button className="btn ghost" onClick={() => setModal('edit')}>
          <Pencil size={14} /> Edit asset
        </button>
        <FlagButton type="asset" id={a.id} label={a.assetNo} />
      </div>

      <FlagPanel type="asset" id={a.id} label={a.assetNo} />

      {openExs.length > 0 && (
        <div className="banner banner-amber">
          <Flag size={14} />
          <span>
            {openExs.length === 1 ? 'An open exception affects this asset' : `${openExs.length} open exceptions affect this asset`}:{' '}
            {openExs.map((e, i) => (
              <span key={e.id}>
                {i > 0 && ', '}
                <Link to={`/exceptions/${e.id}`}>
                  {e.ref} {exceptionTypeMeta[e.type].label.toLowerCase()}
                </Link>
              </span>
            ))}
          </span>
        </div>
      )}

      <div className="facts">
        <Fact label="Where is it?" value={a.location} sub={`${b.name} branch${a.homeBranchId !== a.branchId ? ` · Home: ${home.name}` : ''}`} />
        <Fact label="Is it available?" value={availability} sub={<RentalPill value={a.rentalStatus} />} />
        <Fact
          label="Is it rental ready?"
          value={<ReadinessPill value={a.readiness} />}
          sub={a.readinessNote ?? readinessMeta[a.readiness].commit}
          tone={readinessMeta[a.readiness].tone}
        />
        <Fact
          label="Who is using it?"
          value={cust ? <Link to={`/customers/${cust.id}`}>{cust.name}</Link> : 'No active rental'}
          sub={cust ? `${a.rentalNo} · ${cust.contact} · ${cust.phone}` : nextRes ? `Next: ${customer.get(nextRes.customerId)?.name}` : '—'}
        />
        <Fact
          label="When is it returning?"
          value={a.expectedReturn ? fmtDate(a.expectedReturn) : '—'}
          sub={a.expectedReturn ? relativeDays(a.expectedReturn) : 'Not on rent'}
          tone={a.expectedReturn && daysFromNow(a.expectedReturn) < 0 ? 'red' : undefined}
        />
        <Fact
          label="Maintenance concerns?"
          value={a.readiness === 'ready' ? 'None reported' : readinessMeta[a.readiness].short}
          sub={`Inspection ${inspDays < 0 ? 'overdue' : `due ${fmtShortDate(a.inspectionDue)}`} · Service in ${fmtNumber(Math.max(serviceIn, 0))} hrs`}
          tone={a.readiness === 'ready' ? undefined : readinessMeta[a.readiness].tone}
        />
        <Fact
          label="Can it be delivered?"
          value={delivery.value}
          sub={a.transferEligible ? 'Eligible for branch transfer' : 'Not transfer eligible'}
          tone={delivery.tone}
        />
        <Fact label="Who is responsible?" value={`${b.name} (${b.code})`} sub={b.phone} />
      </div>

      <div className="tabs">
        {(
          [
            ['overview', 'Details'],
            ['rentals', `Rentals (${(rentalsByAsset.get(a.id) ?? []).length})`],
            ['inspections', `Inspections (${a.inspections.length})`],
            ['service', `Service history (${a.services.length})`],
            ['activity', `Activity (${a.activity.length})`],
          ] as [Tab, string][]
        ).map(([k, l]) => (
          <button key={k} className={tab === k ? 'tab on' : 'tab'} onClick={() => setTab(k)}>
            {l}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid-2 wide-left">
          <div className="col">
            <Card title="Upcoming reservations" flush>
              {a.reservations.length === 0 ? (
                <div className="empty">No upcoming reservations.</div>
              ) : (
                <table className="table compact">
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Jobsite</th>
                      <th>Start</th>
                      <th>End</th>
                    </tr>
                  </thead>
                  <tbody>
                    {a.reservations.map((r) => (
                      <tr key={r.id}>
                        <td>{customer.get(r.customerId)?.name}</td>
                        <td className="muted">{r.jobsite}</td>
                        <td className="nowrap">{fmtShortDate(r.start)}</td>
                        <td className="nowrap">{fmtShortDate(r.end)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
            <Card title="Exceptions" flush>
              {exs.length === 0 ? (
                <div className="empty">No exceptions recorded.</div>
              ) : (
                <table className="table compact">
                  <tbody>
                    {exs.map((e) => (
                      <tr key={e.id} className="clickable" onClick={() => nav(`/exceptions/${e.id}`)}>
                        <td className="mono muted">{e.ref}</td>
                        <td>{exceptionTypeMeta[e.type].label}</td>
                        <td>
                          <PriorityTag value={e.priority} />
                        </td>
                        <td>
                          <ExStatusPill value={e.status} />
                        </td>
                        <td className="muted nowrap">{fmtShortDate(e.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </div>
          <div className="col">
            <Card title="Asset record">
              <KV
                items={[
                  ['Asset #', <span className="mono">{a.assetNo}</span>],
                  ['Serial #', <span className="mono">{a.serial}</span>],
                  ['Make / model', `${a.make} ${a.model}`],
                  ['Year', a.year],
                  ['Category', category.get(a.categoryId)?.name],
                  ['Equipment type', a.type],
                  ['Home branch', home.name],
                  ['Current branch', b.name],
                  ['Hour meter', `${fmtNumber(a.hours)} hrs`],
                  ['Next service', `${fmtNumber(a.nextServiceHours)} hrs`],
                  ['Last inspection', fmtDate(a.lastInspection)],
                  ['Inspection due', <span className={inspDays < 0 ? 't-red' : inspDays <= 14 ? 't-amber' : ''}>{fmtDate(a.inspectionDue)}</span>],
                ]}
              />
            </Card>
            <Card title="Transfer">
              <label className="switch-row">
                <input
                  type="checkbox"
                  checked={a.transferEligible}
                  disabled={a.readiness === 'oos'}
                  onChange={(e) => dispatch({ type: 'setTransferEligible', assetId: a.id, value: e.target.checked })}
                />
                <span>
                  <span className="strong">Eligible for transfer</span>
                  <span className="muted block">
                    {a.readiness === 'oos' ? 'Out-of-service assets cannot be transferred.' : 'Other branches can request this asset.'}
                  </span>
                </span>
              </label>
            </Card>
          </div>
        </div>
      )}

      {tab === 'inspections' && (
        <Card flush>
          <table className="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Result</th>
                <th>Inspector</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {a.inspections.map((i) => (
                <tr key={i.id}>
                  <td className="nowrap">{fmtDate(i.date)}</td>
                  <td>{i.kind}</td>
                  <td>
                    {i.result === 'pass' ? (
                      <Pill tone="green">Pass</Pill>
                    ) : i.result === 'pass_notes' ? (
                      <Pill tone="amber">Pass with notes</Pill>
                    ) : (
                      <Pill tone="red">Fail</Pill>
                    )}
                  </td>
                  <td>{i.by}</td>
                  <td className="muted">{i.notes ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'service' && (
        <Card flush>
          <table className="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Work order</th>
                <th>Description</th>
                <th className="num">Hours</th>
                <th>Technician</th>
              </tr>
            </thead>
            <tbody>
              {a.services.map((s) => (
                <tr key={s.id}>
                  <td className="nowrap">{fmtDate(s.date)}</td>
                  <td className="mono">{s.workOrder}</td>
                  <td>{s.description}</td>
                  <td className="num">{fmtNumber(s.hours)}</td>
                  <td>{s.by}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'rentals' && (
        <Card flush>
          <table className="table">
            <thead>
              <tr>
                <th>Contract</th>
                <th>Customer</th>
                <th>Jobsite</th>
                <th>Out</th>
                <th>Due / back</th>
                <th>Lifecycle</th>
              </tr>
            </thead>
            <tbody>
              {(rentalsByAsset.get(a.id) ?? []).map((r) => (
                <tr key={r.id} className="clickable" onClick={() => setOpenRental(r.id)}>
                  <td className="mono">{r.rentalNo}</td>
                  <td>{customer.get(r.customerId)?.name}</td>
                  <td className="muted">{r.jobsite}</td>
                  <td className="nowrap">{fmtShortDate(r.start)}</td>
                  <td className="nowrap">{fmtShortDate(r.returnedAt ?? r.end)}</td>
                  <td>
                    <LifecycleBar rental={r} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {openRental && state.rentals.find((r) => r.id === openRental) && (
        <RentalDrawer rental={state.rentals.find((r) => r.id === openRental)!} onClose={() => setOpenRental(null)} floating />
      )}

      {tab === 'activity' && (
        <Card>
          <ul className="timeline">
            {a.activity.map((ev) => (
              <li key={ev.id}>
                <div className="tl-head">
                  <span className="strong">{ev.action}</span>
                  <span className="muted">
                    <Who id={ev.userId} /> · {fmtDateTime(ev.at)}
                  </span>
                </div>
                {ev.detail && <div className="tl-body">{ev.detail}</div>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {modal === 'readiness' && <ReadinessModal asset={a} onClose={() => setModal(null)} />}
      {modal === 'exception' && <ExceptionModal asset={a} onClose={() => setModal(null)} onCreated={(exId) => nav(`/exceptions/${exId}`)} />}
      {modal === 'checkout' && <CheckOutModal asset={a} onClose={() => setModal(null)} />}
      {modal === 'reserve' && <ReserveModal asset={a} onClose={() => setModal(null)} />}
      {modal === 'edit' && <EditAssetModal asset={a} onClose={() => setModal(null)} />}
      {modal === 'inspection' && <InspectionModal asset={a} onClose={() => setModal(null)} />}
      {modal === 'service' && <ServiceModal asset={a} onClose={() => setModal(null)} />}
      {modal === 'checkin' && <CheckInModal asset={a} onClose={() => setModal(null)} />}
      {modal === 'note' && <NoteModal asset={a} onClose={() => setModal(null)} />}
    </>
  );
}

function Fact({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: string }) {
  return (
    <div className={tone ? `fact fact-${tone}` : 'fact'}>
      <div className="fact-label">{label}</div>
      <div className="fact-value">{value}</div>
      {sub && <div className="fact-sub">{sub}</div>}
    </div>
  );
}
