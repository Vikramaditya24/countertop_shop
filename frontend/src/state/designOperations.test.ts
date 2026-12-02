import { describe, expect, it } from 'vitest';
import { EXAMPLE_PRICING as config, EXAMPLE_MATERIALS } from '../services/mock/catalogData';
import { calculateEstimate } from '../pricing/calculateEstimate';
import { DEFAULT_ISLAND_SIZE, islandClearance, islandOverlapsCounter, pieceOf } from '../geometry/pieces';
import { defaultLayout } from '../geometry/layout';
import { getCutoutProblem } from '../geometry/validation';
import {
  addCutout, addIsland, changeShape, createInitialDesign, moveCutoutToPiece, patchEdge, removeIsland,
  setProfileOnExposedEdges, setWastePercent, withDimension,
} from './designOperations';

const ctx = { config, materials: EXAMPLE_MATERIALS };
const wallCount = (d: ReturnType<typeof createInitialDesign>) => d.edges.filter((e) => e.condition === 'wall').length;

const withIsland = (d = createInitialDesign(config, 'quartz')) => addIsland(d, config)!;
const on = (d: ReturnType<typeof createInitialDesign>, piece: 'main' | 'island') => d.cutouts.filter((c) => pieceOf(c) === piece);

describe('island as a separate piece', () => {
  it('leaves the counter unchanged and adds a separate, fully finished island', () => {
    const base = createInitialDesign(config, 'quartz');
    const d = withIsland(base);
    expect(d.layout).toEqual(base.layout);
    expect(d.edges).toEqual(base.edges); // counter keeps its wall edge
    expect(wallCount(d)).toBe(1);
    expect(d.island!.layout).toMatchObject({ shape: 'rectangle', ...DEFAULT_ISLAND_SIZE });
    expect(d.island!.edges).toHaveLength(4);
    expect(d.island!.edges.every((e) => e.condition === 'exposed')).toBe(true);
    expect(islandOverlapsCounter(d)).toBe(false);
  });

  it('places the island in the open space of an L and a U, not on top of the counter', () => {
    for (const shape of ['l-shape', 'u-shape'] as const) {
      const d = withIsland(changeShape(createInitialDesign(config, 'quartz'), shape, config));
      expect(islandOverlapsCounter(d)).toBe(false);
      expect(d.island!.y).toBeGreaterThanOrEqual(0);
    }
    // U-shape with a roomy opening: the island sits inside the U
    const u = { ...createInitialDesign(config, 'quartz'), layout: defaultLayout('u-shape') };
    const d = withIsland(u);
    expect(d.island!.y).toBeLessThan(u.layout.depth);
    expect(islandClearance(d)!).toBeGreaterThanOrEqual(12); // inside the opening; walkway warning may apply
  });

  it('edits island edges independently of the counter', () => {
    let d = withIsland();
    d = patchEdge(d, 'island', 'front', { profileId: 'ogee' });
    d = patchEdge(d, 'island', 'back', { condition: 'wall' });
    expect(d.island!.edges.find((e) => e.edgeId === 'front')!.profileId).toBe('ogee');
    expect(d.island!.edges.find((e) => e.edgeId === 'back')!.condition).toBe('wall');
    expect(d.edges.find((e) => e.edgeId === 'front')!.profileId).toBe('eased');
    d = setProfileOnExposedEdges(d, 'island', 'bevel');
    expect(d.island!.edges.filter((e) => e.condition === 'exposed').every((e) => e.profileId === 'bevel')).toBe(true);
    expect(d.edges.every((e) => e.profileId === 'eased')).toBe(true);
  });

  it('resizes the island without touching the counter', () => {
    const d = withDimension(withIsland(), 'island', 'width', 72);
    expect(d.island!.layout.width).toBe(72);
    expect(d.layout).toMatchObject({ width: 96 });
  });

  it('puts cutouts on either piece and can move one between them', () => {
    let d = withDimension(withIsland(), 'island', 'width', 96); // wide enough for a cooktop and a sink
    expect(on(d, 'main')).toHaveLength(1); // default sink is on the counter
    d = addCutout(d, 'cooktop', config, 'island')!;
    expect(on(d, 'island')).toHaveLength(1);
    const cooktop = on(d, 'island')[0];
    expect(getCutoutProblem(cooktop, d.island!.layout, on(d, 'island'))).toBeNull();

    const sink = on(d, 'main')[0];
    d = moveCutoutToPiece(d, sink.id, 'island')!;
    expect(on(d, 'main')).toHaveLength(0);
    expect(on(d, 'island')).toHaveLength(2);
    const [a, b] = on(d, 'island');
    expect(getCutoutProblem(a, d.island!.layout, on(d, 'island'))).toBeNull();
    expect(getCutoutProblem(b, d.island!.layout, on(d, 'island'))).toBeNull();
  });

  it('refuses to place a cutout where there is no room', () => {
    const d = withDimension(withIsland(), 'island', 'width', 12);
    expect(addCutout(d, 'cooktop', config, 'island')).toBeNull();
    // a second 30 in cutout does not fit on a 60 in island that already has one
    const full = addCutout(withIsland(), 'cooktop', config, 'island')!;
    expect(moveCutoutToPiece(full, full.cutouts.find((c) => pieceOf(c) === 'main')!.id, 'island')).toBeNull();
  });

  it('removing the island also removes its cutouts', () => {
    const d = removeIsland(addCutout(withIsland(), 'cooktop', config, 'island')!);
    expect(d.island).toBeUndefined();
    expect(on(d, 'island')).toHaveLength(0);
    expect(on(d, 'main')).toHaveLength(1);
  });

  it('relocates the island if a new counter shape would cover it', () => {
    const base = withIsland(createInitialDesign(config, 'quartz'));
    // force an overlap, then change shape: the island must end up clear of the counter
    const overlapping = { ...base, island: { ...base.island!, x: 0, y: 0 } };
    const next = changeShape(overlapping, 'u-shape', config);
    expect(islandOverlapsCounter(next)).toBe(false);
  });

  it('survives a JSON round trip (save/reload)', () => {
    const d = addCutout(withIsland(), 'cooktop', config, 'island')!;
    const reloaded = JSON.parse(JSON.stringify(d));
    expect(calculateEstimate(reloaded, ctx).total).toBe(calculateEstimate(d, ctx).total);
  });
});

describe('waste override', () => {
  it('stores an override, and clears it for null or the default value', () => {
    const d = createInitialDesign(config, 'quartz');
    expect(d.wastePercentOverride).toBeUndefined();
    const o = setWastePercent(d, 25, config);
    expect(o.wastePercentOverride).toBe(25);
    expect(setWastePercent(o, null, config).wastePercentOverride).toBeUndefined();
    expect('wastePercentOverride' in setWastePercent(o, config.wastePercent, config)).toBe(false);
  });

  it('survives a JSON round trip (save/reload)', () => {
    const o = setWastePercent(createInitialDesign(config, 'quartz'), 22.5, config);
    const reloaded = JSON.parse(JSON.stringify(o));
    expect(calculateEstimate(reloaded, ctx).wastePercent).toBe(22.5);
  });
});
