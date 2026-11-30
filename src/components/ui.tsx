import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { Tone } from '../lib/meta';
import { exceptionStatusMeta, priorityMeta, readinessMeta, rentalStatusMeta } from '../lib/meta';
import type { ExceptionStatus, Priority, Readiness, RentalStatus } from '../data/types';

export function Pill({ tone, children, dot = true }: { tone: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={`pill pill-${tone}`}>
      {dot && <span className="pill-dot" />}
      {children}
    </span>
  );
}

export function ReadinessPill({ value, short }: { value: Readiness; short?: boolean }) {
  const m = readinessMeta[value];
  return (
    <span className={`pill pill-${m.tone} pill-r-${value}`} title={m.label}>
      <span className="pill-dot" />
      {short ? m.short : m.label}
    </span>
  );
}

export function RentalPill({ value }: { value: RentalStatus }) {
  return (
    <Pill tone="slate" dot={false}>
      {rentalStatusMeta[value].label}
    </Pill>
  );
}

export function ExStatusPill({ value }: { value: ExceptionStatus }) {
  const m = exceptionStatusMeta[value];
  return <Pill tone={m.tone}>{m.label}</Pill>;
}

export function PriorityTag({ value }: { value: Priority }) {
  const m = priorityMeta[value];
  return <span className={`prio prio-${value}`}>{m.label}</span>;
}

export function PageHeader({ title, meta, actions }: { title: ReactNode; meta?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-header">
      <div>
        <h1>{title}</h1>
        {meta && <div className="page-meta">{meta}</div>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, flush }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; flush?: boolean }) {
  return (
    <section className="card">
      {(title || actions) && (
        <header className="card-head">
          <h2>{title}</h2>
          {actions}
        </header>
      )}
      <div className={flush ? 'card-body flush' : 'card-body'}>{children}</div>
    </section>
  );
}

export function Modal({
  title,
  onClose,
  children,
  footer,
  width = 480,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', k);
    return () => {
      window.removeEventListener('keydown', k);
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        className="modal"
        style={{ maxWidth: width }}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function KV({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="kv">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Avatar({ initials, size = 22 }: { initials: string; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {initials}
    </span>
  );
}

export function Freshness({ level }: { level: 'fresh' | 'aging' | 'stale' }) {
  const label = { fresh: 'Current', aging: 'Aging', stale: 'Stale' }[level];
  return <span className={`fresh fresh-${level}`} title="Time since last confirmed update">{label}</span>;
}
