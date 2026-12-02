/**
 * Countertop pieces: the main counter (rectangle / L / U) plus an optional
 * separate island. Pure geometry shared by the drawing, validation and pricing.
 */
import type { Cutout, EdgeConfig, Layout, PieceId, Point, QuoteDesign } from '../domain/types';
import type { Rect } from './validation';

/** Walkways between an island and the counter are usually at least this wide (inches). */
export const WALKWAY_MIN = 36;
/** Least gap we will place an island at automatically. Below WALKWAY_MIN the design shows a warning. */
const MIN_GAP = 12;
export const DEFAULT_ISLAND_SIZE = { width: 60, depth: 36 };

export interface Piece {
  id: PieceId;
  label: string;
  layout: Layout;
  /** Position of the piece's back-left corner in room (main counter) coordinates. */
  origin: Point;
  edges: EdgeConfig[];
  /** When an edge has no saved config: island edges default to finished, the counter follows its wall defaults. */
  finishedByDefault: boolean;
}

export function getPieces(design: Pick<QuoteDesign, 'layout' | 'edges' | 'island'>): Piece[] {
  const main: Piece = { id: 'main', label: 'Counter', layout: design.layout, origin: { x: 0, y: 0 }, edges: design.edges, finishedByDefault: false };
  if (!design.island) return [main];
  const { island } = design;
  return [main, { id: 'island', label: 'Island', layout: island.layout, origin: { x: island.x, y: island.y }, edges: island.edges, finishedByDefault: true }];
}

export const pieceOf = (cutout: Pick<Cutout, 'piece'>): PieceId => cutout.piece ?? 'main';

export function cutoutsOnPiece(cutouts: Cutout[], piece: PieceId): Cutout[] {
  return cutouts.filter((c) => pieceOf(c) === piece);
}

/** Splits a (rectilinear) layout into non-overlapping rectangles, in its own coordinates. */
export function getLayoutRects(layout: Layout): Rect[] {
  switch (layout.shape) {
    case 'rectangle':
      return [{ x0: 0, y0: 0, x1: layout.width, y1: layout.depth }];
    case 'l-shape': {
      const rects = [
        { x0: 0, y0: 0, x1: layout.width, y1: layout.runDepth },
        { x0: 0, y0: layout.runDepth, x1: layout.legWidth, y1: layout.depth },
      ];
      return layout.mirrored ? rects.map((r) => ({ x0: layout.width - r.x1, y0: r.y0, x1: layout.width - r.x0, y1: r.y1 })) : rects;
    }
    case 'u-shape': {
      const { width: w, depth: d, backDepth: b, leftLegWidth: l, rightLegWidth: r } = layout;
      return [
        { x0: 0, y0: 0, x1: w, y1: b },
        { x0: 0, y0: b, x1: l, y1: d },
        { x0: w - r, y0: b, x1: w, y1: d },
      ];
    }
  }
}

export function getPieceRects(piece: Pick<Piece, 'layout' | 'origin'>): Rect[] {
  return getLayoutRects(piece.layout).map((r) => ({ x0: r.x0 + piece.origin.x, y0: r.y0 + piece.origin.y, x1: r.x1 + piece.origin.x, y1: r.y1 + piece.origin.y }));
}

const EPS = 1e-6;

function overlapsArea(a: Rect, b: Rect): boolean {
  return a.x0 < b.x1 - EPS && a.x1 > b.x0 + EPS && a.y0 < b.y1 - EPS && a.y1 > b.y0 + EPS;
}

/** Straight-line gap between two rectangles (0 when touching). */
export function rectGap(a: Rect, b: Rect): number {
  const dx = Math.max(0, a.x0 - b.x1, b.x0 - a.x1);
  const dy = Math.max(0, a.y0 - b.y1, b.y0 - a.y1);
  return Math.hypot(dx, dy);
}

function between(counter: Rect[], island: Rect[]) {
  let overlap = false;
  let gap = Infinity;
  for (const a of counter) {
    for (const b of island) {
      if (overlapsArea(a, b)) overlap = true;
      gap = Math.min(gap, rectGap(a, b));
    }
  }
  return { overlap, gap };
}

/** True when the island covers part of the main counter. */
export function islandOverlapsCounter(design: Pick<QuoteDesign, 'layout' | 'edges' | 'island'>): boolean {
  const [main, island] = getPieces(design);
  return island ? between(getPieceRects(main), getPieceRects(island)).overlap : false;
}

/** Shortest distance (inches) between the island and the counter, or null with no island. */
export function islandClearance(design: Pick<QuoteDesign, 'layout' | 'edges' | 'island'>): number | null {
  const [main, island] = getPieces(design);
  return island ? between(getPieceRects(main), getPieceRects(island)).gap : null;
}

/** Where an island naturally goes: in the open corner/opening, or in front of a straight run. */
function preferredCenter(main: Layout, size: { width: number; depth: number }): Point {
  switch (main.shape) {
    case 'rectangle':
      return { x: main.width / 2, y: main.depth + WALKWAY_MIN + size.depth / 2 };
    case 'l-shape': {
      const x = (main.legWidth + main.width) / 2;
      return { x: main.mirrored ? main.width - x : x, y: (main.runDepth + main.depth) / 2 };
    }
    case 'u-shape':
      return { x: (main.leftLegWidth + main.width - main.rightLegWidth) / 2, y: (main.backDepth + main.depth) / 2 };
  }
}

/**
 * Finds a spot for an island of the given size that does not overlap the counter,
 * closest to the open space of the layout (the centre of a U's opening or an L's
 * open corner, or in front of a straight run), keeping at least 12 in from the
 * counter. Tight fits are allowed but flagged by the walkway warning.
 * Returns the island's back-left corner.
 */
export function findIslandPlacement(main: Layout, size: { width: number; depth: number }): Point | null {
  const target = preferredCenter(main, size);
  const counter = getLayoutRects(main);
  for (const walkway of [MIN_GAP, 0]) {
    let best: { point: Point; distance: number } | null = null;
    for (let x = 0; x <= main.width + 96; x += 2) {
      for (let y = 0; y <= main.depth + 200; y += 2) {
        const distance = Math.hypot(x + size.width / 2 - target.x, y + size.depth / 2 - target.y);
        if (best && distance >= best.distance) continue;
        const { overlap, gap } = between(counter, [{ x0: x, y0: y, x1: x + size.width, y1: y + size.depth }]);
        if (!overlap && gap >= walkway) best = { point: { x, y }, distance };
      }
    }
    if (best) return best.point;
  }
  return null;
}
