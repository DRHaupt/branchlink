import { useDeferredValue, useMemo, useState } from 'react';
import { Who } from '../components/Who';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Search, X } from 'lucide-react';
import { useLookups, useStore } from '../data/store';
import { Field, Modal, Pill, ReadinessPill } from '../components/ui';
import type { Transfer, TransferStatus } from '../data/types';
import { fmtDateTime, fmtShortDate, timeAgo } from '../lib/format';
import { haulDays, haulKm } from '../lib/geo';
import { useRowNav } from '../lib/useRowNav';
import { FlagButton, FlagMark, FlagPanel } from '../components/Flag';
import type { Tone } from '../lib/meta';

type ViewKey = 'pending' | 'approved' | 'in_transit' | 'flagged' | 'received' | 'all';
const DAY = 86_400_000;

export const transferStatusMeta: Record<TransferStatus, { label: string; tone: Tone }> = {
  requested: { label: 'Awaiting approval', tone: 'amber' },
  approved: { label: 'Approved', tone: 'slate' },
  rejected: { label: 'Rejected', tone: 'red' },
  in_transit: { label: 'In transit', tone: 'slate' },
  received: { label: 'Received', tone: 'green' },
  cancelled: { label: 'Cancelled', tone: 'slate' },
};

const views: { key: ViewKey; label: string; test: (t: Transfer, flagged: Set<string>) => boolean }[] = [
  { key: 'pending', label: 'Awaiting approval', test: (t) => t.status === 'requested' },
  { key: 'approved', label: 'Approved, not departed', test: (t) => t.status === 'approved' },
  { key: 'in_transit', label: 'In transit', test: (t) => t.status === 'in_transit' },
  { key: 'flagged', label: 'Flagged', test: (t, flagged) => flagged.has(t.id) },
  { key: 'received', label: 'Received', test: (t) => t.status === 'received' },
  { key: 'all', label: 'All transfers', test: () => true },
];

