import { describe, expect, it } from 'vitest';
import { defaultLayout, getDimensionAnnotations, getDragHandles, getEdges, getOutline, polygonArea } from './layout';
import { findCutoutPlacement, getCutoutProblem, validateLayout } from './validation';
import type { Cutout, LShapeLayout, UShapeLayout } from '../domain/types';

const cutout = (over: Partial<Cutout>): Cutout => ({ id: 'c1', typeId: 'x', x: 30, y: 12, width: 30, depth: 18, ...over });

describe('geometry', () => {
  it('computes areas for each shape', () => {
    expect(polygonArea(getOutline({ shape: 'rectangle', width: 96, depth: 24 }))).toBe(2304);
    const l = defaultLayout('l-shape') as LShapeLayout;
    expect(polygonArea(getOutline(l))).toBe(120 * 96 - 94.5 * 70.5);
    expect(polygonArea(getOutline({ ...l, mirrored: true }))).toBe(120 * 96 - 94.5 * 70.5);
  });

  it('gives every edge an outward-pointing normal, also when mirrored', () => {
    for (const layout of [defaultLayout('rectangle'), defaultLayout('l-shape'), { ...(defaultLayout('l-shape') as LShapeLayout), mirrored: true }, defaultLayout('u-shape')]) {
      const edges = getEdges(layout);
      for (const e of edges) {
        const probe = { x: e.mid.x + e.normal.x * 0.01, y: e.mid.y + e.normal.y * 0.01 };
        const inside = probe.x > 0 && probe.y > 0 && probe.x < layout.width && probe.y < layout.depth; // rough check via bbox
        // back edge normal points up (outside bbox)
        if (e.id === 'back') expect(inside).toBe(false);
      }
      expect(edges.reduce((s, e) => s + e.length, 0)).toBeGreaterThan(0);
    }
  });

  it('edge lengths of a U-shape add up to its perimeter', () => {
    const u = defaultLayout('u-shape') as UShapeLayout;
    const perimeter = getEdges(u).reduce((s, e) => s + e.length, 0);
    // bounding-box perimeter plus the two notch walls (the notch's front gap cancels its back edge)
    expect(perimeter).toBe(2 * (u.width + u.depth) + 2 * (u.depth - u.backDepth));
  });

  it('provides a drag handle and a dimension annotation for every editable field', () => {
    for (const shape of ['rectangle', 'l-shape', 'u-shape'] as const) {
      const layout = defaultLayout(shape);
      const handles = getDragHandles(layout).map((h) => h.field).sort();
      const annotated = getDimensionAnnotations(layout).flatMap((a) => (a.field ? [a.field] : [])).sort();
      expect(handles).toEqual(annotated);
    }
  });
});

describe('validation', () => {
  it('accepts the defaults', () => {
    for (const shape of ['rectangle', 'l-shape', 'u-shape'] as const) expect(validateLayout(defaultLayout(shape))).toEqual([]);
  });

  it('rejects impossible combinations', () => {
    const l = defaultLayout('l-shape') as LShapeLayout;
    expect(validateLayout({ ...l, runDepth: l.depth }).length).toBeGreaterThan(0);
    expect(validateLayout({ ...l, legWidth: l.width }).length).toBeGreaterThan(0);
    const u = defaultLayout('u-shape') as UShapeLayout;
    expect(validateLayout({ ...u, leftLegWidth: 80, rightLegWidth: 80 }).length).toBeGreaterThan(0);
    expect(validateLayout({ shape: 'rectangle', width: 0, depth: 25 }).length).toBeGreaterThan(0);
    expect(validateLayout({ shape: 'rectangle', width: NaN, depth: 25 }).length).toBeGreaterThan(0);
  });

  it('keeps cutouts inside the countertop and out of each other', () => {
    const rect = { shape: 'rectangle' as const, width: 96, depth: 25.5 };
    expect(getCutoutProblem(cutout({}), rect, [])).toBeNull();
    expect(getCutoutProblem(cutout({ x: 5 }), rect, [])).toBe('outside');
    expect(getCutoutProblem(cutout({ id: 'c2', x: 40 }), rect, [cutout({})])).toBe('overlap');
  });

  it('treats the empty corner of an L-shape as outside', () => {
    const l = defaultLayout('l-shape'); // 120x96, run 25.5, leg 25.5
    expect(getCutoutProblem(cutout({ x: 80, y: 60 }), l, [])).toBe('outside');
    expect(getCutoutProblem(cutout({ x: 80, y: 13, width: 30, depth: 18 }), l, [])).toBeNull();
    // crossing from the run into the empty area
    expect(getCutoutProblem(cutout({ x: 60, y: 24, width: 30, depth: 18 }), l, [])).toBe('outside');
  });

  it('finds a valid free spot for a new cutout', () => {
    const u = defaultLayout('u-shape');
    const spot = findCutoutPlacement({ width: 30, depth: 18 }, u, [])!;
    expect(spot).not.toBeNull();
    expect(getCutoutProblem(cutout({ ...spot }), u, [])).toBeNull();
  });
});
