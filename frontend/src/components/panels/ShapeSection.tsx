import type { DimensionKey, Layout, Placement, ShapeType } from '../../domain/types';
import { DIMENSION_FIELDS, SHAPE_LABELS, getDimension, setDimension } from '../../geometry/layout';
import { validateLayout } from '../../geometry/validation';
import { NumberField } from '../ui/NumberField';
import { Section } from '../ui/Section';
import { ShapeGlyph } from '../ui/ShapeGlyph';

interface Props {
  layout: Layout;
  placement: Placement;
  onPlacement: (placement: Placement) => void;
  onShape: (shape: ShapeType) => void;
  onDimension: (key: DimensionKey, value: number) => void;
  onMirrored: (mirrored: boolean) => void;
}

const SHAPES: ShapeType[] = ['rectangle', 'l-shape', 'u-shape'];

export function dimensionInputId(key: DimensionKey) {
  return `dim-${key}`;
}

export function ShapeSection({ layout, placement, onPlacement, onShape, onDimension, onMirrored }: Props) {
  const validate = (key: DimensionKey) => (value: number) => {
    const issues = validateLayout(setDimension(layout, key, value));
    return (issues.find((i) => i.fields.includes(key)) ?? issues[0])?.message ?? null;
  };
  return (
    <Section title="Shape and dimensions" id="shape">
      <div className="segmented shapes" role="radiogroup" aria-label="Countertop shape">
        {SHAPES.map((shape) => (
          <button
            key={shape}
            type="button"
            role="radio"
            aria-checked={layout.shape === shape}
            className={layout.shape === shape ? 'active' : ''}
            onClick={() => onShape(shape)}
          >
            <ShapeGlyph shape={shape} />
            <span>{SHAPE_LABELS[shape]}</span>
          </button>
        ))}
      </div>

      <div className="segmented small" role="radiogroup" aria-label="Placement">
        <button type="button" role="radio" aria-checked={placement === 'against-walls'} className={placement === 'against-walls' ? 'active' : ''} onClick={() => onPlacement('against-walls')}>Against walls</button>
        <button type="button" role="radio" aria-checked={placement === 'island'} className={placement === 'island' ? 'active' : ''} onClick={() => onPlacement('island')}>Island</button>
      </div>
      {placement === 'island' && <p className="hint">Freestanding: every edge starts as finished. You can still mark any edge as Wall.</p>}

      <div className="field-grid">
        {DIMENSION_FIELDS[layout.shape].map((field) => (
          <NumberField
            key={`${layout.shape}-${field.key}`}
            id={dimensionInputId(field.key)}
            label={field.label}
            value={getDimension(layout, field.key) ?? 0}
            validate={validate(field.key)}
            onCommit={(v) => onDimension(field.key, v)}
          />
        ))}
      </div>

      {layout.shape === 'l-shape' && (
        <label className="check">
          <input type="checkbox" checked={layout.mirrored} onChange={(e) => onMirrored(e.target.checked)} />
          Leg on the right side
        </label>
      )}
      <p className="hint">All measurements in inches. Drag the round handles on the drawing, or use ↑ ↓ in a field (Shift for bigger steps).</p>
    </Section>
  );
}
