import { Check, Minus, TriangleAlert } from 'lucide-react';
import type { DeliveryCheck, Factor } from '../lib/confidence';
import { confidenceMeta, fmtWindow } from '../lib/confidence';
import { Pill } from './ui';

export function ConfidencePill({ value }: { value: DeliveryCheck['confidence'] }) {
  const m = confidenceMeta[value];
  return <Pill tone={m.tone}>{m.label}</Pill>;
}

export function FactorList({ factors }: { factors: Factor[] }) {
  return (
    <ul className="factors">
      {factors.map((f) => (
        <li key={f.key} className={`factor factor-${f.status}`}>
          <span className="factor-icon" aria-hidden>
            {f.status === 'ok' ? <Check size={13} /> : f.status === 'warn' ? <TriangleAlert size={13} /> : <Minus size={13} />}
          </span>
          <span className="factor-label">{f.label}</span>
          <span className="factor-detail">{f.detail}</span>
        </li>
      ))}
    </ul>
  );
}

/** The "Available / Delivery window / Confidence" summary block. */
export function DeliverySummary({ check }: { check: DeliveryCheck }) {
  return (
    <div className="delivery-summary">
      <div>
        <div className="ds-label">Delivery window</div>
        <div className="ds-value">{check.window ? fmtWindow(check.window) : 'No window available'}</div>
        {check.window && check.shiftedDays > 0 && (
          <div className="ds-sub">
            {check.shiftedDays} {check.shiftedDays === 1 ? 'day' : 'days'} after the requested date
          </div>
        )}
      </div>
      <div>
        <div className="ds-label">Confidence</div>
        <div className="ds-value">
          <ConfidencePill value={check.confidence} />
        </div>
      </div>
    </div>
  );
}
