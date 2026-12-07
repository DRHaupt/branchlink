import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeftRight, Check, Minus, X } from 'lucide-react';
import { useLookups, useStore } from '../data/store';
import { FlagMark } from '../components/Flag';
import { Card, PageHeader, ReadinessPill, RentalPill } from '../components/ui';
import { ConfidencePill, DeliverySummary, FactorList } from '../components/Confidence';
import { TransferModal } from '../components/TransferModal';
import { checkDelivery, fmtHours, type DeliveryCheck } from '../lib/confidence';
import { fmtShortDate } from '../lib/format';
import type { Asset } from '../data/types';

const DAY = 86_400_000;

function isoDay(d: Date) {
  return d.toISOString().slice(0, 10);
}

/** Whether the unit can be committed for the window [from, to]. Returns a reason when it can't. */
function evaluate(a: Asset, from: number, to: number): { ok: boolean; reason: string; when?: string } {
  if (a.readiness === 'oos') return { ok: false, reason: 'Out of service' };
  if (a.rentalStatus === 'on_rent' && a.expectedReturn) {
    const ret = new Date(a.expectedReturn).getTime();
    if (ret < Date.now()) return { ok: false, reason: 'Overdue – not checked in' };
    if (ret + DAY > from) return { ok: false, reason: `On rent until ${fmtShortDate(a.expectedReturn)}` };
  }
  if (a.rentalStatus === 'in_shop') return { ok: false, reason: 'In shop' };
  const clash = a.reservations.find((r) => new Date(r.start).getTime() <= to && new Date(r.end).getTime() >= from);
  if (clash) return { ok: false, reason: `Reserved ${fmtShortDate(clash.start)}–${fmtShortDate(clash.end)}` };
  if (a.readiness === 'review') return { ok: false, reason: 'Needs maintenance approval' };
  if (a.rentalStatus === 'on_rent') return { ok: true, reason: `Returns ${fmtShortDate(a.expectedReturn)}`, when: a.expectedReturn };
  if (a.rentalStatus === 'in_transit') return { ok: true, reason: 'Arriving from transfer' };
  return { ok: true, reason: a.readiness === 'advisory' ? a.readinessNote ?? 'Advisory' : 'On yard' };
}

