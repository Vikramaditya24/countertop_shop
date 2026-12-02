import { describe, expect, it } from 'vitest';
import type { LShapeLayout } from '../domain/types';
import { defaultLayout } from './layout';
import { DEFAULT_ISLAND_SIZE, findIslandPlacement, getLayoutRects, islandClearance, islandOverlapsCounter, rectGap, WALKWAY_MIN } from './pieces';
import { polygonArea } from './layout';
import { getOutline } from './layout';

const area = (rects: { x0: number; y0: number; x1: number; y1: number }[]) => rects.reduce((s, r) => s + (r.x1 - r.x0) * (r.y1 - r.y0), 0);
const edges = [] as never[];
const design = (layout: ReturnType<typeof defaultLayout>, x: number, y: number, width = 60, depth = 36) =>
  ({ layout, edges, island: { layout: { shape: 'rectangle' as const, width, depth }, x, y, edges } });

describe('layout rectangles', () => {
  it('decompose each shape into rectangles with the same total area as its outline', () => {
    for (const layout of [defaultLayout('rectangle'), defaultLayout('l-shape'), { ...(defaultLayout('l-shape') as LShapeLayout), mirrored: true }, defaultLayout('u-shape')]) {
      expect(area(getLayoutRects(layout))).toBeCloseTo(polygonArea(getOutline(layout)), 6);
    }
  });
});

describe('island vs counter', () => {
  const rect = defaultLayout('rectangle'); // 96 x 25.5
  it('measures the gap and detects overlap', () => {
    expect(rectGap({ x0: 0, y0: 0, x1: 10, y1: 10 }, { x0: 20, y0: 0, x1: 30, y1: 10 })).toBe(10);
    expect(islandClearance(design(rect, 10, 25.5 + 40))).toBeCloseTo(40);
    expect(islandOverlapsCounter(design(rect, 10, 10))).toBe(true);
    expect(islandOverlapsCounter(design(rect, 10, 25.5))).toBe(false); // touching is allowed
    expect(islandClearance(design(rect, 10, 25.5))).toBe(0);
  });
  it('treats the empty corner of an L as free space but the leg as occupied', () => {
    const l = defaultLayout('l-shape'); // 120x96, run 25.5, leg 25.5
    expect(islandOverlapsCounter(design(l, 60, 50))).toBe(false);
    expect(islandOverlapsCounter(design(l, 10, 50))).toBe(true); // on the leg
    const mirrored = { ...(l as LShapeLayout), mirrored: true };
    expect(islandOverlapsCounter(design(mirrored, 60, 50))).toBe(true); // leg is on the right now
    expect(islandOverlapsCounter(design(mirrored, 10, 50))).toBe(false);
  });
  it('knows the opening of a U is free', () => {
    const u = defaultLayout('u-shape'); // 144 x 108, legs 25.5, back 25.5
    expect(islandOverlapsCounter(design(u, 40, 40))).toBe(false);
    expect(islandOverlapsCounter(design(u, 10, 40))).toBe(true);
  });
});

describe('findIslandPlacement', () => {
  it.each(['rectangle', 'l-shape', 'u-shape'] as const)('finds a non-overlapping spot at least 12 in from the counter for %s', (shape) => {
    const layout = defaultLayout(shape);
    const spot = findIslandPlacement(layout, DEFAULT_ISLAND_SIZE)!;
    const d = design(layout, spot.x, spot.y);
    expect(islandOverlapsCounter(d)).toBe(false);
    expect(islandClearance(d)!).toBeGreaterThanOrEqual(12);
  });
  it('gives a full walkway in front of a straight run and in a roomy U', () => {
    const rect = findIslandPlacement(defaultLayout('rectangle'), DEFAULT_ISLAND_SIZE)!;
    expect(islandClearance(design(defaultLayout('rectangle'), rect.x, rect.y))!).toBeGreaterThanOrEqual(WALKWAY_MIN);
    const roomy = { ...defaultLayout('u-shape'), width: 200, depth: 140 } as ReturnType<typeof defaultLayout>;
    const spot = findIslandPlacement(roomy, DEFAULT_ISLAND_SIZE)!;
    expect(islandClearance(design(roomy, spot.x, spot.y))!).toBeGreaterThanOrEqual(WALKWAY_MIN);
  });
  it('puts the island inside the U opening when it fits', () => {
    const u = defaultLayout('u-shape');
    const spot = findIslandPlacement(u, DEFAULT_ISLAND_SIZE)!;
    expect(spot.y).toBeLessThan(u.depth);
    expect(spot.x).toBeGreaterThan(25.5);
  });
  it('relaxes the walkway rather than failing when space is tight', () => {
    const tight = { ...defaultLayout('u-shape'), width: 120 } as ReturnType<typeof defaultLayout>; // opening 69
    const spot = findIslandPlacement(tight, { width: 60, depth: 36 })!;
    expect(islandOverlapsCounter(design(tight, spot.x, spot.y))).toBe(false);
  });
});
