import type { PricingConfig } from '../../domain/types';
import { formatMoney } from '../../pricing/format';
import { Section } from '../ui/Section';

interface Props {
  config: PricingConfig;
  enabledIds: string[];
  notes: string;
  onToggle: (id: string) => void;
  onNotes: (notes: string) => void;
}

export function ExtrasSection({ config, enabledIds, notes, onToggle, onNotes }: Props) {
  return (
    <Section title="Services and notes" id="extras">
      <ul className="charge-list">
        {config.optionalCharges.map((charge) => (
          <li key={charge.id}>
            <label className="check">
              <input type="checkbox" checked={enabledIds.includes(charge.id)} onChange={() => onToggle(charge.id)} />
              <span className="check-text">
                <span>{charge.name}</span>
                <span className="muted">{charge.description}</span>
              </span>
              <span className="charge-rate">
                {formatMoney(charge.rate, config.currency)}
                <small>{charge.basis === 'perSqFt' ? '/sq ft' : ' flat'}</small>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="field">
        <label htmlFor="quote-notes">Notes</label>
        <textarea id="quote-notes" rows={3} value={notes} onChange={(e) => onNotes(e.target.value)} placeholder="Site conditions, customer requests…" />
      </div>
    </Section>
  );
}
