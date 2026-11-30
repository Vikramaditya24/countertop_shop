/**
 * Layout geometry. The drawing, the validation and the pricing engine all
 * derive their numbers from these functions, so what is drawn is what is
 * priced.
 */
import type { DimensionKey, Layout, Point, ShapeType } from '../domain/types';

export const SQ_IN_PER_SQ_FT = 144;

// ---------- Edge definitions ----------

export interface EdgeDefinition {
  id: string;
  label: string;
  /** Edges that normally sit against a wall start as "wall". */
  wallByDefault: boolean;
}

const EDGE_DEFINITIONS: Record<ShapeType, EdgeDefinition[]> = {
  rectangle: [
    { id: 'back', label: 'Back', wallByDefault: true },
    { id: 'right', label: 'Right', wallByDefault: false },
    { id: 'front', label: 'Front', wallByDefault: false },
    { id: 'left', label: 'Left', wallByDefault: false },
  ],
  // Edge i runs from outline point i to point i+1.
  'l-shape': [
    { id: 'back', label: 'Back', wallByDefault: true },
    { id: 'run-end', label: 'Run end', wallByDefault: false },
    { id: 'run-front', label: 'Run front', wallByDefault: false },
    { id: 'leg-inner', label: 'Leg inner side', wallByDefault: false },
    { id: 'leg-end', label: 'Leg end', wallByDefault: false },
    { id: 'outer-side', label: 'Outer side', wallByDefault: true },
  ],
  'u-shape': [
    { id: 'back', label: 'Back', wallByDefault: true },
    { id: 'right-outer', label: 'Right outer side', wallByDefault: true },
    { id: 'right-end', label: 'Right leg end', wallByDefault: false },
    { id: 'right-inner', label: 'Right leg inner side', wallByDefault: false },
    { id: 'inner-back', label: 'Inner back', wallByDefault: false },
    { id: 'left-inner', label: 'Left leg inner side', wallByDefault: false },
    { id: 'left-end', label: 'Left leg end', wallByDefault: false },
    { id: 'left-outer', label: 'Left outer side', wallByDefault: true },
  ],
};

export function getEdgeDefinitions(shape: ShapeType): EdgeDefinition[] {
  return EDGE_DEFINITIONS[shape];
}

// ---------- Outline ----------

/** Outline points, listed so that edge i runs from point i to point i+1. */
export function getOutline(layout: Layout): Point[] {
  switch (layout.shape) {
    case 'rectangle': {
      const { width: w, depth: d } = layout;
      return [p(0, 0), p(w, 0), p(w, d), p(0, d)];
    }
    case 'l-shape': {
      const { width: w, depth: d, runDepth: run, legWidth: leg } = layout;
      const points = [p(0, 0), p(w, 0), p(w, run), p(leg, run), p(leg, d), p(0, d)];
      return layout.mirrored ? points.map((q) => p(w - q.x, q.y)) : points;
    }
    case 'u-shape': {
      const { width: w, depth: d, backDepth: back, leftLegWidth: l, rightLegWidth: r } = layout;
      return [p(0, 0), p(w, 0), p(w, d), p(w - r, d), p(w - r, back), p(l, back), p(l, d), p(0, d)];
    }
  }
}

const p = (x: number, y: number): Point => ({ x, y });

/** Absolute polygon area in square inches (shoelace formula). */
export function polygonArea(points: Point[]): number {
  return Math.abs(signedArea(points));
}

