/**
 * Validation rules for layouts and cutouts. Pure functions, no UI.
 * Limits are practical working limits for a prototype, not fabrication rules.
 */
import type { Cutout, DimensionKey, Layout, Point } from '../domain/types';
import { getDimension, getOutline } from './layout';

export const LIMITS = {
  /** Narrowest leg/run we allow, in inches. */
  minSegment: 12,
  /** Narrowest opening between the legs of a U-shape. */
  minOpening: 12,
  maxOverall: 300,
  rectangle: { minWidth: 12, minDepth: 6, maxDepth: 120 },
  minOverallDepth: 24,
};

export const CUTOUT_EDGE_CLEARANCE = 1;
export const CUTOUT_GAP = 0.5;

export interface LayoutIssue {
  /** Every field involved, so the form can show the message next to any of them. */
  fields: DimensionKey[];
  message: string;
}

const fmt = (n: number) => `${+n.toFixed(2)}`;

function range(
  layout: Layout,
  key: DimensionKey,
  label: string,
  min: number,
  max: number,
  issues: LayoutIssue[],
  related: DimensionKey[] = [],
) {
  const value = getDimension(layout, key);
  if (value === undefined || !Number.isFinite(value)) {
    issues.push({ fields: [key], message: `${label} must be a number.` });
    return;
  }
  if (max < min) {
    issues.push({ fields: [key, ...related], message: `${label} has no valid range with the other dimensions. Reduce them first.` });
  } else if (value < min) {
    issues.push({ fields: [key, ...related], message: `${label} must be at least ${fmt(min)} in.` });
  } else if (value > max) {
    issues.push({ fields: [key, ...related], message: `${label} can be at most ${fmt(max)} in.` });
  }
}

export function validateLayout(layout: Layout): LayoutIssue[] {
  const issues: LayoutIssue[] = [];
  const { minSegment, maxOverall } = LIMITS;
  switch (layout.shape) {
    case 'rectangle':
      range(layout, 'width', 'Width', LIMITS.rectangle.minWidth, maxOverall, issues);
      range(layout, 'depth', 'Depth', LIMITS.rectangle.minDepth, LIMITS.rectangle.maxDepth, issues);
      break;
    case 'l-shape':
      range(layout, 'width', 'Overall width', minSegment * 2, maxOverall, issues);
      range(layout, 'depth', 'Overall depth', LIMITS.minOverallDepth, maxOverall, issues);
      range(layout, 'runDepth', 'Run depth', minSegment, layout.depth - minSegment, issues, ['depth']);
      range(layout, 'legWidth', 'Leg width', minSegment, layout.width - minSegment, issues, ['width']);
      break;
    case 'u-shape': {
      range(layout, 'width', 'Overall width', minSegment * 2 + LIMITS.minOpening, maxOverall, issues);
      range(layout, 'depth', 'Overall depth', LIMITS.minOverallDepth, maxOverall, issues);
      range(layout, 'backDepth', 'Back run depth', minSegment, layout.depth - minSegment, issues, ['depth']);
      const legMax = (other: number) => layout.width - LIMITS.minOpening - other;
      range(layout, 'leftLegWidth', 'Left leg width', minSegment, legMax(layout.rightLegWidth), issues, ['width', 'rightLegWidth']);
      range(layout, 'rightLegWidth', 'Right leg width', minSegment, legMax(layout.leftLegWidth), issues, ['width', 'leftLegWidth']);
      break;
    }
  }
  return dedupe(issues);
}

function dedupe(issues: LayoutIssue[]): LayoutIssue[] {
  const seen = new Set<string>();
  return issues.filter((i) => (seen.has(i.message) ? false : (seen.add(i.message), true)));
}

export const isLayoutValid = (layout: Layout) => validateLayout(layout).length === 0;

// ---------- Cutouts ----------

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function cutoutRect(c: Pick<Cutout, 'x' | 'y' | 'width' | 'depth'>): Rect {
  return { x0: c.x - c.width / 2, y0: c.y - c.depth / 2, x1: c.x + c.width / 2, y1: c.y + c.depth / 2 };
}

