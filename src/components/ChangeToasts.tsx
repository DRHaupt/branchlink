import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { useStore, type ChangeEntry } from '../data/store';
import { useWho } from './Who';
import { Avatar } from './ui';

const PREF = 'branchlink.changeToasts';

export function toastsEnabled() {
  try {
    return localStorage.getItem(PREF) !== 'off';
  } catch {
    return true;
  }
}
export function setToastsEnabled(on: boolean) {
  try {
    localStorage.setItem(PREF, on ? 'on' : 'off');
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event('branchlink-toast-pref'));
}

/** Short pop-ups, bottom right, when someone else changes something: who, their branch, what. */
export function ChangeToasts() {
  const { feed, state } = useStore();
  const who = useWho();
  const [shown, setShown] = useState<ChangeEntry[]>([]);
  const [enabled, setEnabled] = useState(toastsEnabled);
  const lastSeq = useRef<number | null>(null);

  useEffect(() => {
    const on = () => setEnabled(toastsEnabled());
    window.addEventListener('branchlink-toast-pref', on);
    return () => window.removeEventListener('branchlink-toast-pref', on);
  }, []);

  useEffect(() => {
    const newest = feed[0]?.seq ?? 0;
    if (lastSeq.current === null) {
      lastSeq.current = newest;
      return;
    }
    const fresh = feed.filter((c) => c.seq > (lastSeq.current ?? 0) && c.actor !== state.currentUserId);
    lastSeq.current = Math.max(lastSeq.current, newest);
    if (!enabled || fresh.length === 0) return;
    setShown((s) => [...fresh.reverse(), ...s].slice(0, 3));
  }, [feed, state.currentUserId, enabled]);

  useEffect(() => {
    if (shown.length === 0) return;
    const t = setTimeout(() => setShown((s) => s.slice(0, -1)), 7000);
    return () => clearTimeout(t);
  }, [shown]);

  if (shown.length === 0) return null;
  return (
    <div className="toasts" role="status" aria-live="polite">
      {shown.map((c) => {
        const w = who(c.actor);
        return (
          <div key={c.seq} className="toast">
            <Avatar initials={w.initials} size={24} />
            <div className="toast-main">
              <div className="toast-who">
                <span className="strong">{w.name}</span>
                {w.branch && <span className="muted"> · {w.branch}</span>}
              </div>
              <div className="toast-what">{c.link ? <Link to={c.link} onClick={() => setShown((s) => s.filter((x) => x.seq !== c.seq))}>{c.text}</Link> : c.text}</div>
            </div>
            <button className="icon-btn" aria-label="Dismiss" onClick={() => setShown((s) => s.filter((x) => x.seq !== c.seq))}>
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
