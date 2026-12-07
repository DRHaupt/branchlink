import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Flag as FlagIcon, History } from 'lucide-react';
import { useLookups, useStore } from '../data/store';
import { validateAction } from '../data/validate';
import type { Flag, FlagTarget } from '../data/types';
import { fmtDate, fmtDateTime, timeAgo } from '../lib/format';
import { Card, Field, Modal } from './ui';

const key = (t: FlagTarget, id: string) => `${t}:${id}`;

/** Flags by target, including cleared ones (their history stays). */
export function useFlags() {
  const { state } = useStore();
  return useMemo(() => {
    const all = new Map<string, Flag>();
    for (const f of state.flags ?? []) all.set(key(f.targetType, f.targetId), f);
    const get = (t: FlagTarget, id: string) => all.get(key(t, id));
    const active = (t: FlagTarget, id: string) => {
      const f = all.get(key(t, id));
      return f?.active ? f : undefined;
    };
    return { get, active, list: state.flags ?? [] };
  }, [state.flags]);
}

export const flagNoun: Record<FlagTarget, string> = {
  customer: 'account',
  rental: 'rental',
  transfer: 'transfer request',
  delivery: 'dispatch job',
  opportunity: 'opportunity',
  asset: 'unit',
};

/** Small red flag shown next to a flagged item in lists. Renders nothing when not flagged. */
export function FlagMark({ type, id }: { type: FlagTarget; id: string }) {
  const { active } = useFlags();
  const f = active(type, id);
  if (!f) return null;
  return (
    <span className="flag-mark" title={`Important: ${f.reason}`} aria-label="Flagged as important">
      <FlagIcon size={12} />
    </span>
  );
}

