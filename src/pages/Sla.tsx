import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Pencil } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import { useLookups, useStore } from '../data/store';
import type { SlaKind, SlaPolicy } from '../data/types';
import { validateAction } from '../data/validate';
import { fmtDateTime } from '../lib/format';
import { fmtDuration, slaItems, slaKindLabel, slaPolicies, slaStateMeta, type SlaItem } from '../lib/sla';
import { Card, Field, Modal, PageHeader, Pill } from '../components/ui';
import { Stat } from './dashboards/common';

const DAY = 86_400_000;
type View = 'open' | 'at_risk' | 'breached' | 'done';

/** Re-render every minute so time left keeps counting down. */
export function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function SlaBar({ item }: { item: SlaItem }) {
  const pct = Math.min(100, Math.round(item.used * 100));
  return (
    <span className={`sla-bar sla-${item.state}`} title={`${Math.round(item.used * 100)}% of the target used`}>
      <i style={{ width: `${pct}%` }} />
    </span>
  );
}

export function timeLeft(item: SlaItem, now: number) {
  const left = new Date(item.due).getTime() - (item.end ? new Date(item.end).getTime() : now);
  if (item.end) return left >= 0 ? `${fmtDuration(left)} early` : `${fmtDuration(left)} late`;
  return left >= 0 ? `${fmtDuration(left)} left` : `${fmtDuration(left)} over`;
}

