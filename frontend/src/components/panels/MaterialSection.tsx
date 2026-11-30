import type { Material, PricingConfig } from '../../domain/types';
import { formatMoney } from '../../pricing/format';
import { Section } from '../ui/Section';

interface Props {
  materials: Material[];
  config: PricingConfig;
  selectedId: string;
  onSelect: (id: string) => void;
}

export function MaterialSection({ materials, config, selectedId, onSelect }: Props) {
  return (
    <Section title="Material" id="material">
      <div className="material-list" role="radiogroup" aria-label="Material">
        {materials.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={selectedId === m.id}
            className={`material${selectedId === m.id ? ' active' : ''}`}
            onClick={() => onSelect(m.id)}
          >
            <span className="swatch" style={{ background: m.swatch }} aria-hidden="true" />
            <span className="material-text">
              <span className="material-name">{m.name}</span>
              <span className="material-desc">{m.description}</span>
            </span>
            <span className="material-rate">{formatMoney(m.ratePerSqFt, config.currency)}<small>/sq ft</small></span>
          </button>
        ))}
      </div>
      <p className="hint">Material rates are supply-only example prices; fabrication and installation are itemized separately.</p>
    </Section>
  );
}
