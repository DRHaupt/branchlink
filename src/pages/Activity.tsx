import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { useStore, type ChangeEntry } from '../data/store';
import type { Action } from '../data/reducer';
import { describeAction } from '../lib/describe';
import { api } from '../lib/api';
import { fmtDateTime, timeAgo } from '../lib/format';
import { Avatar, PageHeader } from '../components/ui';
import { useWho } from '../components/Who';
import { setToastsEnabled, toastsEnabled } from '../components/ChangeToasts';

interface Row {
  seq: number;
  at: string;
  actor: string;
  type: string;
  action: Action;
}

/** Everything that changed, newest first: who did it, which branch they're at, and what. */
export function Activity() {
  const { state, feed, mode } = useStore();
  const who = useWho();
  const [history, setHistory] = useState<ChangeEntry[]>([]);
  const [loading, setLoading] = useState(mode === 'server');
  const [more, setMore] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [fBranch, setFBranch] = useState('');
  const [fUser, setFUser] = useState('');
  const [popups, setPopups] = useState(toastsEnabled);

  const load = async (before?: number) => {
    if (mode !== 'server') return;
    setLoading(true);
    try {
      const r = await api<{ events: Row[] }>(`/api/changes?limit=100${before ? `&before=${before}` : ''}`);
      // Older history is described against today's data; live changes keep the names they had at the time.
      const rows = r.events.map((e) => ({ seq: Number(e.seq), at: new Date(e.at).toISOString(), actor: e.actor, type: e.action.type, ...describeAction(state, e.action, new Date(e.at).toISOString()) }));
      setHistory((h) => [...h, ...rows]);
      setMore(rows.length === 100);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const all = useMemo(() => {
    const bySeq = new Map<number, ChangeEntry>();
    for (const h of history) bySeq.set(h.seq, h);
    for (const f of feed) bySeq.set(f.seq, f);
    return [...bySeq.values()].sort((x, y) => y.seq - x.seq);
  }, [history, feed]);

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return all.filter((c) => {
      const w = who(c.actor);
      if (fBranch && w.branchId !== fBranch) return false;
      if (fUser && c.actor !== fUser) return false;
      if (s && !`${c.text} ${w.name} ${w.branch}`.toLowerCase().includes(s)) return false;
      return true;
    });
  }, [all, q, fBranch, fUser, who]);

  return (
    <>
      <PageHeader
        title="Recent changes"
        meta="Who changed what, from which branch"
        actions={
          <label className="check-row">
            <input
              type="checkbox"
              checked={popups}
              onChange={(e) => {
                setPopups(e.target.checked);
                setToastsEnabled(e.target.checked);
              }}
            />
            Pop-up when someone else makes a change
          </label>
        }
      />
      <div className="toolbar">
        <div className="input-icon">
          <Search size={14} />
          <input className="input" placeholder="Filter by what changed, person or branch" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="select" value={fBranch} onChange={(e) => setFBranch(e.target.value)} aria-label="Branch">
          <option value="">All branches</option>
          {state.branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <select className="select" value={fUser} onChange={(e) => setFUser(e.target.value)} aria-label="Person">
          <option value="">Everyone</option>
          {[...state.users].sort((x, y) => x.name.localeCompare(y.name)).map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
        {(q || fBranch || fUser) && (
          <button
            className="btn ghost"
            onClick={() => {
              setQ('');
              setFBranch('');
              setFUser('');
            }}
          >
            <X size={14} /> Clear filters
          </button>
        )}
      </div>
      {error && <div className="banner banner-amber">Couldn't load older changes: {error}</div>}
      <div className="card">
        <table className="table activity-table">
          <thead>
            <tr>
              <th>When</th>
              <th>Who</th>
              <th>Branch</th>
              <th>What changed</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => {
              const w = who(c.actor);
              return (
                <tr key={c.seq}>
                  <td className="nowrap muted" title={fmtDateTime(c.at)}>
                    {timeAgo(c.at)}
                  </td>
                  <td className="nowrap">
                    <span className="owner">
                      <Avatar initials={w.initials} size={20} /> {w.name}
                    </span>
                    {w.role && <span className="sub muted"> {w.role}</span>}
                  </td>
                  <td className="nowrap">{w.branch || <span className="muted">–</span>}</td>
                  <td>{c.link ? <Link to={c.link}>{c.text}</Link> : c.text}</td>
                </tr>
              );
            })}
            {rows.length === 0 && !loading && (
              <tr>
                <td colSpan={4} className="empty">
                  {mode === 'server' ? 'No changes match.' : 'Changes you make in this browser show here.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {mode === 'server' && more && (
          <div className="table-foot">
            <button className="btn" disabled={loading} onClick={() => load(history[history.length - 1]?.seq)}>
              {loading ? 'Loading…' : 'Load older changes'}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
