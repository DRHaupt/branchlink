import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { useAlerts } from '../data/store';
import { timeAgo } from '../lib/format';

export function AlertBell() {
  const { open } = useAlerts();
  const [show, setShow] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const critical = open.filter((a) => a.severity === 'critical').length;

  useEffect(() => {
    if (!show) return;
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setShow(false);
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setShow(false);
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('keydown', k);
    };
  }, [show]);

  return (
    <div className="bell" ref={ref}>
      <button className="icon-btn" onClick={() => setShow((s) => !s)} aria-label={`${open.length} open alerts`} aria-expanded={show}>
        <Bell size={16} />
        {open.length > 0 && <span className={critical ? 'bell-count critical' : 'bell-count'}>{open.length}</span>}
      </button>
      {show && (
        <div className="bell-pop">
          <div className="bell-head">
            <span className="strong-name">Alerts</span>
            <span className="muted small">{critical} critical</span>
          </div>
          {open.length === 0 ? (
            <div className="empty">No open alerts.</div>
          ) : (
            <ul>
              {open.slice(0, 6).map((a) => (
                <li key={a.key}>
                  <Link to={a.link} onClick={() => setShow(false)} className={`bell-item alert-${a.severity}`}>
                    <span className="alert-mark" />
                    <span className="bell-text">
                      <span className="bell-title">{a.title}</span>
                      <span className="muted small">{timeAgo(a.at)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link to="/alerts" className="bell-all" onClick={() => setShow(false)}>
            View all alerts
          </Link>
        </div>
      )}
    </div>
  );
}