/** Header button: "Flag" when not flagged, "Flagged" (opens the update form) when it is. */
export function FlagButton({ type, id, label }: { type: FlagTarget; id: string; label: string }) {
  const { active } = useFlags();
  const [open, setOpen] = useState(false);
  const f = active(type, id);
  return (
    <>
      <button className={f ? 'btn flag-on' : 'btn'} onClick={() => setOpen(true)} title={f ? 'Update why this is important' : `Flag this ${flagNoun[type]} as important`}>
        <FlagIcon size={14} /> {f ? 'Flagged' : 'Flag'}
      </button>
      {open && <FlagModal type={type} id={id} label={label} mode="set" onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * The current flag (reason, who, when, review date) with update and clear,
 * plus the full history. Shows a "history" link alone when the flag was cleared.
 */
export function FlagPanel({ type, id, label, compact, title, activeOnly }: { type: FlagTarget; id: string; label: string; compact?: boolean; title?: string; activeOnly?: boolean }) {
  const { get } = useFlags();
  const { user } = useLookups();
  const [modal, setModal] = useState<null | 'set' | 'clear'>(null);
  const [showHistory, setShowHistory] = useState(false);
  const f = get(type, id);
  if (!f || (activeOnly && !f.active)) return null;
  const by = user.get(f.updatedBy)?.name ?? 'Someone';
  const today = new Date().toISOString().slice(0, 10);
  const reviewDue = f.reviewBy && f.reviewBy <= today;

  return (
    <div className={compact ? 'flag-wrap compact' : 'flag-wrap'}>
      {f.active ? (
        <div className="flag-box">
          <FlagIcon size={14} className="flag-box-icon" />
          <div className="flag-box-main">
            <div className="flag-box-title">{title ?? 'Important'}</div>
            <div className="flag-box-reason">{f.reason}</div>
            <div className="flag-box-meta">
              {by} · {timeAgo(f.updatedAt)}
              {f.reviewBy && <span className={reviewDue ? 't-red' : ''}> · Review {reviewDue ? 'due' : 'by'} {fmtDate(f.reviewBy)}</span>}
            </div>
          </div>
          <div className="flag-box-actions">
            <button className="btn btn-sm" onClick={() => setModal('set')}>
              Update
            </button>
            <button className="btn btn-sm ghost" onClick={() => setModal('clear')}>
              Clear
            </button>
          </div>
        </div>
      ) : null}
      <button className="link-btn flag-history-toggle" onClick={() => setShowHistory((v) => !v)}>
        <History size={12} /> {showHistory ? 'Hide' : 'Show'} flag history ({f.events.length})
      </button>
      {showHistory && <FlagHistory flag={f} />}
      {modal && <FlagModal type={type} id={id} label={label} mode={modal} onClose={() => setModal(null)} />}
    </div>
  );
}

export function FlagHistory({ flag }: { flag: Flag }) {
  const { user } = useLookups();
  const verb = { flagged: 'Flagged as important', updated: 'Reason updated', cleared: 'Flag cleared' } as const;
  return (
    <ul className="timeline flag-history">
      {[...flag.events].reverse().map((ev) => (
        <li key={ev.id} className={ev.kind === 'cleared' ? 'tl-comment' : 'tl-flag'}>
          <div className="tl-head">
            <span className="strong">{verb[ev.kind]}</span>
            <span className="muted">
              {user.get(ev.userId)?.name ?? 'Someone'} · {fmtDateTime(ev.at)}
            </span>
          </div>
          <div className="tl-body">{ev.reason}</div>
        </li>
      ))}
    </ul>
  );
}

/** Compact flag control for table rows: outline flag, or a filled red one when flagged. Opens the flag form with its history. */
export function FlagIconButton({ type, id, label }: { type: FlagTarget; id: string; label: string }) {
  const { active } = useFlags();
  const [open, setOpen] = useState(false);
  const f = active(type, id);
  return (
    <>
      <button
        className={f ? 'icon-btn flag-icon-on' : 'icon-btn'}
        title={f ? `Important: ${f.reason}` : 'Flag as important'}
        aria-label={f ? `Flagged: ${label}` : `Flag ${label}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <FlagIcon size={14} />
      </button>
      {open && <FlagModal type={type} id={id} label={label} mode="set" withHistory onClose={() => setOpen(false)} />}
    </>
  );
}

export function FlagModal({
  type,
  id,
  label,
  mode: initialMode,
  withHistory,
  onClose,
}: {
  type: FlagTarget;
  id: string;
  label: string;
  mode: 'set' | 'clear';
  withHistory?: boolean;
  onClose: () => void;
}) {
  const { state, dispatch } = useStore();
  const { active, get } = useFlags();
  const [mode, setMode] = useState(initialMode);
  const current = active(type, id);
  const record = get(type, id);
  const [reason, setReason] = useState(mode === 'set' && current ? current.reason : '');
  const [reviewBy, setReviewBy] = useState(mode === 'set' && current?.reviewBy ? current.reviewBy : '');
  const action =
    mode === 'set'
      ? ({ type: 'setFlag', targetType: type, targetId: id, reason, reviewBy: reviewBy || undefined } as const)
      : ({ type: 'clearFlag', targetType: type, targetId: id, reason } as const);
  const problem = validateAction(state, action);
  const unchanged = mode === 'set' && current && reason.trim() === current.reason && (reviewBy || undefined) === current.reviewBy;
  const title = mode === 'clear' ? `Clear flag · ${label}` : current ? `Update flag · ${label}` : `Flag as important · ${label}`;

  return (
    <Modal
      title={title}
      onClose={onClose}
      width={withHistory ? 560 : 480}
      footer={
        <>
          {mode === 'set' && current && withHistory && (
            <button
              className="btn ghost modal-foot-left"
              onClick={() => {
                setMode('clear');
                setReason('');
              }}
            >
              Clear flag…
            </button>
          )}
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            className={mode === 'clear' ? 'btn' : 'btn primary'}
            disabled={!!problem || !!unchanged}
            title={problem ?? undefined}
            onClick={() => {
              dispatch(action);
              onClose();
            }}
          >
            {mode === 'clear' ? 'Clear flag' : current ? 'Save' : 'Flag as important'}
          </button>
        </>
      }
    >
      {mode === 'set' && current && <p className="muted small modal-note">The previous reason stays in the flag history.</p>}
      <Field label={mode === 'clear' ? 'Why is it no longer important?' : 'Why is this important?'}>
        <textarea
          className="input"
          rows={3}
          value={reason}
          maxLength={500}
          onChange={(e) => setReason(e.target.value)}
          autoFocus
          placeholder={mode === 'clear' ? 'e.g. Order delivered, customer confirmed' : 'e.g. New account, first job must go smoothly'}
        />
      </Field>
      {mode === 'set' && (
        <Field label="Review by" hint="Optional. The flag shows as due for review on this date.">
          <input className="input" type="date" value={reviewBy} onChange={(e) => setReviewBy(e.target.value)} />
        </Field>
      )}
      {withHistory && record && (
        <div className="flag-modal-history">
          <div className="field-label">History</div>
          <FlagHistory flag={record} />
        </div>
      )}
    </Modal>
  );
}

export const flagTypeLabel: Record<FlagTarget, string> = {
  customer: 'Account',
  rental: 'Rental',
  transfer: 'Transfer',
  delivery: 'Dispatch job',
  opportunity: 'Opportunity',
  asset: 'Equipment',
};

interface FlagRow {
  flag: Flag;
  title: string;
  sub: string;
  link: string;
  branchIds: string[];
}

/**
 * Dashboard card listing what's flagged as important, review-due first, then newest.
 * Narrow it with `types` and `inBranch` to fit the dashboard it's on.
 */
export function FlaggedCard({ types, inBranch, title = 'Flagged as important', limit = 6, hideEmpty }: { types?: FlagTarget[]; inBranch?: (branchId: string) => boolean; title?: string; limit?: number; hideEmpty?: boolean }) {
  const { state } = useStore();
  const { customer, asset, rental, user } = useLookups();
  const [all, setAll] = useState(false);
  const today = new Date().toISOString().slice(0, 10);

  const rows = useMemo(() => {
    const transfer = new Map(state.transfers.map((t) => [t.id, t]));
    const delivery = new Map(state.deliveries.map((d) => [d.id, d]));
    const opp = new Map(state.opportunities.map((o) => [o.id, o]));
    const describe = (f: Flag): FlagRow | null => {
      switch (f.targetType) {
        case 'customer': {
          const c = customer.get(f.targetId);
          return c ? { flag: f, title: c.name, sub: c.accountNo, link: `/customers/${c.id}`, branchIds: c.homeBranchId ? [c.homeBranchId] : [] } : null;
        }
        case 'rental': {
          const r = rental.get(f.targetId);
          return r ? { flag: f, title: r.rentalNo, sub: customer.get(r.customerId)?.name ?? '', link: `/rentals?view=all&contract=${r.id}`, branchIds: [r.branchId] } : null;
        }
        case 'transfer': {
          const t = transfer.get(f.targetId);
          return t ? { flag: f, title: t.ref, sub: asset.get(t.assetId)?.assetNo ?? '', link: `/transfers?view=all&transfer=${t.id}`, branchIds: [t.fromBranchId, t.toBranchId] } : null;
        }
        case 'delivery': {
          const d = delivery.get(f.targetId);
          return d ? { flag: f, title: d.ref, sub: `${d.kind === 'pickup' ? 'Pickup' : 'Delivery'}, ${customer.get(d.customerId)?.name ?? ''}`, link: `/dispatch?date=${d.date}&branch=${d.branchId}&job=${d.id}`, branchIds: [d.branchId] } : null;
        }
        case 'opportunity': {
          const o = opp.get(f.targetId);
          return o ? { flag: f, title: o.title, sub: customer.get(o.customerId)?.name ?? '', link: `/customers/${o.customerId}`, branchIds: [o.branchId] } : null;
        }
        case 'asset': {
          const a = asset.get(f.targetId);
          return a ? { flag: f, title: a.assetNo, sub: a.type, link: `/assets?asset=${a.id}`, branchIds: [a.branchId, a.homeBranchId] } : null;
        }
      }
    };
    const out: FlagRow[] = [];
    for (const f of state.flags ?? []) {
      if (!f.active || (types && !types.includes(f.targetType))) continue;
      const row = describe(f);
      if (!row) continue;
      if (inBranch && !row.branchIds.some(inBranch)) continue;
      out.push(row);
    }
    const due = (r: FlagRow) => (r.flag.reviewBy && r.flag.reviewBy <= today ? 0 : 1);
    return out.sort((x, y) => due(x) - due(y) || y.flag.updatedAt.localeCompare(x.flag.updatedAt));
  }, [state.flags, state.transfers, state.deliveries, state.opportunities, customer, asset, rental, types, inBranch, today]);

  const shown = all ? rows : rows.slice(0, limit);
  if (hideEmpty && rows.length === 0) return null;
  return (
    <Card
      flush
      title={
        <>
          {title} <span className="tab-count">{rows.length}</span>
        </>
      }
      actions={
        rows.length > limit ? (
          <button className="link-btn" onClick={() => setAll((v) => !v)}>
            {all ? 'Show fewer' : `Show all ${rows.length}`}
          </button>
        ) : undefined
      }
    >
      {rows.length === 0 ? (
        <div className="empty">Nothing flagged.</div>
      ) : (
        <ul className="flag-list">
          {shown.map((r) => {
            const reviewDue = r.flag.reviewBy && r.flag.reviewBy <= today;
            return (
              <li key={r.flag.id}>
                <FlagIcon size={12} className="flag-list-icon" />
                <div className="flag-list-main">
                  <div className="flag-list-head">
                    <Link to={r.link} className="flag-list-title">
                      {r.title}
                    </Link>
                    {r.sub && <span className="muted">{r.sub}</span>}
                    <span className="flag-list-type">{flagTypeLabel[r.flag.targetType]}</span>
                  </div>
                  <div className="flag-list-reason">{r.flag.reason}</div>
                  <div className="flag-list-meta">
                    {user.get(r.flag.updatedBy)?.name ?? 'Someone'} · {timeAgo(r.flag.updatedAt)}
                    {r.flag.reviewBy && <span className={reviewDue ? 't-red' : ''}> · Review {reviewDue ? 'due' : 'by'} {fmtDate(r.flag.reviewBy)}</span>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