export function Transfers() {
  const { state } = useStore();
  const { asset, branch, user } = useLookups();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const dq = useDeferredValue(q);
  const openId = params.get('transfer');
  const open = openId ? state.transfers.find((t) => t.id === openId) : undefined;
  const view = (params.get('view') as ViewKey) || (open && open.status !== 'requested' ? 'all' : 'pending');
  const fBranch = params.get('branch') ?? '';

  const set = (patch: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) {
          if (v) p.set(k, v);
          else p.delete(k);
        }
        return p;
      },
      { replace: true },
    );

  const base = useMemo(() => {
    const s = dq.trim().toLowerCase();
    return state.transfers.filter((t) => {
      if (fBranch && t.fromBranchId !== fBranch && t.toBranchId !== fBranch) return false;
      if (s) {
        const a = asset.get(t.assetId);
        if (!`${t.ref} ${a?.assetNo ?? ''} ${a?.type ?? ''} ${t.reason}`.toLowerCase().includes(s)) return false;
      }
      return true;
    });
  }, [state.transfers, dq, fBranch, asset]);

  const flagged = useMemo(() => new Set((state.flags ?? []).filter((f) => f.active && f.targetType === 'transfer').map((f) => f.targetId)), [state.flags]);

  const counts = useMemo(() => {
    const c = {} as Record<ViewKey, number>;
    for (const v of views) c[v.key] = base.filter((t) => v.test(t, flagged)).length;
    return c;
  }, [base, flagged]);

  const rows = useMemo(() => {
    const test = views.find((v) => v.key === view)!.test;
    return base.filter((t) => test(t, flagged)).sort((x, y) => (view === 'received' || view === 'all' ? y.requestedAt.localeCompare(x.requestedAt) : x.neededBy.localeCompare(y.neededBy)));
  }, [base, view, flagged]);

  const { cursor, setCursor, ref } = useRowNav(rows.length, (i) => rows[i] && set({ transfer: rows[i].id }), {
    onEscape: () => set({ transfer: null }),
    onMove: (i) => openId && rows[i] && set({ transfer: rows[i].id }),
  });

  return (
    <div className={open ? 'workspace has-drawer' : 'workspace'}>
      <div className="ws-head">
        <h1>Transfers</h1>
      </div>
      <div className="viewtabs" role="tablist">
        {views.map((v) => (
          <button key={v.key} role="tab" aria-selected={view === v.key} className={view === v.key ? 'viewtab on' : 'viewtab'} onClick={() => set({ view: v.key, transfer: null })}>
            {v.label}
            <span className="viewtab-count">{counts[v.key]}</span>
          </button>
        ))}
      </div>
      <div className="toolbar">
        <div className="input-icon">
          <Search size={14} />
          <input className="input" placeholder="Filter by transfer #, asset, reason" value={q} onChange={(e) => set({ q: e.target.value || null })} />
        </div>
        <select className="select" value={fBranch} onChange={(e) => set({ branch: e.target.value || null })} aria-label="Branch">
          <option value="">All branches</option>
          {state.branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        {(q || fBranch) && (
          <button className="btn ghost" onClick={() => set({ q: null, branch: null })}>
            <X size={14} /> Clear filters
          </button>
        )}
        <span className="toolbar-count">Request a transfer from an asset or from Availability</span>
      </div>
      <div className="ws-body">
        <div className="grid-wrap" ref={ref}>
          <table className="grid">
            <thead>
              <tr>
                <th>Transfer</th>
                <th>Asset</th>
                <th>Route</th>
                <th className="num">Haul</th>
                <th>Needed by</th>
                <th>Requested by</th>
                <th>Status</th>
                <th className="num">Updated</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t, i) => {
                const a = asset.get(t.assetId)!;
                const late = t.status === 'in_transit' && t.eta && new Date(t.eta).getTime() < Date.now();
                const needSoon = (t.status === 'requested' || t.status === 'approved') && new Date(t.neededBy).getTime() < Date.now() + 2 * DAY;
                return (
                  <tr
                    key={t.id}
                    data-row={i}
                    className={['row', i === cursor ? 'is-active' : '', t.id === openId ? 'is-selected' : ''].join(' ')}
                    onClick={() => {
                      setCursor(i);
                      set({ transfer: t.id });
                    }}
                  >
                    <td className="mono strong nowrap">
                      {t.ref}
                      <FlagMark type="transfer" id={t.id} />
                    </td>
                    <td className="cell-equip">
                      <span className="mono">{a.assetNo}</span>
                      <span className="sub">{a.type}</span>
                    </td>
                    <td className="nowrap">
                      <span className="route">
                        {branch.get(t.fromBranchId)?.name} <ArrowRight size={12} /> {branch.get(t.toBranchId)?.name}
                      </span>
                    </td>
                    <td className="num mono">{haulKm(t.fromBranchId, t.toBranchId)} km</td>
                    <td className={needSoon ? 'nowrap t-red' : 'nowrap'}>{fmtShortDate(t.neededBy)}</td>
                    <td>{user.get(t.requestedBy)?.name}</td>
                    <td>
                      <Pill tone={late ? 'red' : transferStatusMeta[t.status].tone}>{late ? 'Past ETA' : transferStatusMeta[t.status].label}</Pill>
                    </td>
                    <td className="num muted">{timeAgo(t.events[t.events.length - 1].at)}</td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="empty">
                    Nothing in this view.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {open && <TransferDrawer transfer={open} onClose={() => set({ transfer: null })} />}
      </div>
      <div className="kbd-hint">
        <kbd>↑</kbd>
        <kbd>↓</kbd> move <kbd>↵</kbd> open <kbd>Esc</kbd> close
      </div>
    </div>
  );
}

function TransferDrawer({ transfer: t, onClose }: { transfer: Transfer; onClose: () => void }) {
  const { dispatch } = useStore();
  const { asset, branch, rental, customer } = useLookups();
  const [modal, setModal] = useState<null | 'depart' | 'reject'>(null);
  const a = asset.get(t.assetId)!;
  const r = t.rentalId ? rental.get(t.rentalId) : undefined;
  const days = haulDays(t.fromBranchId, t.toBranchId);
  // Branch ownership: the sending branch is responsible until the unit is received.
  const owner = t.status === 'received' ? t.toBranchId : t.fromBranchId;

  return (
    <aside className="drawer" aria-label={`Transfer ${t.ref}`}>
      <header className="drawer-head">
        <div className="drawer-title">
          <span className="mono strong">{t.ref}</span>
          <span className="drawer-sub">
            {a.assetNo} {a.type}
          </span>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <X size={16} />
        </button>
      </header>
      <div className="drawer-body">
        <div className="drawer-status">
          <Pill tone={transferStatusMeta[t.status].tone}>{transferStatusMeta[t.status].label}</Pill>
          <ReadinessPill value={a.readiness} short />
        </div>

        <FlagPanel type="transfer" id={t.id} label={t.ref} compact />

        <div className="drawer-actions">
          {t.status === 'requested' && (
            <>
              <button className="btn primary" onClick={() => dispatch({ type: 'transferAction', id: t.id, action: 'approve' })}>
                Approve
              </button>
              <button className="btn" onClick={() => setModal('reject')}>
                Reject
              </button>
            </>
          )}
          {t.status === 'approved' && (
            <button className="btn primary" onClick={() => setModal('depart')}>
              Mark departed
            </button>
          )}
          {t.status === 'in_transit' && (
            <button className="btn primary" onClick={() => dispatch({ type: 'transferAction', id: t.id, action: 'receive' })}>
              Mark received at {branch.get(t.toBranchId)?.name}
            </button>
          )}
          {(t.status === 'requested' || t.status === 'approved') && (
            <button className="btn ghost" onClick={() => dispatch({ type: 'transferAction', id: t.id, action: 'cancel' })}>
              Cancel request
            </button>
          )}
          <FlagButton type="transfer" id={t.id} label={t.ref} />
        </div>

        <section className="drawer-section">
          <h3>Move</h3>
          <dl className="props">
            <dt>From</dt>
            <dd>{branch.get(t.fromBranchId)?.name}</dd>
            <dt>To</dt>
            <dd>{branch.get(t.toBranchId)?.name}</dd>
            <dt>Haul</dt>
            <dd>
              <span className="mono">{haulKm(t.fromBranchId, t.toBranchId)} km</span>, about {days} {days === 1 ? 'day' : 'days'}
            </dd>
            <dt>Responsible</dt>
            <dd>
              {branch.get(owner)?.name} <span className="muted">{t.status === 'received' ? 'since receipt' : 'until received'}</span>
            </dd>
            <dt>Needed by</dt>
            <dd>{fmtShortDate(t.neededBy)}</dd>
            {t.driver && (
              <>
                <dt>Driver</dt>
                <dd>{t.driver}</dd>
              </>
            )}
            {t.eta && (
              <>
                <dt>ETA</dt>
                <dd className={t.status === 'in_transit' && new Date(t.eta).getTime() < Date.now() ? 't-red' : undefined}>{fmtDateTime(t.eta)}</dd>
              </>
            )}
            <dt>Reason</dt>
            <dd>{t.reason}</dd>
            {r && (
              <>
                <dt>For contract</dt>
                <dd>
                  <Link to={`/rentals?view=all&contract=${r.id}`} className="mono">
                    {r.rentalNo}
                  </Link>{' '}
                  {customer.get(r.customerId)?.name}
                </dd>
              </>
            )}
            <dt>Asset</dt>
            <dd>
              <Link to={`/assets?asset=${a.id}`} className="mono">
                {a.assetNo}
              </Link>{' '}
              <span className="muted">{a.location}</span>
            </dd>
          </dl>
        </section>

        <section className="drawer-section">
          <h3>History</h3>
          <ul className="activity">
            {[...t.events].reverse().map((e) => (
              <li key={e.id}>
                <span>{e.text}</span>
                <div className="activity-meta">
                  {e.userId ? <Who id={e.userId} /> : 'System'}, {fmtDateTime(e.at)}
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
      {modal === 'depart' && <DepartModal transfer={t} onClose={() => setModal(null)} />}
      {modal === 'reject' && <RejectModal transfer={t} onClose={() => setModal(null)} />}
    </aside>
  );
}

function DepartModal({ transfer: t, onClose }: { transfer: Transfer; onClose: () => void }) {
  const { dispatch } = useStore();
  const { truck } = useLookups();
  const drivers = [...truck.values()].filter((x) => x.branchId === t.fromBranchId);
  const [driver, setDriver] = useState(drivers[0]?.driver ?? '');
  const days = haulDays(t.fromBranchId, t.toBranchId);
  const [eta, setEta] = useState(() => {
    const d = new Date(Date.now() + days * DAY);
    d.setHours(15, 0, 0, 0);
    return d.toISOString().slice(0, 16);
  });
  return (
    <Modal
      title={`Mark ${t.ref} departed`}
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={!driver.trim()}
            onClick={() => {
              dispatch({ type: 'transferAction', id: t.id, action: 'depart', driver: driver.trim(), eta: new Date(eta).toISOString() });
              onClose();
            }}
          >
            Mark departed
          </button>
        </>
      }
    >
      <Field label="Driver">
        <input className="input" list="drivers" value={driver} onChange={(e) => setDriver(e.target.value)} />
        <datalist id="drivers">
          {drivers.map((d) => (
            <option key={d.id} value={d.driver}>
              {d.unit} {d.kind}
            </option>
          ))}
        </datalist>
      </Field>
      <Field label="ETA" hint="The asset shows as in transit and the destination branch can plan around this time.">
        <input className="input" type="datetime-local" value={eta} onChange={(e) => setEta(e.target.value)} />
      </Field>
    </Modal>
  );
}

function RejectModal({ transfer: t, onClose }: { transfer: Transfer; onClose: () => void }) {
  const { dispatch } = useStore();
  const [note, setNote] = useState('');
  return (
    <Modal
      title={`Reject ${t.ref}`}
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
              dispatch({ type: 'transferAction', id: t.id, action: 'reject', note: note.trim() });
              onClose();
            }}
          >
            Reject request
          </button>
        </>
      }
    >
      <Field label="Reason" hint="The requesting branch sees this.">
        <textarea className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
      </Field>
    </Modal>
  );
}
