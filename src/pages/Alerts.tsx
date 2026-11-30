import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAlerts, useLookups, useStore } from '../data/store';
import { alertKindMeta, type AlertKind } from '../lib/alerts';
import { fmtDateTime, timeAgo } from '../lib/format';

type ViewKey = 'open' | 'critical' | 'acknowledged';

export function Alerts() {
  const { state, dispatch } = useStore();
  const { all, open, acks } = useAlerts();
  const { branch, user } = useLookups();
  const [params, setParams] = useSearchParams();
  const view = (params.get('view') as ViewKey) || 'open';
  const fKind = (params.get('kind') as AlertKind) || '';
  const fBranch = params.get('branch') ?? '';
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

  const filtered = (list: typeof all) => list.filter((a) => (!fKind || a.kind === fKind) && (!fBranch || a.branchId === fBranch));
  const acked = useMemo(() => all.filter((a) => acks[a.key]), [all, acks]);
  const lists: Record<ViewKey, typeof all> = {
    open: filtered(open),
    critical: filtered(open.filter((a) => a.severity === 'critical')),
    acknowledged: filtered(acked),
  };
  const rows = lists[view];

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Alerts</h1>
          <div className="page-meta">Raised automatically from fleet, rental and dispatch data. Acknowledge once someone owns the follow-up.</div>
        </div>
      </div>
      <div className="viewtabs" role="tablist">
        {(
          [
            ['open', 'Open'],
            ['critical', 'Critical'],
            ['acknowledged', 'Acknowledged'],
          ] as [ViewKey, string][]
        ).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={view === k} className={view === k ? 'viewtab on' : 'viewtab'} onClick={() => set('view', k === 'open' ? null : k)}>
            {l}
            <span className={k === 'critical' && lists.critical.length ? 'viewtab-count t-red' : 'viewtab-count'}>{lists[k].length}</span>
          </button>
        ))}
      </div>
      <div className="toolbar">
        <select className="select" style={{ width: 230 }} value={fKind} onChange={(e) => set('kind', e.target.value || null)} aria-label="Type">
          <option value="">All alert types</option>
          {(Object.keys(alertKindMeta) as AlertKind[]).map((k) => (
            <option key={k} value={k}>
              {alertKindMeta[k].label}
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
      </div>
      <div className="card">
        {rows.length === 0 ? (
          <div className="empty">{view === 'acknowledged' ? 'Nothing acknowledged yet.' : 'No open alerts. New ones appear here as data changes.'}</div>
        ) : (
          <ul className="alert-list">
            {rows.map((a) => {
              const ack = acks[a.key];
              return (
                <li key={a.key} className={`alert alert-${a.severity}`}>
                  <span className="alert-mark" aria-label={a.severity} />
                  <div className="alert-body">
                    <div className="alert-title">
                      <Link to={a.link}>{a.title}</Link>
                    </div>
                    <div className="alert-detail">{a.detail}</div>
                    <div className="alert-meta">
                      {alertKindMeta[a.kind].label}, {branch.get(a.branchId)?.name}, {timeAgo(a.at)}
                      {ack && (
                        <>
                          . Acknowledged by {user.get(ack.by)?.name} {fmtDateTime(ack.at)}
                        </>
                      )}
                    </div>
                  </div>
                  <div className="alert-actions">
                    {ack ? (
                      <button className="btn ghost" onClick={() => dispatch({ type: 'unackAlert', key: a.key })}>
                        Reopen
                      </button>
                    ) : (
                      <button className="btn" onClick={() => dispatch({ type: 'ackAlert', key: a.key })}>
                        Acknowledge
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
