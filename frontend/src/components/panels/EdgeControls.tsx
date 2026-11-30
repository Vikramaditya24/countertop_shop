import type { EdgeConfig, PricingConfig } from '../../domain/types';
import { formatMoney } from '../../pricing/format';

interface Props {
  edge: EdgeConfig;
  label: string;
  config: PricingConfig;
  onChange: (patch: Partial<Omit<EdgeConfig, 'edgeId'>>) => void;
}

/** Wall / finished toggle plus profile picker for one edge. Used in the list and the drawing inspector. */
export function EdgeControls({ edge, label, config, onChange }: Props) {
  return (
    <div className="edge-controls">
      <div className="segmented small" role="radiogroup" aria-label={`${label} edge type`}>
        <button type="button" role="radio" aria-checked={edge.condition === 'wall'} className={edge.condition === 'wall' ? 'active' : ''} onClick={() => onChange({ condition: 'wall' })}>
          Wall
        </button>
        <button type="button" role="radio" aria-checked={edge.condition === 'exposed'} className={edge.condition === 'exposed' ? 'active' : ''} onClick={() => onChange({ condition: 'exposed' })}>
          Finished
        </button>
      </div>
      <select
        aria-label={`${label} edge profile`}
        value={edge.profileId}
        disabled={edge.condition === 'wall'}
        onChange={(e) => onChange({ profileId: e.target.value })}
      >
        {config.edgeProfiles.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} {p.ratePerLinearFoot === 0 ? '(included)' : `(+${formatMoney(p.ratePerLinearFoot, config.currency)}/ft)`}
          </option>
        ))}
      </select>
    </div>
  );
}