const EPS = 1e-6;

function onSegment(pt: Point, a: Point, b: Point): boolean {
  const cross = (pt.y - a.y) * (b.x - a.x) - (pt.x - a.x) * (b.y - a.y);
  if (Math.abs(cross) > EPS) return false;
  return (
    pt.x >= Math.min(a.x, b.x) - EPS && pt.x <= Math.max(a.x, b.x) + EPS &&
    pt.y >= Math.min(a.y, b.y) - EPS && pt.y <= Math.max(a.y, b.y) + EPS
  );
}

/** Ray casting; points on the boundary count as inside. */
export function pointInPolygon(pt: Point, polygon: Point[]): boolean {
  for (let i = 0; i < polygon.length; i++) {
    if (onSegment(pt, polygon[i], polygon[(i + 1) % polygon.length])) return true;
  }
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** True when an axis-aligned rect lies fully inside a rectilinear polygon. */
export function rectInsidePolygon(rect: Rect, polygon: Point[]): boolean {
  const { x0, y0, x1, y1 } = rect;
  const xm = (x0 + x1) / 2;
  const ym = (y0 + y1) / 2;
  const samples: Point[] = [
    { x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 },
    { x: xm, y: y0 }, { x: x1, y: ym }, { x: xm, y: y1 }, { x: x0, y: ym }, { x: xm, y: ym },
  ];
  if (!samples.every((s) => pointInPolygon(s, polygon))) return false;
  // A notch corner poking into the rect means the rect crosses empty space.
  return !polygon.some((v) => v.x > x0 + EPS && v.x < x1 - EPS && v.y > y0 + EPS && v.y < y1 - EPS);
}

function rectsOverlap(a: Rect, b: Rect, gap: number): boolean {
  return a.x0 < b.x1 + gap && a.x1 > b.x0 - gap && a.y0 < b.y1 + gap && a.y1 > b.y0 - gap;
}

export type CutoutProblem = 'outside' | 'overlap';

export const CUTOUT_PROBLEM_TEXT: Record<CutoutProblem, string> = {
  outside: 'Must stay inside the countertop, at least 1 in from the edges.',
  overlap: 'Overlaps another cutout.',
};

export function getCutoutProblem(cutout: Cutout, layout: Layout, others: Cutout[]): CutoutProblem | null {
  const rect = cutoutRect(cutout);
  const inflated: Rect = {
    x0: rect.x0 - CUTOUT_EDGE_CLEARANCE, y0: rect.y0 - CUTOUT_EDGE_CLEARANCE,
    x1: rect.x1 + CUTOUT_EDGE_CLEARANCE, y1: rect.y1 + CUTOUT_EDGE_CLEARANCE,
  };
  if (!rectInsidePolygon(inflated, getOutline(layout))) return 'outside';
  if (others.some((o) => o.id !== cutout.id && rectsOverlap(rect, cutoutRect(o), CUTOUT_GAP))) return 'overlap';
  return null;
}

/**
 * Finds a free spot for a new cutout, preferring the area nearest `prefer`
 * (default: the middle of the shape). Returns null when nothing fits.
 */
export function findCutoutPlacement(
  size: { width: number; depth: number },
  layout: Layout,
  existing: Cutout[],
  prefer?: Point,
): Point | null {
  const outline = getOutline(layout);
  const target = prefer ?? polygonCentroid(outline);
  let best: { point: Point; distance: number } | null = null;
  for (let x = 0; x <= layout.width; x += 1) {
    for (let y = 0; y <= layout.depth; y += 1) {
      const distance = Math.hypot(x - target.x, y - target.y);
      if (best && distance >= best.distance) continue;
      const candidate: Cutout = { id: '__new__', typeId: '', x, y, width: size.width, depth: size.depth };
      if (getCutoutProblem(candidate, layout, existing) === null) best = { point: { x, y }, distance };
    }
  }
  return best?.point ?? null;
}

function polygonCentroid(points: Point[]): Point {
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const cross = a.x * b.y - b.x * a.y;
    area += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  return area === 0 ? points[0] : { x: cx / (3 * area), y: cy / (3 * area) };
}
