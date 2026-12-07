import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CalendarClock, CalendarX, LogIn, LogOut, X } from 'lucide-react';
import { useLookups, useStore } from '../data/store';
import type { Rental } from '../data/types';
import { contractStatusMeta, incidentTypeMeta } from '../lib/meta';
import { fmtDate, fmtMoney } from '../lib/format';
import { contractDays, contractValue, isOverdue } from '../lib/rentals';
import { LifecycleSteps } from './Lifecycle';
import { IncidentModal } from './CrmModals';
import { CheckInModal, CheckOutModal } from './RentalModals';
import { CancelBookingModal, ChangeDatesModal } from './BookingModals';
import { Pill, ReadinessPill } from './ui';
import { FlagButton, FlagMark, FlagPanel } from './Flag';

export function RentalDrawer({ rental: r, onClose, floating }: { rental: Rental; onClose: () => void; floating?: boolean }) {
  const { state } = useStore();
  const { asset, customer, branch } = useLookups();
  const [modal, setModal] = useState<null | 'incident' | 'checkout' | 'checkin' | 'dates' | 'cancel'>(null);
  const a = asset.get(r.assetId)!;
  const c = customer.get(r.customerId)!;
  const incidents = state.incidents.filter((i) => i.rentalId === r.id);
  const overdue = isOverdue(r);
  const canGo = (a.rentalStatus === 'available' || a.rentalStatus === 'reserved') && (a.readiness === 'ready' || a.readiness === 'advisory');

  return (
    <>
      {floating && <div className="drawer-scrim" onClick={onClose} />}
      <aside className={floating ? 'drawer floating' : 'drawer'} aria-label={`Contract ${r.rentalNo}`}>
        <header className="drawer-head">
          <div className="drawer-title">
            <span className="mono strong">{r.rentalNo}</span>
            <span className="drawer-sub">{c.name}</span>
          </div>
          <button className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <X size={16} />
          </button>
        </header>
        <div className="drawer-body">
          <div className="drawer-status">
            <Pill tone="slate" dot={false}>
              {contractStatusMeta[r.status].label}
            </Pill>
            {overdue && <Pill tone="red">Overdue</Pill>}
          </div>

          <FlagPanel type="rental" id={r.id} label={r.rentalNo} compact />

          <div className="drawer-actions">
            {r.status === 'reserved' && (
              <button
                className="btn primary"
                onClick={() => setModal('checkout')}
                disabled={!canGo}
                title={canGo ? 'Hand the unit to the customer now' : 'The unit must be on the yard and rental ready'}
              >
                <LogOut size={14} /> Check out
              </button>
            )}
            {r.status === 'active' && (
              <button className="btn primary" onClick={() => setModal('checkin')}>
                <LogIn size={14} /> Check in
              </button>
            )}
            {(r.status === 'reserved' || r.status === 'active') && (
              <button className="btn" onClick={() => setModal('dates')}>
                <CalendarClock size={14} /> {r.status === 'active' ? 'Extend' : 'Change dates'}
              </button>
            )}
            {r.status === 'reserved' && (
              <button className="btn" onClick={() => setModal('cancel')}>
                <CalendarX size={14} /> Cancel booking
              </button>
            )}
            <button className="btn" onClick={() => setModal('incident')}>
              <AlertCircle size={14} /> Report incident
            </button>
            <FlagButton type="rental" id={r.id} label={r.rentalNo} />
          </div>

          <section className="drawer-section">
            <h3>Contract</h3>
            <dl className="props">
              <dt>Customer</dt>
              <dd>
                <Link to={`/customers/${c.id}`}>{c.name}</Link>
                <FlagMark type="customer" id={c.id} /> <span className="mono muted">{c.accountNo}</span>
              </dd>
              <dt>Asset</dt>
              <dd>
                <Link to={`/assets?asset=${a.id}`} className="mono">
                  {a.assetNo}
                </Link>{' '}
                {a.type}
              </dd>
              <dt>Current state</dt>
              <dd>
                <ReadinessPill value={a.readiness} short />
              </dd>
              <dt>Branch</dt>
              <dd>{branch.get(r.branchId)?.name}</dd>
              <dt>Jobsite</dt>
              <dd>{r.jobsite}</dd>
              <dt>PO</dt>
              <dd className="mono">{r.poNumber ?? <span className="muted">None</span>}</dd>
              <dt>Dates</dt>
              <dd>
                {fmtDate(r.start)} to {fmtDate(r.end)}
              </dd>
              <dt>Rate</dt>
              <dd>
                <span className="mono">{fmtMoney(r.dailyRate)}</span> <span className="muted">per day</span>
              </dd>
              <dt>Value</dt>
              <dd>
                <span className="mono">{fmtMoney(contractValue(r))}</span>{' '}
                <span className="muted">
                  {contractDays(r)} {contractDays(r) === 1 ? 'day' : 'days'}
                </span>
              </dd>
            </dl>
          </section>

          <section className="drawer-section">
            <h3>Lifecycle</h3>
            <LifecycleSteps rental={r} />
          </section>

          {incidents.length > 0 && (
            <section className="drawer-section">
              <h3>Incidents</h3>
              <ul className="drawer-list">
                {incidents.map((i) => (
                  <li key={i.id}>
                    <span>
                      <span className="mono">{i.ref}</span> {incidentTypeMeta[i.type].label}
                    </span>
                    <Pill tone={i.status === 'open' ? 'red' : 'green'}>{i.status === 'open' ? 'Open' : 'Closed'}</Pill>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </aside>
      {modal === 'incident' && <IncidentModal customer={c} rentalId={r.id} onClose={() => setModal(null)} />}
      {modal === 'checkout' && <CheckOutModal asset={a} reservation={r.status === 'reserved' ? r : undefined} onClose={() => setModal(null)} />}
      {modal === 'checkin' && <CheckInModal asset={a} onClose={() => setModal(null)} />}
      {modal === 'dates' && <ChangeDatesModal rental={r} onClose={() => setModal(null)} />}
      {modal === 'cancel' && <CancelBookingModal rental={r} onClose={() => setModal(null)} />}
    </>
  );
}
