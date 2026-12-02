import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { DimensionKey, IslandPiece, Layout } from '../../domain/types';
import { WALKWAY_MIN, islandOverlapsCounter } from '../../geometry/pieces';
import { validateLayout } from '../../geometry/validation';
import { NumberField } from '../ui/NumberField';
import { Section } from '../ui/Section';
import { dimensionInputId } from './ShapeSection';

interface Props {
  island?: IslandPiece;
  mainLayout: Layout;
  /** Shortest distance between island and counter, in inches. */
  clearance: number | null;
  onAdd: () => boolean;
  onRemove: () => void;
  onDimension: (key: DimensionKey, value: number) => void;
  onPosition: (x: number, y: number) => void;
}

export function IslandSection({ island, mainLayout, clearance, onAdd, onRemove, onDimension, onPosition }: Props) {
  const [notice, setNotice] = useState<string | null>(null);

  if (!island) {
    return (
      <Section title="Island" id="island">
        <p className="hint">Add a separate, freestanding island counter, for example in the open space of an L or U. Cutouts such as a sink or cooktop can then go on the island.</p>
        <button type="button" className="btn-add wide" onClick={() => setNotice(onAdd() ? null : 'No room found for an island.')}>
          <Plus size={14} aria-hidden="true" /> Add island counter
        </button>
        <p className="notice" role="status">{notice}</p>
      </Section>
    );
  }

  const withIsland = (next: IslandPiece) => islandOverlapsCounter({ layout: mainLayout, edges: [], island: next });
  const overlapMessage = 'Would overlap the counter.';
  const validateSize = (key: DimensionKey) => (value: number) => {
    const layout = { ...island.layout, [key]: value };
    const issue = validateLayout(layout)[0]?.message;
    return issue ?? (withIsland({ ...island, layout }) ? overlapMessage : null);
  };
  const validatePosition = (x: number, y: number) => {
    if (y < 0) return 'Can’t be behind the counter’s back wall (use 0 or more).';
    if (Math.abs(x) > 600 || y > 600) return 'Position is out of range.';
    return withIsland({ ...island, x, y }) ? overlapMessage : null;
  };
  const tight = clearance !== null && clearance < WALKWAY_MIN;

  return (
    <Section title="Island" id="island" aside={<button type="button" className="link-btn" onClick={onRemove}><Trash2 size={13} aria-hidden="true" /> Remove island</button>}>
      <div className="field-grid">
        <NumberField id={dimensionInputId('width', 'island')} label="Width" value={island.layout.width} validate={validateSize('width')} onCommit={(v) => onDimension('width', v)} />
        <NumberField id={dimensionInputId('depth', 'island')} label="Depth" value={island.layout.depth} validate={validateSize('depth')} onCommit={(v) => onDimension('depth', v)} />
        <NumberField label="From counter’s left" value={island.x} validate={(v) => validatePosition(v, island.y)} onCommit={(v) => onPosition(v, island.y)} />
        <NumberField label="From back wall" value={island.y} validate={(v) => validatePosition(island.x, v)} onCommit={(v) => onPosition(island.x, v)} />
      </div>
      <p className={`hint${tight ? ' warn' : ''}`}>
        {clearance === null ? '' : `Nearest gap to the counter: ${+clearance.toFixed(1)} in${tight ? ` (walkways are usually at least ${WALKWAY_MIN} in)` : ''}.`}
        {' '}Position is the island’s back-left corner, measured from the counter’s back-left corner. Drag the island in the drawing to move it.
      </p>
    </Section>
  );
}
