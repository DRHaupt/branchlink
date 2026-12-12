import { useEffect, useRef, useState } from 'react';
import { Who } from './Who';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeftRight, CalendarPlus, ClipboardCheck, ExternalLink, Flag, LogIn, LogOut, Pencil, ShieldCheck, Wrench, X } from 'lucide-react';
import { useLookups, useStore } from '../data/store';
import { FlagButton, FlagPanel } from './Flag';
import type { Asset } from '../data/types';
import { exceptionTypeMeta, readinessMeta } from '../lib/meta';
import { daysFromNow, fmtDate, fmtDateTime, fmtNumber, fmtShortDate, relativeDays } from '../lib/format';
import { ExStatusPill, ReadinessPill, RentalPill } from './ui';
import { ReadinessModal } from './ReadinessModal';
import { ExceptionModal } from './ExceptionModal';
import { TransferModal } from './TransferModal';
import { CheckInModal, CheckOutModal } from './RentalModals';
import { EditAssetModal, InspectionModal, ServiceModal } from './AssetModals';
import { ReserveModal } from './BookingModals';

export function AssetDrawer({ asset: a, onClose }: { asset: Asset; onClose: () => void }) {
  const { state } = useStore();
  const { branch, customer, category, rentalsByAsset } = useLookups();
  const nav = useNavigate();
  const [modal, setModal] = useState<null | 'readiness' | 'exception' | 'transfer' | 'checkout' | 'checkin' | 'reserve' | 'edit' | 'inspection' | 'service'>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [a.id]);

  const b = branch.get(a.branchId)!;
  const cust = a.customerId ? customer.get(a.customerId) : undefined;
  const exs = state.exceptions.filter((e) => e.assetId === a.id && e.status !== 'resolved');
  const insp = daysFromNow(a.inspectionDue);
  const serviceIn = a.nextServiceHours - a.hours;
  const nextRes = a.reservations[0];
  const history = rentalsByAsset.get(a.id) ?? [];
  const activeRental = history.find((r) => r.status === 'active');
  const pastRentals = history.filter((r) => r.status === 'returned').slice(0, 4);

  return (
    <aside className="drawer" aria-label={`Asset ${a.assetNo}`}>
      <header className="drawer-head">
        <div className="drawer-title">
          <span className="mono strong">{a.assetNo}</span>
          <span className="drawer-sub">{a.type}</span>
        </div>
        <Link to={`/assets/${a.id}`} className="icon-btn" title="Open full record" aria-label="Open full record">
          <ExternalLink size={15} />
        </Link>
        <button className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
          <X size={16} />
        </button>
      </header>

      <div className="drawer-body" ref={bodyRef}>
        <div className="drawer-status">
          <ReadinessPill value={a.readiness} />
          <RentalPill value={a.rentalStatus} />
        </div>
        <p className="drawer-note">{a.readinessNote ?? readinessMeta[a.readiness].commit}</p>
        <FlagPanel type="asset" id={a.id} label={a.assetNo} compact />

        <div className="drawer-actions">
          {(a.rentalStatus === 'available' || a.rentalStatus === 'reserved') && (
            <button className="btn primary" onClick={() => setModal('checkout')} disabled={a.readiness === 'oos' || a.readiness === 'review'} title={a.readiness === 'oos' || a.readiness === 'review' ? 'Needs to be rental ready first' : 'Rent this unit out'}>
              <LogOut size={14} /> Check out
            </button>
          )}
          {a.rentalStatus === 'on_rent' && (
            <button className="btn primary" onClick={() => setModal('checkin')}>
              <LogIn size={14} /> Check in
            </button>
          )}
          <button className={a.rentalStatus === 'available' || a.rentalStatus === 'reserved' || a.rentalStatus === 'on_rent' ? 'btn' : 'btn primary'} onClick={() => setModal('readiness')}>
            <ShieldCheck size={14} /> Update readiness
          </button>
          <button className="btn" onClick={() => setModal('exception')}>
            <Flag size={14} /> Report exception
          </button>
          {a.transferEligible && a.rentalStatus === 'available' && (
            <button className="btn" onClick={() => setModal('transfer')} title="Request transfer">
              <ArrowLeftRight size={14} /> Transfer
            </button>
          )}
        </div>
        <div className="drawer-tools">
          <button className="btn ghost" onClick={() => setModal('reserve')} disabled={a.readiness === 'oos'} title={a.readiness === 'oos' ? 'Out of service units cannot be booked' : 'Book this unit for a future date'}>
            <CalendarPlus size={14} /> Reserve
          </button>
          <button className="btn ghost" onClick={() => setModal('inspection')}>
            <ClipboardCheck size={14} /> Inspection
          </button>
          <button className="btn ghost" onClick={() => setModal('service')}>
            <Wrench size={14} /> Service
          </button>
          <button className="btn ghost" onClick={() => setModal('edit')}>
            <Pencil size={14} /> Edit
          </button>
          <FlagButton type="asset" id={a.id} label={a.assetNo} />
        </div>

        <section className="drawer-section">
          <h3>Location</h3>
          <dl className="props">
            <dt>Branch</dt>
            <dd>
              {b.name} <span className="mono muted">{b.code}</span>
            </dd>
            <dt>{a.bay ? 'Bay' : 'Site'}</dt>
            <dd>{a.bay ? <span className="mono">{a.bay}</span> : a.location}</dd>
            {a.homeBranchId !== a.branchId && (
              <>
                <dt>Home branch</dt>
                <dd>{branch.get(a.homeBranchId)?.name}</dd>
              </>
            )}
            <dt>Transfer</dt>
            <dd>{a.transferEligible ? 'Eligible' : <span className="muted">Not eligible</span>}</dd>
          </dl>
        </section>

        <section className="drawer-section">
          <h3>Rental</h3>
          <dl className="props">
            <dt>Customer</dt>
            <dd>{cust ? <Link to={`/customers/${cust.id}`}>{cust.name}</Link> : <span className="muted">None</span>}</dd>
            {cust && (
              <>
                <dt>Contract</dt>
                <dd className="mono">{activeRental ? <Link to={`/rentals?contract=${activeRental.id}`}>{a.rentalNo}</Link> : a.rentalNo}</dd>
                <dt>Contact</dt>
                <dd>
                  {cust.contact}, <span className="mono">{cust.phone}</span>
                </dd>
              </>
            )}
            <dt>Returns</dt>
            <dd className={a.expectedReturn && daysFromNow(a.expectedReturn) < 0 ? 't-red' : undefined}>
              {a.expectedReturn ? `${fmtDate(a.expectedReturn)} (${relativeDays(a.expectedReturn).toLowerCase()})` : <span className="muted">Not on rent</span>}
            </dd>
            <dt>Next booking</dt>
            <dd>
              {nextRes ? (
                <>
                  {fmtShortDate(nextRes.start)} to {fmtShortDate(nextRes.end)}, {customer.get(nextRes.customerId)?.name}
                </>
              ) : (
                <span className="muted">None</span>
              )}
            </dd>
          </dl>
        </section>

        <section className="drawer-section">
          <h3>Maintenance</h3>
          <dl className="props">
            <dt>Inspection due</dt>
            <dd className={insp < 0 ? 't-red' : insp <= 14 ? 't-amber' : undefined}>{fmtDate(a.inspectionDue)}</dd>
            <dt>Hour meter</dt>
            <dd className="mono">{fmtNumber(a.hours)} h</dd>
            <dt>Service due</dt>
            <dd>
              <span className="mono">{fmtNumber(a.nextServiceHours)} h</span>{' '}
              <span className={serviceIn <= 50 ? 't-amber' : 'muted'}>in {fmtNumber(Math.max(serviceIn, 0))} h</span>
            </dd>
            <dt>Last service</dt>
            <dd>{a.services[0] ? `${fmtShortDate(a.services[0].date)}, ${a.services[0].description}` : '–'}</dd>
          </dl>
        </section>

        <section className="drawer-section">
          <h3>Record</h3>
          <dl className="props">
            <dt>Serial</dt>
            <dd className="mono">{a.serial}</dd>
            <dt>Make, model</dt>
            <dd>
              {a.year} {a.make} {a.model}
            </dd>
            <dt>Category</dt>
            <dd>{category.get(a.categoryId)?.name}</dd>
          </dl>
        </section>

        {exs.length > 0 && (
          <section className="drawer-section">
            <h3>Open exceptions</h3>
            <ul className="drawer-list">
              {exs.map((e) => (
                <li key={e.id}>
                  <Link to={`/exceptions/${e.id}`}>
                    <span className="mono">{e.ref}</span> {exceptionTypeMeta[e.type].label}
                  </Link>
                  <ExStatusPill value={e.status} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {pastRentals.length > 0 && (
          <section className="drawer-section">
            <h3>Rental history</h3>
            <ul className="drawer-list">
              {pastRentals.map((r) => (
                <li key={r.id}>
                  <span className="ellipsis" style={{ maxWidth: 260 }}>
                    <Link to={`/rentals?view=all&contract=${r.id}`} className="mono">
                      {r.rentalNo}
                    </Link>{' '}
                    {customer.get(r.customerId)?.name}
                  </span>
                  <span className="muted small nowrap">
                    {fmtShortDate(r.start)} to {fmtShortDate(r.returnedAt)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="drawer-section">
          <h3>Recent activity</h3>
          <ul className="activity">
            {a.activity.slice(0, 4).map((ev) => (
              <li key={ev.id}>
                <span>{ev.action}</span>
                {ev.detail && <span className="muted"> – {ev.detail}</span>}
                <div className="activity-meta">
                  <Who id={ev.userId} />, {fmtDateTime(ev.at)}
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {modal === 'readiness' && <ReadinessModal asset={a} onClose={() => setModal(null)} />}
      {modal === 'checkout' && <CheckOutModal asset={a} onClose={() => setModal(null)} />}
      {modal === 'reserve' && <ReserveModal asset={a} onClose={() => setModal(null)} />}
      {modal === 'edit' && <EditAssetModal asset={a} onClose={() => setModal(null)} />}
      {modal === 'inspection' && <InspectionModal asset={a} onClose={() => setModal(null)} />}
      {modal === 'service' && <ServiceModal asset={a} onClose={() => setModal(null)} />}
      {modal === 'checkin' && <CheckInModal asset={a} onClose={() => setModal(null)} />}
      {modal === 'transfer' && <TransferModal asset={a} onClose={() => setModal(null)} onCreated={(id) => nav(`/transfers?transfer=${id}`)} />}
      {modal === 'exception' && <ExceptionModal asset={a} onClose={() => setModal(null)} onCreated={(id) => nav(`/exceptions/${id}`)} />}
    </aside>
  );
}
