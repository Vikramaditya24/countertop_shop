import { type KeyboardEvent, type PointerEvent, useMemo, useRef } from 'react';
import type { Cutout, CutoutType, DimensionKey, EdgeConfig, Layout, Material, PieceId, PricingConfig, Point } from '../../domain/types';
import { useElementSize } from '../../hooks/useElementSize';
import {
  type DimensionAnnotation,
  type DragHandle,
  getDimension,
  getDimensionAnnotations,
  getDragHandles,
  getEdges,
  getOutline,
} from '../../geometry/layout';
import { type Piece, cutoutsOnPiece, pieceOf } from '../../geometry/pieces';
import { type CutoutProblem, cutoutRect, getCutoutProblem } from '../../geometry/validation';
import { formatInches } from '../../pricing/format';
import type { Selection } from './selection';

const PAD = { top: 58, right: 84, bottom: 66, left: 84 };
const MAX_SCALE = 9; // px per inch
const DIM_OFFSET = 30;
const WALL_BAND = 10;
const NUDGE = 0.25;

const snapTo = (value: number, step: number) => Math.round(value / step) * step;

interface Props {
  /** The main counter and, when present, the separate island. */
  pieces: Piece[];
  cutouts: Cutout[];
  config: PricingConfig;
  material?: Material;
  selection: Selection;
  onSelect: (selection: Selection) => void;
  onDimensionChange: (piece: PieceId, key: DimensionKey, value: number) => void;
  /** Whether a drag may set this dimension (valid size, no overlap with the other piece). */
  isDimensionAllowed: (piece: PieceId, key: DimensionKey, value: number) => boolean;
  onFocusDimension: (piece: PieceId, key: DimensionKey) => void;
  onMoveCutout: (id: string, x: number, y: number) => void;
  onRemoveCutout: (id: string) => void;
  onMoveIsland: (x: number, y: number) => void;
  isIslandPositionAllowed: (x: number, y: number) => boolean;
}

