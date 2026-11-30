import type { Rental } from '../data/types';
import { fmtDateTime } from '../lib/format';
import { lifecycle } from '../lib/rentals';

/** Vertical stepper for the drawer. */
export function LifecycleSteps({ rental }: { rental: Rental }) {
  const steps = lifecycle(rental);
  return (
    <ol className="steps">
      {steps.map((s) => (
        <li key={s.key} className={`step step-${s.state}`}>
          <span className="step-mark" aria-hidden />
          <div className="step-body">
            <div className="step-head">
              <span className="step-label">{s.label}</span>
              {s.at && <span className="step-at">{fmtDateTime(s.at)}</span>}
            </div>
            {s.detail && <div className="step-detail">{s.detail}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Compact six-segment bar for table rows. */
export function LifecycleBar({ rental }: { rental: Rental }) {
  const steps = lifecycle(rental);
  const overdue = steps.some((s) => s.state === 'warn' && !s.at);
  const reached = [...steps].reverse().find((s) => s.state === 'done' || s.state === 'skipped' || (s.state === 'warn' && s.at));
  const label = overdue
    ? 'Overdue'
    : rental.status === 'reserved'
      ? 'Reserved'
      : rental.releasedAt
        ? 'Back in fleet'
        : reached?.key === 'returned'
          ? 'Awaiting inspection'
          : reached?.key === 'inspected'
            ? 'In maintenance'
            : reached?.label ?? '';
  return (
    <span className="lc-bar" title={steps.map((s) => `${s.label}: ${s.state}`).join('\n')}>
      <span className="lc-segs">
        {steps.map((s) => (
          <i key={s.key} className={`lc-${s.state}`} />
        ))}
      </span>
      <span className={overdue ? 'lc-label t-red' : 'lc-label'}>{label}</span>
    </span>
  );
}
