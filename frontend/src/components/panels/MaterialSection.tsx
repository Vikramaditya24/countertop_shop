import { RotateCcw, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { COLOR_LABELS, availableColorFamilies, filterMaterials } from '../../domain/materialFilter';
import type { ColorFamily, Material, PricingConfig } from '../../domain/types';
import { formatMoney } from '../../pricing/format';
import { MaterialThumb } from '../ui/MaterialThumb';
import { NumberField } from '../ui/NumberField';
import { Section } from '../ui/Section';

interface Props {
  materials: Material[];
  config: PricingConfig;
  selectedId: string;
  onSelect: (id: string) => void;
  /** Waste % currently applied to this quote (override or default). */
  wastePercent: number;
  wasteOverridden: boolean;
  /** null resets to the pricing config default. */
  onWaste: (percent: number | null) => void;
}

export const MAX_WASTE_PERCENT = 50;

export function MaterialSection({ materials, config, selectedId, onSelect, wastePercent, wasteOverridden, onWaste }: Props) {
  const [query, setQuery] = useState('');
  const [color, setColor] = useState<ColorFamily | 'all'>('all');
  const families = useMemo(() => availableColorFamilies(materials), [materials]);
  const visible = useMemo(() => filterMaterials(materials, query, color), [materials, query, color]);
  const selected = materials.find((m) => m.id === selectedId);
  const selectedHidden = selected !== undefined && !visible.some((m) => m.id === selectedId);
  const filtering = query.trim() !== '' || color !== 'all';

  return (
    <Section title="Material" id="material" aside={<span className="muted">{filtering ? `${visible.length} of ${materials.length}` : `${materials.length} options`}</span>}>
      <div className="search">
        <Search size={15} aria-hidden="true" />
        <input type="search" aria-label="Search materials by name, type or color" placeholder="Search name, type or color" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="chips" role="group" aria-label="Filter by color">
        <button type="button" className={`chip${color === 'all' ? ' active' : ''}`} aria-pressed={color === 'all'} onClick={() => setColor('all')}>All</button>
        {families.map((family) => (
          <button key={family} type="button" className={`chip${color === family ? ' active' : ''}`} aria-pressed={color === family} onClick={() => setColor(color === family ? 'all' : family)}>
            <i className={`dot dot-${family}`} aria-hidden="true" /> {COLOR_LABELS[family]}
          </button>
        ))}
      </div>

      {selectedHidden && selected && (
        <p className="hint" role="status">Selected: <strong>{selected.name}</strong> (hidden by the current filter)</p>
      )}

      <div className="material-list" role="radiogroup" aria-label="Material">
        {visible.map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={selectedId === m.id} className={`material${selectedId === m.id ? ' active' : ''}`} onClick={() => onSelect(m.id)} title={m.description}>
            <MaterialThumb material={m} />
            <span className="material-text">
              <span className="material-name">{m.name}</span>
              <span className="material-desc">{m.type} · {COLOR_LABELS[m.colorFamily]}</span>
            </span>
            <span className="material-rate">{formatMoney(m.ratePerSqFt, config.currency)}<small>/sq ft</small></span>
          </button>
        ))}
        {visible.length === 0 && (
          <div className="empty">
            No materials match.{' '}
            <button type="button" className="link-btn" onClick={() => { setQuery(''); setColor('all'); }}>Clear filters</button>
          </div>
        )}
      </div>
      <p className="hint">Material rates are supply-only example prices; fabrication and installation are itemized separately.</p>

      <div className="waste">
        <NumberField
          label="Estimated waste allowance"
          unit="%"
          step={1}
          value={wastePercent}
          validate={(v) => (v < 0 || v > MAX_WASTE_PERCENT ? `Enter a value from 0 to ${MAX_WASTE_PERCENT}%.` : null)}
          onCommit={onWaste}
        />
        <button type="button" className="btn btn-quiet" disabled={!wasteOverridden} onClick={() => onWaste(null)} title="Use the default waste allowance">
          <RotateCcw size={14} aria-hidden="true" /> {wasteOverridden ? `Reset to ${config.wastePercent}%` : 'Default'}
        </button>
      </div>
      <p className="hint">An estimate of extra material for cut-offs and breakage ({config.wastePercent}% by default). It is not an actual slab-yield calculation.</p>
    </Section>
  );
}