export function Sla() {
  const { state } = useStore();
  const { branch } = useLookups();
  const auth = useAuth();
  const isAdmin = auth.mode === 'server' ? !!auth.me?.isAdmin : true;
  const [params, setParams] = useSearchParams();
  const view = (params.get('view') as View) || 'open';
  const fBranch = params.get('branch') ?? '';
  const fKind = (params.get('kind') as SlaKind) || '';
  const [editing, setEditing] = useState<SlaPolicy | null>(null);
  const now = useNow();

  const set = (k: string, v: string | null) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (v) p.set(k, v);
        else p.delete(k);
        return p;
      },
      { replace: true },
    );

  const items = useMemo(() => slaItems(state, now).filter((i) => (!fBranch || i.branchId === fBranch) && (!fKind || i.kind === fKind)), [state, now, fBranch, fKind]);
  const monthAgo = now - 30 * DAY;
  const open = items.filter((i) => !i.end);
  const done30 = items.filter((i) => i.end && new Date(i.end).getTime() >= monthAgo);
  const met30 = done30.filter((i) => i.state === 'met').length;
  const compliance = done30.length ? Math.round((met30 / done30.length) * 100) : null;
  const counts = {
    open: open.length,
    at_risk: open.filter((i) => i.state === 'at_risk').length,
    breached: open.filter((i) => i.state === 'breached').length,
    done: done30.length,
  };

  const rows = useMemo(() => {
    const list = view === 'done' ? done30 : view === 'open' ? open : open.filter((i) => i.state === view);
    return [...list].sort((x, y) => (view === 'done' ? (y.end ?? '').localeCompare(x.end ?? '') : x.due.localeCompare(y.due)));
  }, [view, open, done30]);

  const policies = slaPolicies(state);
  const byPolicy = (p: SlaPolicy) => {
    const mine = items.filter((i) => i.policy.id === p.id);
    const fin = mine.filter((i) => i.end && new Date(i.end).getTime() >= monthAgo);
    const met = fin.filter((i) => i.state === 'met').length;
    return { open: mine.filter((i) => !i.end).length, breached: mine.filter((i) => i.state === 'breached').length, finished: fin.length, pct: fin.length ? Math.round((met / fin.length) * 100) : null };
  };

  return (
    <>
      <PageHeader
        title="SLA tracker"
        meta="Response and resolution targets for exceptions, incidents, transfers and shop turnaround"
        actions={
          <>
            <select className="select" value={fKind} onChange={(e) => set('kind', e.target.value || null)} aria-label="Type">
              <option value="">All types</option>
              {(Object.keys(slaKindLabel) as SlaKind[]).map((k) => (
                <option key={k} value={k}>
                  {slaKindLabel[k]}
                </option>
              ))}
            </select>
            <select className="select" value={fBranch} onChange={(e) => set('branch', e.target.value || null)} aria-label="Branch">
              <option value="">All branches</option>
              {state.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </>
        }
      />

      <div className="stats stats-4">
        <Stat label="Open" value={counts.open} sub="With a clock running" />
        <Stat label="Due soon" value={counts.at_risk} sub="75% of the target used" tone={counts.at_risk ? 'amber' : undefined} />
        <Stat label="Breached" value={counts.breached} sub="Past target, still open" tone={counts.breached ? 'red' : undefined} />
        <Stat label="Met, last 30 days" value={compliance === null ? '–' : `${compliance}%`} sub={`${met30} of ${done30.length} finished on time`} tone={compliance !== null && compliance < 90 ? 'amber' : 'green'} />
      </div>

      <div className="viewtabs" role="tablist" aria-label="Views">
        {(
          [
            ['open', 'All open'],
            ['breached', 'Breached'],
            ['at_risk', 'Due soon'],
            ['done', 'Finished, last 30 days'],
          ] as [View, string][]
        ).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={view === k} className={view === k ? 'viewtab on' : 'viewtab'} onClick={() => set('view', k === 'open' ? null : k)}>
            {l}
            <span className={k === 'breached' && counts.breached ? 'viewtab-count t-red' : 'viewtab-count'}>{counts[k]}</span>
          </button>
        ))}
      </div>

      <div className="card">
        <table className="table">
          <thead>
            <tr>
              <th>{view === 'done' ? 'Result' : 'Time left'}</th>
              <th>Item</th>
              <th>Type</th>
              <th>Branch</th>
              <th>Target</th>
              <th>Progress</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => (
              <tr key={i.id}>
                <td className={i.state === 'breached' || i.state === 'missed' ? 'nowrap t-red' : i.state === 'at_risk' ? 'nowrap t-amber' : 'nowrap'} title={`Due ${fmtDateTime(i.due)}`}>
                  {timeLeft(i, now)}
                </td>
                <td>
                  <div className="cell-2">
                    <Link to={i.link} className="mono">
                      {i.ref}
                    </Link>
                    <span className="muted">{i.title}</span>
                  </div>
                </td>
                <td className="nowrap">{slaKindLabel[i.kind]}</td>
                <td className="nowrap">{branch.get(i.branchId)?.name ?? '–'}</td>
                <td className="nowrap">
                  <span className="muted">{i.policy.label}</span>
                  <span className="mono"> {fmtDuration(i.policy.targetHours * 3_600_000)}</span>
                </td>
                <td>
                  <SlaBar item={i} />
                </td>
                <td>
                  <Pill tone={slaStateMeta[i.state].tone}>{slaStateMeta[i.state].label}</Pill>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="empty">
                  {view === 'breached' ? 'Nothing past its target.' : view === 'at_risk' ? 'Nothing due soon.' : 'Nothing here.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Card title="Targets" flush>
        <table className="table">
          <thead>
            <tr>
              <th>Target</th>
              <th>Type</th>
              <th className="num">Time allowed</th>
              <th className="num">Open</th>
              <th className="num">Breached</th>
              <th className="num">Met, last 30 days</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {policies.map((p) => {
              const st = byPolicy(p);
              return (
                <tr key={p.id}>
                  <td>{p.label}</td>
                  <td className="nowrap muted">{slaKindLabel[p.kind]}</td>
                  <td className="num mono">{fmtDuration(p.targetHours * 3_600_000)}</td>
                  <td className="num mono">{st.open}</td>
                  <td className="num mono">{st.breached ? <span className="t-red">{st.breached}</span> : <span className="faint">0</span>}</td>
                  <td className="num mono">{st.pct === null ? <span className="faint">–</span> : <span className={st.pct < 90 ? 't-amber' : ''}>{st.pct}%</span>} <span className="faint">({st.finished})</span></td>
                  <td className="num">
                    {isAdmin && (
                      <button className="icon-btn" title="Change target" aria-label={`Change target: ${p.label}`} onClick={() => setEditing(p)}>
                        <Pencil size={14} />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      {editing && <PolicyModal policy={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function PolicyModal({ policy, onClose }: { policy: SlaPolicy; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const [label, setLabel] = useState(policy.label);
  const [hours, setHours] = useState(String(policy.targetHours));
  const action = { type: 'saveSlaPolicy', policy: { id: policy.id, kind: policy.kind, key: policy.key, label: label.trim(), targetHours: Number(hours) } } as const;
  const problem = validateAction(state, action);
  return (
    <Modal
      title="Change SLA target"
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={!!problem}
            title={problem ?? undefined}
            onClick={() => {
              dispatch(action);
              onClose();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <Field label="Name">
        <input className="input" value={label} onChange={(e) => setLabel(e.target.value)} />
      </Field>
      <Field label="Time allowed (hours)" hint="Applies to open items straight away and to the 30-day results.">
        <input className="input" type="number" min={0.5} step={0.5} value={hours} onChange={(e) => setHours(e.target.value)} autoFocus />
      </Field>
      {problem && <p className="modal-hint">{problem}</p>}
    </Modal>
  );
}

/** Dashboard card: what's breached or due soon. */
export function SlaCard({ inBranch, kind, limit = 5, hideEmpty }: { inBranch?: (id: string) => boolean; kind?: SlaKind; limit?: number; hideEmpty?: boolean }) {
  const { state } = useStore();
  const { branch } = useLookups();
  const now = useNow();
  const items = useMemo(
    () =>
      slaItems(state, now)
        .filter((i) => !i.end && (i.state === 'breached' || i.state === 'at_risk') && (!kind || i.kind === kind) && (!inBranch || inBranch(i.branchId)))
        .sort((x, y) => x.due.localeCompare(y.due)),
    [state, now, inBranch, kind],
  );
  const breached = items.filter((i) => i.state === 'breached').length;
  if (hideEmpty && items.length === 0) return null;
  return (
    <Card
      flush
      title={
        <>
          SLA attention <span className={breached ? 'tab-count t-red' : 'tab-count'}>{items.length}</span>
        </>
      }
      actions={
        <Link to={kind ? `/sla?kind=${kind}` : '/sla'} className="link-sm">
          SLA tracker
        </Link>
      }
    >
      {items.length === 0 ? (
        <div className="empty">Everything is inside its target.</div>
      ) : (
        <table className="table compact">
          <tbody>
            {items.slice(0, limit).map((i) => (
              <tr key={i.id}>
                <td className={i.state === 'breached' ? 'nowrap t-red' : 'nowrap t-amber'}>{timeLeft(i, now)}</td>
                <td>
                  <div className="cell-2">
                    <span>
                      <Link to={i.link} className="mono">
                        {i.ref}
                      </Link>{' '}
                      <span className="muted">{slaKindLabel[i.kind]}</span>
                    </span>
                    <span className="muted">
                      {i.title}
                      {branch.get(i.branchId) ? `, ${branch.get(i.branchId)!.name}` : ''}
                    </span>
                  </div>
                </td>
                <td>
                  <SlaBar item={i} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
