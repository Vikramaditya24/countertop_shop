import type { EdgeConfig, PieceId, PricingConfig } from '../../domain/types';
import type { EdgeGeometry } from '../../geometry/layout';
import { formatInches } from '../../pricing/format';
import type { Selection } from '../drawing/selection';
import { Section } from '../ui/Section';
import { EdgeControls } from './EdgeControls';

interface Props {
  piece: PieceId;
  title: string;
  /** Island edges default to finished when no config exists. */
  finishedByDefault: boolean;
  edges: EdgeGeometry[];
  configs: EdgeConfig[];
  config: PricingConfig;
  selection: Selection;
  onSelect: (s: Selection) => void;
  onPatch: (edgeId: string, patch: Partial<Omit<EdgeConfig, 'edgeId'>>) => void;
  onSetAllFinished: (profileId: string) => void;
}

export function EdgesSection({ piece, title, finishedByDefault, edges, configs, config, selection, onSelect, onPatch, onSetAllFinished }: Props) {
  const rows = edges.map((geometry) => ({
    geometry,
    cfg: configs.find((c) => c.edgeId === geometry.id) ?? { edgeId: geometry.id, condition: !finishedByDefault && geometry.wallByDefault ? 'wall' as const : 'exposed' as const, profileId: config.defaultEdgeProfileId },
  }));
  const finishedCount = rows.filter((r) => r.cfg.condition === 'exposed').length;
  const finishedProfiles = new Set(rows.filter((r) => r.cfg.condition === 'exposed').map((r) => r.cfg.profileId));
  const sharedProfile = finishedProfiles.size === 1 ? [...finishedProfiles][0] : '';

  return (
    <Section title={title} id={`edges-${piece}`}>
      <p className="hint">Only finished edges are charged for a profile. Mark edges against a wall as “Wall”. Click an edge in the drawing to select it.</p>
      <div className="field">
        <label htmlFor={`all-edges-${piece}`}>Profile for all finished edges</label>
        <select
          id={`all-edges-${piece}`}
          value={sharedProfile}
          disabled={finishedCount === 0}
          onChange={(e) => onSetAllFinished(e.target.value)}
        >
          {sharedProfile === '' && <option value="" disabled>Mixed</option>}
          {config.edgeProfiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      <ul className="edge-list">
        {rows.map(({ geometry, cfg }) => {
          const selected = selection?.kind === 'edge' && selection.piece === piece && selection.id === geometry.id;
          return (
            <li key={geometry.id} className={selected ? 'selected' : ''}>
              <button type="button" className="edge-name" aria-pressed={selected} onClick={() => onSelect({ kind: 'edge', piece, id: geometry.id })}>
                <span>{geometry.label}</span>
                <span className="muted">{formatInches(geometry.length)}</span>
              </button>
              <EdgeControls edge={cfg} label={geometry.label} config={config} onChange={(patch) => onPatch(geometry.id, patch)} />
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
