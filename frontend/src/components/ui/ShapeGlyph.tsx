import type { ShapeType } from '../../domain/types';
import { defaultLayout, getOutline } from '../../geometry/layout';

/** Small icon drawn from the same outline geometry as the main drawing. */
export function ShapeGlyph({ shape }: { shape: ShapeType }) {
  const layout = defaultLayout(shape);
  const outline = getOutline(layout);
  const sx = 30 / layout.width;
  const sy = 22 / layout.depth;
  const s = Math.min(sx, sy);
  const ox = (34 - layout.width * s) / 2;
  const oy = (26 - layout.depth * s) / 2;
  const d = outline.map((p, i) => `${i ? 'L' : 'M'}${(ox + p.x * s).toFixed(1)} ${(oy + p.y * s).toFixed(1)}`).join(' ') + 'Z';
  return (
    <svg width="34" height="26" viewBox="0 0 34 26" aria-hidden="true" focusable="false">
      <path d={d} fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}