function signedArea(points: Point[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

/** Gross countertop area in square inches. Cutouts are not deducted. */
export function getAreaSqIn(layout: Layout): number {
  return polygonArea(getOutline(layout));
}

export function getAreaSqFt(layout: Layout): number {
  return getAreaSqIn(layout) / SQ_IN_PER_SQ_FT;
}

// ---------- Edges ----------

export interface EdgeGeometry extends EdgeDefinition {
  a: Point;
  b: Point;
  /** Length in inches. */
  length: number;
  mid: Point;
  /** Unit vector pointing away from the countertop. */
  normal: Point;
}

export function getEdges(layout: Layout): EdgeGeometry[] {
  const outline = getOutline(layout);
  const definitions = getEdgeDefinitions(layout.shape);
  const clockwise = signedArea(outline) > 0; // y grows downward
  return definitions.map((definition, i) => {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    const ux = length === 0 ? 0 : dx / length;
    const uy = length === 0 ? 0 : dy / length;
    const normal = clockwise ? p(uy, -ux) : p(-uy, ux);
    return { ...definition, a, b, length, mid: p((a.x + b.x) / 2, (a.y + b.y) / 2), normal };
  });
}

// ---------- Dimension fields ----------

export interface DimensionField {
  key: DimensionKey;
  label: string;
}

export const DIMENSION_FIELDS: Record<ShapeType, DimensionField[]> = {
  rectangle: [
    { key: 'width', label: 'Width' },
    { key: 'depth', label: 'Depth' },
  ],
  'l-shape': [
    { key: 'width', label: 'Overall width' },
    { key: 'depth', label: 'Overall depth' },
    { key: 'runDepth', label: 'Run depth' },
    { key: 'legWidth', label: 'Leg width' },
  ],
  'u-shape': [
    { key: 'width', label: 'Overall width' },
    { key: 'depth', label: 'Overall depth' },
    { key: 'backDepth', label: 'Back run depth' },
    { key: 'leftLegWidth', label: 'Left leg width' },
    { key: 'rightLegWidth', label: 'Right leg width' },
  ],
};

export function getDimension(layout: Layout, key: DimensionKey): number | undefined {
  const value = (layout as unknown as Record<string, unknown>)[key];
  return typeof value === 'number' ? value : undefined;
}

export function setDimension(layout: Layout, key: DimensionKey, value: number): Layout {
  return { ...layout, [key]: value } as Layout;
}

// ---------- Defaults and conversion ----------

export const SHAPE_LABELS: Record<ShapeType, string> = {
  rectangle: 'Rectangle',
  'l-shape': 'L-shape',
  'u-shape': 'U-shape',
};

export function defaultLayout(shape: ShapeType): Layout {
  switch (shape) {
    case 'rectangle':
      return { shape, width: 96, depth: 25.5 };
    case 'l-shape':
      return { shape, width: 120, depth: 96, runDepth: 25.5, legWidth: 25.5, mirrored: false };
    case 'u-shape':
      return { shape, width: 144, depth: 108, backDepth: 25.5, leftLegWidth: 25.5, rightLegWidth: 25.5 };
  }
}

/** Switches shape, carrying over the overall width/depth when they still make sense. */
export function convertLayout(layout: Layout, shape: ShapeType, isValid: (l: Layout) => boolean): Layout {
  if (layout.shape === shape) return layout;
  const base = defaultLayout(shape);
  if (shape === 'rectangle') {
    const candidate: Layout = { ...base, width: layout.width, depth: Math.min(layout.depth, 36) };
    return isValid(candidate) ? candidate : base;
  }
  const candidate = { ...base, width: layout.width, depth: Math.max(layout.depth, 60) } as Layout;
  return isValid(candidate) ? candidate : base;
}

// ---------- Drawing annotations ----------

export interface DimensionAnnotation {
  id: string;
  a: Point;
  b: Point;
  /** Unit vector: the dimension line is drawn offset in this direction. */
  normal: Point;
  /** Inches measured between a and b. */
  value: number;
  /** "interior" dimensions measure inner edges and sit in the empty space. */
  kind: 'overall' | 'segment' | 'interior';
  /** If set, the value can be edited through this field. */
  field?: DimensionKey;
}

function mirrorAnnotation(a: DimensionAnnotation, width: number): DimensionAnnotation {
  return {
    ...a,
    a: p(width - a.a.x, a.a.y),
    b: p(width - a.b.x, a.b.y),
    normal: p(-a.normal.x, a.normal.y),
  };
}

export function getDimensionAnnotations(layout: Layout): DimensionAnnotation[] {
  const up = p(0, -1);
  const down = p(0, 1);
  const left = p(-1, 0);
  const right = p(1, 0);
  switch (layout.shape) {
    case 'rectangle': {
      const { width: w, depth: d } = layout;
      return [
        { id: 'width', a: p(0, 0), b: p(w, 0), normal: up, value: w, kind: 'overall', field: 'width' },
        { id: 'depth', a: p(w, 0), b: p(w, d), normal: right, value: d, kind: 'overall', field: 'depth' },
      ];
    }
    case 'l-shape': {
      const { width: w, depth: d, runDepth: run, legWidth: leg } = layout;
      const list: DimensionAnnotation[] = [
        { id: 'width', a: p(0, 0), b: p(w, 0), normal: up, value: w, kind: 'overall', field: 'width' },
        { id: 'depth', a: p(0, 0), b: p(0, d), normal: left, value: d, kind: 'overall', field: 'depth' },
        { id: 'runDepth', a: p(w, 0), b: p(w, run), normal: right, value: run, kind: 'segment', field: 'runDepth' },
        { id: 'legWidth', a: p(0, d), b: p(leg, d), normal: down, value: leg, kind: 'segment', field: 'legWidth' },
        { id: 'innerRun', a: p(leg, run), b: p(w, run), normal: down, value: w - leg, kind: 'interior' },
        { id: 'innerLeg', a: p(leg, run), b: p(leg, d), normal: right, value: d - run, kind: 'interior' },
      ];
      return layout.mirrored ? list.map((a) => mirrorAnnotation(a, w)) : list;
    }
    case 'u-shape': {
      const { width: w, depth: d, backDepth: back, leftLegWidth: l, rightLegWidth: r } = layout;
      return [
        { id: 'width', a: p(0, 0), b: p(w, 0), normal: up, value: w, kind: 'overall', field: 'width' },
        { id: 'depth', a: p(0, 0), b: p(0, d), normal: left, value: d, kind: 'overall', field: 'depth' },
        { id: 'backDepth', a: p(w, 0), b: p(w, back), normal: right, value: back, kind: 'segment', field: 'backDepth' },
        { id: 'leftLeg', a: p(0, d), b: p(l, d), normal: down, value: l, kind: 'segment', field: 'leftLegWidth' },
        { id: 'opening', a: p(l, d), b: p(w - r, d), normal: down, value: w - l - r, kind: 'interior' },
        { id: 'rightLeg', a: p(w - r, d), b: p(w, d), normal: down, value: r, kind: 'segment', field: 'rightLegWidth' },
        { id: 'openingDepth', a: p(l, back), b: p(l, d), normal: right, value: d - back, kind: 'interior' },
      ];
    }
  }
}

// ---------- Drag handles ----------

export interface DragHandle {
  field: DimensionKey;
  at: Point;
  axis: 'x' | 'y';
  /** +1 when dragging in the positive axis direction increases the dimension. */
  sign: 1 | -1;
}

export function getDragHandles(layout: Layout): DragHandle[] {
  switch (layout.shape) {
    case 'rectangle': {
      const { width: w, depth: d } = layout;
      return [
        { field: 'width', at: p(w, d / 2), axis: 'x', sign: 1 },
        { field: 'depth', at: p(w / 2, d), axis: 'y', sign: 1 },
      ];
    }
    case 'l-shape': {
      const { width: w, depth: d, runDepth: run, legWidth: leg } = layout;
      const handles: DragHandle[] = [
        { field: 'width', at: p(w, run / 2), axis: 'x', sign: 1 },
        { field: 'depth', at: p(leg / 2, d), axis: 'y', sign: 1 },
        { field: 'runDepth', at: p((leg + w) / 2, run), axis: 'y', sign: 1 },
        { field: 'legWidth', at: p(leg, (run + d) / 2), axis: 'x', sign: 1 },
      ];
      return layout.mirrored
        ? handles.map((h) => ({ ...h, at: p(w - h.at.x, h.at.y), sign: h.axis === 'x' ? (-h.sign as 1 | -1) : h.sign }))
        : handles;
    }
    case 'u-shape': {
      const { width: w, depth: d, backDepth: back, leftLegWidth: l, rightLegWidth: r } = layout;
      return [
        { field: 'width', at: p(w, back / 2), axis: 'x', sign: 1 },
        { field: 'depth', at: p(l / 2, d), axis: 'y', sign: 1 },
        { field: 'backDepth', at: p((l + w - r) / 2, back), axis: 'y', sign: 1 },
        { field: 'leftLegWidth', at: p(l, (back + d) / 2), axis: 'x', sign: 1 },
        { field: 'rightLegWidth', at: p(w - r, (back + d) / 2), axis: 'x', sign: -1 },
      ];
    }
  }
}