export function CounterDrawing(props: Props) {
  const { pieces, cutouts, config, material, selection, onSelect } = props;
  const [wrapRef, size] = useElementSize<HTMLDivElement>();
  const islandDrag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  const geometry = useMemo(
    () =>
      pieces.map((piece) => ({
        piece,
        outline: getOutline(piece.layout),
        edges: getEdges(piece.layout),
        dimensions: getDimensionAnnotations(piece.layout),
        handles: getDragHandles(piece.layout),
      })),
    [pieces],
  );

  // Fit every piece in the room into the stage.
  const x0 = Math.min(...pieces.map((p) => p.origin.x));
  const y0 = Math.min(...pieces.map((p) => p.origin.y));
  const x1 = Math.max(...pieces.map((p) => p.origin.x + p.layout.width));
  const y1 = Math.max(...pieces.map((p) => p.origin.y + p.layout.depth));
  const availW = Math.max(size.width - PAD.left - PAD.right, 60);
  const availH = Math.max(size.height - PAD.top - PAD.bottom, 60);
  const scale = Math.min(availW / (x1 - x0), availH / (y1 - y0), MAX_SCALE);
  const originX = PAD.left + (availW - (x1 - x0) * scale) / 2 - x0 * scale;
  const originY = PAD.top + (availH - (y1 - y0) * scale) / 2 - y0 * scale;
  const toPx = (piece: Piece) => (pt: Point): Point => ({ x: originX + (pt.x + piece.origin.x) * scale, y: originY + (pt.y + piece.origin.y) * scale });
  const path = (points: Point[]) => points.map((pt, i) => `${i ? 'L' : 'M'}${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`).join(' ') + ' Z';

  const edgeConfig = (piece: Piece, id: string, wallByDefault: boolean): EdgeConfig =>
    piece.edges.find((e) => e.edgeId === id) ?? { edgeId: id, condition: !piece.finishedByDefault && wallByDefault ? 'wall' : 'exposed', profileId: config.defaultEdgeProfileId };
  const profileFor = (id: string) => config.edgeProfiles.find((p) => p.id === id);
  const typeFor = (id: string) => config.cutoutTypes.find((t) => t.id === id);

  const problems = useMemo(() => {
    const map = new Map<string, CutoutProblem>();
    for (const piece of pieces) {
      const here = cutoutsOnPiece(cutouts, piece.id);
      for (const c of here) {
        const problem = getCutoutProblem(c, piece.layout, here);
        if (problem) map.set(c.id, problem);
      }
    }
    return map;
  }, [cutouts, pieces]);

  const selectedEdge = selection?.kind === 'edge'
    ? (() => {
        const g = geometry.find((x) => x.piece.id === selection.piece);
        const edge = g?.edges.find((e) => e.id === selection.id);
        return g && edge ? { g, edge } : undefined;
      })()
    : undefined;

  const island = pieces.find((p) => p.id === 'island');
  const moveIsland = (x: number, y: number) => {
    if (!island) return;
    const free = (nx: number, ny: number) => props.isIslandPositionAllowed(nx, ny);
    if (free(x, y)) props.onMoveIsland(x, y);
    else if (free(x, island.origin.y)) props.onMoveIsland(x, island.origin.y); // slide along the counter
    else if (free(island.origin.x, y)) props.onMoveIsland(island.origin.x, y);
  };

  return (
    <div ref={wrapRef} className="drawing-wrap">
      {size.width > 0 && (
        <svg
          className="drawing"
          width={size.width}
          height={size.height}
          viewBox={`0 0 ${size.width} ${size.height}`}
          preserveAspectRatio="xMidYMid meet"
          role="group"
          aria-label={`Countertop drawing${island ? ' with island' : ''}`}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) onSelect(null);
          }}
        >
          <defs>
            <pattern id="wall-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="6" stroke="var(--wall)" strokeWidth="1.4" />
            </pattern>
          </defs>

          {geometry.map(({ piece, outline, edges: pieceEdges }) => {
            const px = toPx(piece);
            const isIsland = piece.id === 'island';
            const tl = px({ x: 0, y: 0 });
            return (
              <g key={`piece-${piece.id}`}>
                {/* Walls: hatched band outside every wall edge */}
                {pieceEdges.map((edge) => {
                  if (edgeConfig(piece, edge.id, edge.wallByDefault).condition !== 'wall') return null;
                  const a = px(edge.a);
                  const b = px(edge.b);
                  const o = { x: edge.normal.x * WALL_BAND, y: edge.normal.y * WALL_BAND };
                  return (
                    <path
                      key={`wall-${edge.id}`}
                      d={path([a, b, { x: b.x + o.x, y: b.y + o.y }, { x: a.x + o.x, y: a.y + o.y }])}
                      fill="url(#wall-hatch)"
                      stroke="var(--wall)"
                      strokeWidth="1"
                    />
                  );
                })}

                {/* Countertop (the island can be dragged and nudged) */}
                <path
                  className={isIsland ? 'piece-island' : undefined}
                  d={path(outline.map(px))}
                  fill={material?.swatch ?? 'var(--stone)'}
                  stroke="var(--ink)"
                  strokeWidth="1.5"
                  strokeLinejoin="miter"
                  tabIndex={isIsland ? 0 : undefined}
                  role={isIsland ? 'button' : undefined}
                  aria-label={isIsland ? 'Island counter. Drag to move, or use arrow keys.' : undefined}
                  onPointerDown={isIsland ? (e: PointerEvent<SVGPathElement>) => {
                    e.stopPropagation();
                    onSelect(null);
                    e.currentTarget.setPointerCapture(e.pointerId);
                    islandDrag.current = { x: e.clientX, y: e.clientY, ox: piece.origin.x, oy: piece.origin.y };
                  } : undefined}
                  onPointerMove={isIsland ? (e: PointerEvent<SVGPathElement>) => {
                    const d = islandDrag.current;
                    if (!d) return;
                    const x = snapTo(d.ox + (e.clientX - d.x) / scale, 1);
                    const y = snapTo(d.oy + (e.clientY - d.y) / scale, 1);
                    if (x !== piece.origin.x || y !== piece.origin.y) moveIsland(x, y);
                  } : undefined}
                  onPointerUp={isIsland ? () => { islandDrag.current = null; } : undefined}
                  onPointerCancel={isIsland ? () => { islandDrag.current = null; } : undefined}
                  onKeyDown={isIsland ? (e: KeyboardEvent<SVGPathElement>) => {
                    const step = e.shiftKey ? 6 : 1;
                    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
                    if (moves[e.key]) {
                      e.preventDefault();
                      moveIsland(piece.origin.x + moves[e.key][0], piece.origin.y + moves[e.key][1]);
                    }
                  } : undefined}
                />
                {isIsland && piece.layout.width * scale > 80 && (
                  <text className="svg-chip island-chip" x={tl.x + 10} y={tl.y + 16} pointerEvents="none">Island</text>
                )}

                {/* Premium edge profiles, drawn just inside the outline */}
                {pieceEdges.map((edge) => {
                  const cfg = edgeConfig(piece, edge.id, edge.wallByDefault);
                  const profile = profileFor(cfg.profileId);
                  if (cfg.condition !== 'exposed' || !profile || profile.ratePerLinearFoot === 0) return null;
                  const a = px(edge.a);
                  const b = px(edge.b);
                  const inset = 3.5;
                  const isSelected = selectedEdge?.g.piece.id === piece.id && selectedEdge.edge.id === edge.id;
                  return (
                    <g key={`profile-${edge.id}`} pointerEvents="none">
                      <line
                        x1={a.x - edge.normal.x * inset} y1={a.y - edge.normal.y * inset}
                        x2={b.x - edge.normal.x * inset} y2={b.y - edge.normal.y * inset}
                        stroke="var(--premium)" strokeWidth="3" strokeLinecap="butt"
                      />
                      {edge.length * scale > 110 && !isSelected && (
                        <text
                          className="svg-chip premium-chip"
                          x={(a.x + b.x) / 2 - edge.normal.x * 17}
                          y={(a.y + b.y) / 2 - edge.normal.y * 17}
                          textAnchor="middle" dominantBaseline="central"
                        >
                          {profile.name}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* Selected edge highlight */}
          {selectedEdge && (
            <line
              pointerEvents="none"
              x1={toPx(selectedEdge.g.piece)(selectedEdge.edge.a).x} y1={toPx(selectedEdge.g.piece)(selectedEdge.edge.a).y}
              x2={toPx(selectedEdge.g.piece)(selectedEdge.edge.b).x} y2={toPx(selectedEdge.g.piece)(selectedEdge.edge.b).y}
              stroke="var(--accent)" strokeWidth="5" strokeLinecap="round" opacity="0.9"
            />
          )}

          {/* Edge hit areas (keyboard + pointer) */}
          {geometry.map(({ piece, edges: pieceEdges }) =>
            pieceEdges.map((edge) => {
              const px = toPx(piece);
              const a = px(edge.a);
              const b = px(edge.b);
              const cfg = edgeConfig(piece, edge.id, edge.wallByDefault);
              const select = () => onSelect({ kind: 'edge', piece: piece.id, id: edge.id });
              const name = `${pieces.length > 1 ? `${piece.label} ` : ''}${edge.label}`;
              return (
                <line
                  key={`hit-${piece.id}-${edge.id}`}
                  className="edge-hit"
                  x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                  tabIndex={0}
                  role="button"
                  aria-label={`${name} edge, ${formatInches(edge.length)}, ${cfg.condition === 'wall' ? 'against wall' : `finished with ${profileFor(cfg.profileId)?.name ?? 'unknown'} profile`}`}
                  aria-pressed={selection?.kind === 'edge' && selection.piece === piece.id && selection.id === edge.id}
                  onPointerDown={(e) => { e.stopPropagation(); select(); }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(); }
                    if (e.key === 'Escape') onSelect(null);
                  }}
                />
              );
            }),
          )}

          {/* Cutouts, each in its own piece's coordinates */}
          {cutouts.map((cutout) => {
            const piece = pieces.find((p) => p.id === pieceOf(cutout)) ?? pieces[0];
            return (
              <CutoutShape
                key={cutout.id}
                cutout={cutout}
                type={typeFor(cutout.typeId)}
                scale={scale}
                toPx={toPx(piece)}
                selected={selection?.kind === 'cutout' && selection.id === cutout.id}
                problem={problems.get(cutout.id)}
                layout={piece.layout}
                all={cutoutsOnPiece(cutouts, piece.id)}
                onSelect={() => onSelect({ kind: 'cutout', id: cutout.id })}
                onMove={props.onMoveCutout}
                onRemove={() => props.onRemoveCutout(cutout.id)}
                onDeselect={() => onSelect(null)}
              />
            );
          })}

          {/* Selected edge label, above cutouts */}
          {selectedEdge && (() => {
            const { g, edge } = selectedEdge;
            const cfg = edgeConfig(g.piece, edge.id, edge.wallByDefault);
            const profile = cfg.condition === 'wall' ? 'Wall' : profileFor(cfg.profileId)?.name ?? '';
            const m = toPx(g.piece)(edge.mid);
            return (
              <text className="svg-chip accent-chip" pointerEvents="none" x={m.x - edge.normal.x * 24} y={m.y - edge.normal.y * 24} textAnchor="middle" dominantBaseline="central">
                {edge.label} · {formatInches(edge.length)} · {profile}
              </text>
            );
          })()}

          {/* Dimensions */}
          {geometry.map(({ piece, dimensions }) =>
            dimensions.map((ann) => (
              <DimensionLine key={`${piece.id}-${ann.id}`} ann={ann} toPx={toPx(piece)} onActivate={(k) => props.onFocusDimension(piece.id, k)} />
            )),
          )}

          {/* Drag handles */}
          {geometry.map(({ piece, handles }) =>
            handles.map((handle) => (
              <Handle
                key={`${piece.id}-${handle.field}`}
                handle={handle}
                layout={piece.layout}
                scale={scale}
                toPx={toPx(piece)}
                onChange={(k, v) => props.onDimensionChange(piece.id, k, v)}
                isAllowed={(k, v) => props.isDimensionAllowed(piece.id, k, v)}
              />
            )),
          )}
        </svg>
      )}
    </div>
  );
}

// ---------- Dimension line ----------

function DimensionLine({ ann, toPx, onActivate }: { ann: DimensionAnnotation; toPx: (p: Point) => Point; onActivate: (k: DimensionKey) => void }) {
  const a = toPx(ann.a);
  const b = toPx(ann.b);
  const n = ann.normal;
  const a2 = { x: a.x + n.x * DIM_OFFSET, y: a.y + n.y * DIM_OFFSET };
  const b2 = { x: b.x + n.x * DIM_OFFSET, y: b.y + n.y * DIM_OFFSET };
  const len = Math.hypot(b2.x - a2.x, b2.y - a2.y) || 1;
  const u = { x: (b2.x - a2.x) / len, y: (b2.y - a2.y) / len };
  const tick = { x: (u.x + n.x) * 3.6, y: (u.y + n.y) * 3.6 };
  const mid = { x: (a2.x + b2.x) / 2, y: (a2.y + b2.y) / 2 };
  const interior = ann.kind === 'interior';
  const field = ann.field;
  const stroke = interior ? 'var(--dim-interior)' : 'var(--dim)';
  const label = formatInches(ann.value);
  return (
    <g className={`dimension${field ? ' editable' : ''}${interior ? ' interior' : ''}`} stroke={stroke} fill="none" strokeWidth="1">
      <line x1={a.x + n.x * 4} y1={a.y + n.y * 4} x2={a2.x + n.x * 5} y2={a2.y + n.y * 5} opacity="0.7" />
      <line x1={b.x + n.x * 4} y1={b.y + n.y * 4} x2={b2.x + n.x * 5} y2={b2.y + n.y * 5} opacity="0.7" />
      <line x1={a2.x} y1={a2.y} x2={b2.x} y2={b2.y} strokeDasharray={interior ? '4 3' : undefined} />
      <line x1={a2.x - tick.x} y1={a2.y - tick.y} x2={a2.x + tick.x} y2={a2.y + tick.y} strokeWidth="1.5" />
      <line x1={b2.x - tick.x} y1={b2.y - tick.y} x2={b2.x + tick.x} y2={b2.y + tick.y} strokeWidth="1.5" />
      <text
        className="dim-text"
        x={mid.x} y={mid.y} textAnchor="middle" dominantBaseline="central"
        fill={interior ? 'var(--dim-interior)' : 'var(--ink)'} stroke="none"
        role={field ? 'button' : undefined}
        tabIndex={field ? 0 : undefined}
        aria-label={field ? `Edit ${ann.id}, currently ${label}` : undefined}
        onClick={field ? () => onActivate(field) : undefined}
        onKeyDown={field ? (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onActivate(field); } } : undefined}
      >
        {label}
      </text>
    </g>
  );
}

// ---------- Resize handle ----------

function Handle({ handle, layout, scale, toPx, onChange, isAllowed }: {
  handle: DragHandle; layout: Layout; scale: number; toPx: (p: Point) => Point; onChange: (k: DimensionKey, v: number) => void; isAllowed: (k: DimensionKey, v: number) => boolean;
}) {
  const drag = useRef<{ start: number; x: number; y: number } | null>(null);
  const at = toPx(handle.at);
  const onDown = (e: PointerEvent<SVGGElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { start: getDimension(layout, handle.field) ?? 0, x: e.clientX, y: e.clientY };
  };
  const onMove = (e: PointerEvent<SVGGElement>) => {
    const d = drag.current;
    if (!d) return;
    const deltaPx = handle.axis === 'x' ? e.clientX - d.x : e.clientY - d.y;
    const value = snapTo(d.start + (handle.sign * deltaPx) / scale, 0.5);
    if (value !== getDimension(layout, handle.field) && isAllowed(handle.field, value)) {
      onChange(handle.field, value);
    }
  };
  return (
    <g
      className={`handle ${handle.axis === 'x' ? 'handle-x' : 'handle-y'}`}
      transform={`translate(${at.x} ${at.y})`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={() => { drag.current = null; }}
      onPointerCancel={() => { drag.current = null; }}
      aria-hidden="true"
    >
      <circle r="14" fill="transparent" />
      <circle className="handle-dot" r="6.5" />
      {handle.axis === 'x' ? <path d="M-2.6 0h5.2M-1 -1.8L-2.6 0L-1 1.8M1 -1.8L2.6 0L1 1.8" /> : <path d="M0 -2.6v5.2M-1.8 -1L0 -2.6L1.8 -1M-1.8 1L0 2.6L1.8 1" />}
    </g>
  );
}

// ---------- Cutout ----------

function CutoutShape({ cutout, type, scale, toPx, selected, problem, layout, all, onSelect, onMove, onRemove, onDeselect }: {
  cutout: Cutout; type?: CutoutType; scale: number; toPx: (p: Point) => Point; selected: boolean; problem?: CutoutProblem;
  layout: Layout; all: Cutout[]; onSelect: () => void; onMove: (id: string, x: number, y: number) => void; onRemove: () => void; onDeselect: () => void;
}) {
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const appearance = type?.appearance ?? 'sink';
  const r = cutoutRect(cutout);
  const tl = toPx({ x: r.x0, y: r.y0 });
  const w = cutout.width * scale;
  const h = cutout.depth * scale;
  const center = toPx({ x: cutout.x, y: cutout.y });
  const isHole = appearance === 'hole';
  const holeR = Math.max(w / 2, 4.5);
  const label = (type?.name ?? 'Cutout').replace(/ cutout$/i, '');

  const tryMove = (x: number, y: number) => {
    const free = (nx: number, ny: number) => getCutoutProblem({ ...cutout, x: nx, y: ny }, layout, all) === null;
    if (free(x, y)) onMove(cutout.id, x, y);
    else if (free(x, cutout.y)) onMove(cutout.id, x, cutout.y); // slide along an obstacle
    else if (free(cutout.x, y)) onMove(cutout.id, cutout.x, y);
  };
  const onDown = (e: PointerEvent<SVGGElement>) => {
    e.stopPropagation();
    onSelect();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, ox: cutout.x, oy: cutout.y };
  };
  const onMovePointer = (e: PointerEvent<SVGGElement>) => {
    const d = drag.current;
    if (!d) return;
    const x = snapTo(d.ox + (e.clientX - d.x) / scale, NUDGE);
    const y = snapTo(d.oy + (e.clientY - d.y) / scale, NUDGE);
    if (x !== cutout.x || y !== cutout.y) tryMove(x, y);
  };
  const onKey = (e: KeyboardEvent<SVGGElement>) => {
    const step = e.shiftKey ? 1 : NUDGE;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[e.key]) {
      e.preventDefault();
      tryMove(cutout.x + moves[e.key][0], cutout.y + moves[e.key][1]);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      onRemove();
    } else if (e.key === 'Escape') onDeselect();
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(); }
  };

  const cls = `cutout${selected ? ' selected' : ''}${problem ? ' problem' : ''}`;
  return (
    <g
      className={cls}
      tabIndex={0}
      role="button"
      aria-label={`${label}, ${cutout.width} by ${cutout.depth} inches${problem ? ', does not fit' : ''}`}
      onPointerDown={onDown}
      onPointerMove={onMovePointer}
      onPointerUp={() => { drag.current = null; }}
      onPointerCancel={() => { drag.current = null; }}
      onKeyDown={onKey}
      onFocus={onSelect}
    >
      {isHole ? (
        <>
          <circle className="cutout-body" cx={center.x} cy={center.y} r={holeR} />
          <circle className="cutout-detail" cx={center.x} cy={center.y} r={Math.max(holeR - 3, 1.5)} />
          {selected && <circle className="cutout-ring" cx={center.x} cy={center.y} r={holeR + 5} />}
        </>
      ) : (
        <>
          <rect className="cutout-body" x={tl.x} y={tl.y} width={w} height={h} rx={appearance === 'sink' ? 7 : 3} />
          {appearance === 'sink' && (
            <>
              <rect className="cutout-detail" x={tl.x + 6} y={tl.y + 6} width={Math.max(w - 12, 0)} height={Math.max(h - 12, 0)} rx={5} />
              <circle className="cutout-detail" cx={center.x} cy={center.y} r={Math.min(4, h / 6)} />
            </>
          )}
          {appearance === 'cooktop' &&
            [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]].map(([fx, fy], i) => (
              <circle key={i} className="cutout-detail" cx={center.x + fx * w} cy={center.y + fy * h} r={Math.min(w, h) * 0.16} />
            ))}
          {w > 84 && h > 36 && (
            <text className="cutout-label" x={center.x} y={tl.y + h - 12 > center.y + 10 ? tl.y + h - 12 : center.y + 16} textAnchor="middle">
              {label}
            </text>
          )}
          {selected && <rect className="cutout-ring" x={tl.x - 4} y={tl.y - 4} width={w + 8} height={h + 8} rx={9} />}
        </>
      )}
    </g>
  );
}
