import { describe, expect, it } from 'vitest';
import { EXAMPLE_PRICING as config, EXAMPLE_MATERIALS } from '../services/mock/catalogData';
import { calculateEstimate } from '../pricing/calculateEstimate';
import { getEdges } from '../geometry/layout';
import { createInitialDesign, changeShape, setPlacement, setWastePercent, ISLAND_RECTANGLE, patchEdge } from './designOperations';

const ctx = { config, materials: EXAMPLE_MATERIALS };
const wallCount = (d: ReturnType<typeof createInitialDesign>) => d.edges.filter((e) => e.condition === 'wall').length;

describe('island preset', () => {
  it('starts against walls with the shape defaults', () => {
    const d = createInitialDesign(config, 'quartz');
    expect(d.placement).toBe('against-walls');
    expect(wallCount(d)).toBe(1); // rectangle: back only
  });

  it('makes every perimeter edge finished and swaps the stock rectangle for an island size', () => {
    const d = setPlacement(createInitialDesign(config, 'quartz'), 'island', config);
    expect(d.placement).toBe('island');
    expect(wallCount(d)).toBe(0);
    expect(d.edges).toHaveLength(4);
    expect(d.layout).toMatchObject({ shape: 'rectangle', ...ISLAND_RECTANGLE });
  });

  it('keeps custom dimensions when switching placement', () => {
    const base = createInitialDesign(config, 'quartz');
    const custom = { ...base, layout: { shape: 'rectangle' as const, width: 100, depth: 30 } };
    expect(setPlacement(custom, 'island', config).layout).toMatchObject({ width: 100, depth: 30 });
  });

  it('applies to L and U shapes too, and persists through shape changes', () => {
    let d = setPlacement(createInitialDesign(config, 'quartz'), 'island', config);
    d = changeShape(d, 'u-shape', config);
    expect(d.edges).toHaveLength(8);
    expect(wallCount(d)).toBe(0);
  });

  it('returns to wall defaults when switched back', () => {
    const island = setPlacement(createInitialDesign(config, 'quartz'), 'island', config);
    const back = setPlacement(island, 'against-walls', config);
    expect(wallCount(back)).toBe(1);
    expect(back.layout).toMatchObject({ width: 96, depth: 25.5 });
  });

  it('still allows individual edges to be changed and priced', () => {
    let d = setPlacement(createInitialDesign(config, 'quartz'), 'island', config);
    const perimeterFt = getEdges(d.layout).reduce((s, e) => s + e.length, 0) / 12;
    expect(calculateEstimate(d, ctx).exposedEdgeLinearFeet).toBeCloseTo(perimeterFt, 2);

    d = patchEdge(d, 'front', { profileId: 'ogee' });
    d = patchEdge(d, 'back', { condition: 'wall' });
    const est = calculateEstimate(d, ctx);
    expect(est.items.find((i) => i.id === 'edge:ogee')).toMatchObject({ quantity: 7 }); // 84 in
    expect(est.exposedEdgeLinearFeet).toBeCloseTo(perimeterFt - 7, 2);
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