export function Availability() {
  const { state } = useStore();
  const { branch } = useLookups();
  const [params, setParams] = useSearchParams();

  const allTypes = useMemo(() => state.categories.flatMap((c) => c.types.map((t) => ({ cat: c, type: t }))), [state.categories]);
  const type = params.get('type') ?? allTypes[0].type;
  const deliverTo = params.get('to') ?? state.users.find((u) => u.id === state.currentUserId)!.branchId;
  const today = new Date();
  const from = params.get('from') ?? isoDay(today);
  const to = params.get('until') ?? isoDay(new Date(today.getTime() + 7 * DAY));
  const set = (k: string, v: string) => {
    const p = new URLSearchParams(params);
    p.set(k, v);
    setParams(p, { replace: true });
  };

  const fromT = new Date(from + 'T00:00').getTime();
  const toT = new Date(to + 'T23:59').getTime();

  const units = useMemo(
    () =>
      state.assets
        .filter((a) => a.type === type)
        .map((a) => ({ a, ev: evaluate(a, fromT, toT) }))
        .sort((x, y) => {
          if (x.ev.ok !== y.ev.ok) return x.ev.ok ? -1 : 1;
          const xl = x.a.branchId === deliverTo ? 0 : 1;
          const yl = y.a.branchId === deliverTo ? 0 : 1;
          if (xl !== yl) return xl - yl;
          return x.a.assetNo.localeCompare(y.a.assetNo);
        }),
    [state.assets, type, fromT, toT, deliverTo],
  );

  const [checkId, setCheckId] = useState<string | null>(null);
  const checks = useMemo(() => {
    const ctx = { branches: state.branches, trucks: state.trucks, deliveries: state.deliveries, transfers: state.transfers, exceptions: state.exceptions };
    const m = new Map<string, DeliveryCheck>();
    for (const { a } of units) m.set(a.id, checkDelivery(a, deliverTo, from, to, ctx));
    return m;
  }, [units, deliverTo, from, to, state.branches, state.trucks, state.deliveries, state.transfers, state.exceptions]);
  const checkAsset = checkId ? state.assets.find((a) => a.id === checkId) : undefined;

  const byBranch = state.branches.map((b) => {
    const list = units.filter((u) => u.a.branchId === b.id);
    return {
      b,
      total: list.length,
      ok: list.filter((u) => u.ev.ok).length,
      now: list.filter((u) => u.a.rentalStatus === 'available' && (u.a.readiness === 'ready' || u.a.readiness === 'advisory')).length,
      transferable: list.filter((u) => u.ev.ok && u.a.transferEligible).length,
    };
  });

  const local = byBranch.find((x) => x.b.id === deliverTo)!;
  const elsewhere = byBranch.filter((x) => x.b.id !== deliverTo).reduce((s, x) => s + x.transferable, 0);

  return (
    <>
      <PageHeader title="Availability" meta="Enterprise-wide availability for a rental window, without calling other branches." />

      <div className="filters">
        <label className="inline-field">
          <span>Equipment</span>
          <select className="select" value={type} onChange={(e) => set('type', e.target.value)}>
            {state.categories.map((c) => (
              <optgroup key={c.id} label={c.name}>
                {c.types.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="inline-field">
          <span>Needed at</span>
          <select className="select" value={deliverTo} onChange={(e) => set('to', e.target.value)}>
            {state.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <label className="inline-field">
          <span>From</span>
          <input type="date" className="input" value={from} onChange={(e) => set('from', e.target.value)} />
        </label>
        <label className="inline-field">
          <span>To</span>
          <input type="date" className="input" value={to} min={from} onChange={(e) => set('until', e.target.value)} />
        </label>
      </div>

      <div className="summary-line">
        <span>
          <span className="strong">{local.ok}</span> committable at {local.b.name}
        </span>
        <span className="sep" />
        <span>
          <span className="strong">{elsewhere}</span> transfer-eligible at other branches
        </span>
        <span className="sep" />
        <span>
          <span className="strong">{units.length}</span> {type} units in fleet
        </span>
      </div>

      <div className="grid-2 wide-right">
        <Card title="By branch" flush>
          <table className="table compact">
            <thead>
              <tr>
                <th>Branch</th>
                <th className="num">Units</th>
                <th className="num">On yard</th>
                <th className="num">Free</th>
                <th className="num">Transferable</th>
              </tr>
            </thead>
            <tbody>
              {byBranch.map(({ b, total, ok, now, transferable }) => (
                <tr key={b.id} className={b.id === deliverTo ? 'row-hl' : ''}>
                  <td>
                    {b.name}
                    {b.id === deliverTo && <span className="tag">Requesting</span>}
                  </td>
                  <td className="num">{total || <span className="muted">0</span>}</td>
                  <td className="num">{now || <span className="muted">0</span>}</td>
                  <td className="num strong">{ok || <span className="muted">0</span>}</td>
                  <td className="num">{b.id === deliverTo ? <span className="muted">—</span> : transferable || <span className="muted">0</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card title={`Units · ${fmtShortDate(from + 'T12:00')} – ${fmtShortDate(to + 'T12:00')}`} flush>
          <table className="table compact">
            <thead>
              <tr>
                <th>Asset</th>
                <th>Branch</th>
                <th>Readiness</th>
                <th>For window</th>
                <th>Delivery window</th>
                <th>Confidence</th>
              </tr>
            </thead>
            <tbody>
              {units.map(({ a, ev }) => (
                <tr key={a.id} className={ev.ok ? 'clickable' : 'clickable row-dim'} onClick={() => setCheckId(a.id)}>
                  <td>
                    <div className="cell-2">
                      <span className="mono strong">
                        {a.assetNo}
                        <FlagMark type="asset" id={a.id} />
                      </span>
                      <span className="muted">
                        {a.year} {a.make} {a.model}
                      </span>
                    </div>
                  </td>
                  <td className="nowrap">{branch.get(a.branchId)?.name}</td>
                  <td>
                    <ReadinessPill value={a.readiness} short />
                  </td>
                  <td>
                    <span className={ev.ok ? 'avail-ok' : 'avail-no'}>
                      {ev.ok ? <Check size={13} /> : <Minus size={13} />}
                      {ev.reason}
                    </span>
                  </td>
                  <td className="nowrap">
                    {checks.get(a.id)?.window ? (
                      <>
                        {fmtShortDate(checks.get(a.id)!.window!.date + 'T12:00')}{' '}
                        <span className="muted">{fmtHours(checks.get(a.id)!.window!.startHour, checks.get(a.id)!.window!.endHour)}</span>
                      </>
                    ) : (
                      <span className="faint">–</span>
                    )}
                  </td>
                  <td>{checks.get(a.id) && <ConfidencePill value={checks.get(a.id)!.confidence} />}</td>
                </tr>
              ))}
              {units.length === 0 && (
                <tr>
                  <td colSpan={6} className="empty">
                    No units of this type in the fleet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      </div>
      {checkAsset && checks.get(checkAsset.id) && (
        <CheckDrawer asset={checkAsset} check={checks.get(checkAsset.id)!} destBranchId={deliverTo} neededBy={from} onClose={() => setCheckId(null)} />
      )}
    </>
  );
}

function CheckDrawer({
  asset: a,
  check,
  destBranchId,
  neededBy,
  onClose,
}: {
  asset: Asset;
  check: DeliveryCheck;
  destBranchId: string;
  neededBy: string;
  onClose: () => void;
}) {
  const { branch } = useLookups();
  const [requesting, setRequesting] = useState(false);
  const transferFactor = check.factors.find((f) => f.key === 'transfer');
  const canRequest = a.branchId !== destBranchId && a.transferEligible && transferFactor?.status === 'warn' && !transferFactor.detail.startsWith('TR-');

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.modal-backdrop, .palette-backdrop') && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  return (
    <>
      <div className="drawer-scrim" onClick={onClose} />
      <aside className="drawer floating" aria-label={`Delivery check ${a.assetNo}`}>
        <header className="drawer-head">
          <div className="drawer-title">
            <span className="mono strong">{a.assetNo}</span>
            <span className="drawer-sub">Delivery to {branch.get(destBranchId)?.name}</span>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </header>
        <div className="drawer-body">
          <div className="drawer-status">
            <ReadinessPill value={a.readiness} short />
            <RentalPill value={a.rentalStatus} />
          </div>
          <div className="drawer-actions">
            {canRequest && (
              <button className="btn primary" onClick={() => setRequesting(true)}>
                <ArrowLeftRight size={14} /> Request transfer
              </button>
            )}
            <Link to={`/assets?asset=${a.id}`} className="btn">
              Open asset
            </Link>
          </div>
          <section className="drawer-section">
            <h3>Delivery check</h3>
            <DeliverySummary check={check} />
            <FactorList factors={check.factors} />
            <p className="muted small" style={{ marginTop: 12 }}>
              A recommendation from current data. Booking the delivery and committing the unit stay with dispatch and the branch.
            </p>
          </section>
        </div>
      </aside>
      {requesting && <TransferModal asset={a} toBranchId={destBranchId} neededBy={neededBy} onClose={() => setRequesting(false)} />}
    </>
  );
}
