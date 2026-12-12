import { useMemo, useState } from 'react';
import { Who } from '../components/Who';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { useLookups, useStore } from '../data/store';
import { Avatar, Card, Empty, ExStatusPill, Field, KV, Modal, PageHeader, PriorityTag, ReadinessPill, RentalPill } from '../components/ui';
import { exceptionStatusMeta, exceptionTypeMeta } from '../lib/meta';
import { fmtDateTime, timeAgo } from '../lib/format';
import type { ExceptionStatus } from '../data/types';

const prioRank = { high: 0, medium: 1, low: 2 };

export function Exceptions() {
  const { state } = useStore();
  const { asset, branch, user, me } = useLookups();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = params.get('view') ?? 'open';
  const fType = params.get('type') ?? '';
  const fBranch = params.get('branch') ?? '';

  const set = (k: string, v: string) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    setParams(p, { replace: true });
  };

  const counts = {
    open: state.exceptions.filter((e) => e.status !== 'resolved').length,
    mine: state.exceptions.filter((e) => e.status !== 'resolved' && e.ownerId === me.id).length,
    unassigned: state.exceptions.filter((e) => e.status !== 'resolved' && !e.ownerId).length,
    resolved: state.exceptions.filter((e) => e.status === 'resolved').length,
  };

  const list = useMemo(
    () =>
      state.exceptions
        .filter((e) => {
          if (view === 'open' && e.status === 'resolved') return false;
          if (view === 'mine' && (e.status === 'resolved' || e.ownerId !== me.id)) return false;
          if (view === 'unassigned' && (e.status === 'resolved' || e.ownerId)) return false;
          if (view === 'resolved' && e.status !== 'resolved') return false;
          if (fType && e.type !== fType) return false;
          if (fBranch && e.branchId !== fBranch) return false;
          return true;
        })
        .sort((x, y) => prioRank[x.priority] - prioRank[y.priority] || y.createdAt.localeCompare(x.createdAt)),
    [state.exceptions, view, fType, fBranch, me.id],
  );

  return (
    <>
      <PageHeader title="Exceptions" meta="Conflicting or missing information, with an owner and an audit trail." />

      <div className="filters">
        <div className="seg">
          {(
            [
              ['open', 'All open'],
              ['mine', 'Assigned to me'],
              ['unassigned', 'Unassigned'],
              ['resolved', 'Resolved'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} className={view === k ? 'on' : ''} onClick={() => set('view', k === 'open' ? '' : k)}>
              {l} <span className="seg-count">{counts[k]}</span>
            </button>
          ))}
        </div>
        <select className="select" value={fType} onChange={(e) => set('type', e.target.value)}>
          <option value="">All types</option>
          {Object.entries(exceptionTypeMeta).map(([k, m]) => (
            <option key={k} value={k}>
              {m.label}
            </option>
          ))}
        </select>
        <select className="select" value={fBranch} onChange={(e) => set('branch', e.target.value)}>
          <option value="">All branches</option>
          {state.branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Ref</th>
                <th>Priority</th>
                <th>Type</th>
                <th>Asset</th>
                <th>Conflict</th>
                <th>Branch</th>
                <th>Owner</th>
                <th>Status</th>
                <th>Opened</th>
              </tr>
            </thead>
            <tbody>
              {list.map((e) => {
                const a = asset.get(e.assetId);
                const owner = e.ownerId ? user.get(e.ownerId) : undefined;
                return (
                  <tr key={e.id} className="clickable" onClick={() => nav(`/exceptions/${e.id}`)}>
                    <td className="mono muted">{e.ref}</td>
                    <td>
                      <PriorityTag value={e.priority} />
                    </td>
                    <td className="nowrap">{exceptionTypeMeta[e.type].label}</td>
                    <td>
                      <div className="cell-2">
                        <span className="mono strong">{a?.assetNo}</span>
                        <span className="muted">{a?.type}</span>
                      </div>
                    </td>
                    <td>
                      <div className="conflict-cell">
                        {e.sources.map((s, i) => (
                          <span key={i}>
                            <span className="muted">{s.system}:</span> {s.value}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="nowrap">{branch.get(e.branchId)?.name}</td>
                    <td className="nowrap">
                      {owner ? (
                        <span className="owner">
                          <Avatar initials={owner.initials} /> {owner.name}
                        </span>
                      ) : (
                        <span className="muted">Unassigned</span>
                      )}
                    </td>
                    <td>
                      <ExStatusPill value={e.status} />
                    </td>
                    <td className="muted nowrap">{timeAgo(e.createdAt)}</td>
                  </tr>
                );
              })}
              {list.length === 0 && (
                <tr>
                  <td colSpan={9} className="empty">
                    Nothing here.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

export function ExceptionDetail() {
  const { id } = useParams();
  const { state, dispatch } = useStore();
  const { asset, branch, user, customer, me } = useLookups();
  const [comment, setComment] = useState('');
  const [resolving, setResolving] = useState(false);
  const [resolution, setResolution] = useState('');

  const e = state.exceptions.find((x) => x.id === id);
  if (!e) {
    return (
      <>
        <PageHeader title="Exception not found" />
        <Empty>
          <Link to="/exceptions">Back to exceptions</Link>
        </Empty>
      </>
    );
  }
  const a = asset.get(e.assetId)!;
  const owner = e.ownerId ? user.get(e.ownerId) : undefined;

  const setStatus = (status: ExceptionStatus) => dispatch({ type: 'setExceptionStatus', id: e.id, status });

  return (
    <>
      <Link to="/exceptions" className="back">
        <ChevronLeft size={14} /> Exceptions
      </Link>
      <PageHeader
        title={
          <span className="title-row">
            <span className="mono">{e.ref}</span>
            <span className="title-sub">{exceptionTypeMeta[e.type].label}</span>
          </span>
        }
        meta={
          <span className="meta-row">
            <ExStatusPill value={e.status} />
            <PriorityTag value={e.priority} />
            <span>
              Opened {fmtDateTime(e.createdAt)} · {branch.get(e.branchId)?.name}
            </span>
          </span>
        }
        actions={
          e.status === 'resolved' ? (
            <button className="btn" onClick={() => setStatus('open')}>
              Reopen
            </button>
          ) : (
            <>
              {!e.ownerId && (
                <button className="btn" onClick={() => dispatch({ type: 'assignException', id: e.id, ownerId: me.id })}>
                  Assign to me
                </button>
              )}
              {e.status === 'open' && (
                <button className="btn" onClick={() => setStatus('investigating')}>
                  Start investigating
                </button>
              )}
              <button className="btn primary" onClick={() => setResolving(true)}>
                Resolve
              </button>
            </>
          )
        }
      />

      <div className="grid-2 wide-left">
        <div className="col">
          <Card title="Conflicting information">
            <div className="sources">
              {e.sources.map((s, i) => (
                <div key={i} className="source">
                  <div className="source-sys">{s.system}</div>
                  <div className="source-val">{s.value}</div>
                  <div className="muted small">Observed {fmtDateTime(s.observedAt)}</div>
                </div>
              ))}
            </div>
            <p className="muted small" style={{ marginTop: 12 }}>
              {exceptionTypeMeta[e.type].desc}
            </p>
            {e.resolution && (
              <div className="resolution">
                <span className="strong">Resolution</span>
                <span>{e.resolution}</span>
              </div>
            )}
          </Card>

          <Card title="Audit trail">
            <ul className="timeline">
              {e.events.map((ev) => (
                <li key={ev.id} className={`tl-${ev.kind}`}>
                  <div className="tl-head">
                    <span className={ev.kind === 'comment' ? '' : 'strong'}>{ev.kind === 'comment' ? <><Who id={ev.userId} /> commented</> : ev.text}</span>
                    <span className="muted">
                      {ev.kind !== 'comment' && (ev.userId ? <><Who id={ev.userId} /> · </> : 'System · ')}
                      {fmtDateTime(ev.at)}
                    </span>
                  </div>
                  {ev.kind === 'comment' && <div className="tl-body">{ev.text}</div>}
                </li>
              ))}
            </ul>
            <div className="comment-box">
              <textarea className="input" rows={2} placeholder="Add a comment for the record…" value={comment} onChange={(ev) => setComment(ev.target.value)} />
              <button
                className="btn"
                disabled={!comment.trim()}
                onClick={() => {
                  dispatch({ type: 'commentException', id: e.id, text: comment.trim() });
                  setComment('');
                }}
              >
                Comment
              </button>
            </div>
          </Card>
        </div>

        <div className="col">
          <Card title="Ownership">
            <Field label="Priority">
              <select className="select" value={e.priority} onChange={(ev) => dispatch({ type: 'setExceptionPriority', id: e.id, priority: ev.target.value as 'high' | 'medium' | 'low' })}>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </Field>
            <Field label="Owner">
              <select
                className="select"
                value={e.ownerId ?? ''}
                onChange={(ev) => dispatch({ type: 'assignException', id: e.id, ownerId: ev.target.value || null })}
              >
                <option value="">Unassigned</option>
                {state.users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} – {u.role}, {branch.get(u.branchId)?.code}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Status">
              <select
                className="select"
                value={e.status}
                onChange={(ev) => {
                  const v = ev.target.value as ExceptionStatus;
                  if (v === 'resolved') setResolving(true);
                  else setStatus(v);
                }}
              >
                {Object.entries(exceptionStatusMeta).map(([k, m]) => (
                  <option key={k} value={k}>
                    {m.label}
                  </option>
                ))}
              </select>
            </Field>
            {owner && <p className="muted small">Last updated {timeAgo(e.updatedAt)}</p>}
          </Card>

          <Card title="Affected asset" actions={<Link to={`/assets/${a.id}`} className="link-sm">Open asset</Link>}>
            <KV
              items={[
                ['Asset #', <span className="mono">{a.assetNo}</span>],
                ['Equipment', a.type],
                ['Branch', branch.get(a.branchId)?.name],
                ['Location', a.location],
                ['Status', <RentalPill value={a.rentalStatus} />],
                ['Readiness', <ReadinessPill value={a.readiness} short />],
                ['Customer', a.customerId ? customer.get(a.customerId)?.name : '—'],
              ]}
            />
          </Card>
        </div>
      </div>

      {resolving && (
        <Modal
          title={`Resolve ${e.ref}`}
          onClose={() => setResolving(false)}
          footer={
            <>
              <button className="btn ghost" onClick={() => setResolving(false)}>
                Cancel
              </button>
              <button
                className="btn primary"
                disabled={!resolution.trim()}
                onClick={() => {
                  dispatch({ type: 'setExceptionStatus', id: e.id, status: 'resolved', resolution: resolution.trim() });
                  setResolving(false);
                  setResolution('');
                }}
              >
                Resolve
              </button>
            </>
          }
        >
          <Field label="Resolution" hint="Which source was correct, and what was corrected.">
            <textarea className="input" rows={3} value={resolution} onChange={(ev) => setResolution(ev.target.value)} autoFocus />
          </Field>
        </Modal>
      )}
    </>
  );
}
