import { describe, expect, it } from 'vitest';
import { EXAMPLE_MATERIALS, EXAMPLE_PRICING } from '../services/mock/catalogData';
import type { EdgeConfig, PricingConfig } from '../domain/types';
import { defaultLayout } from '../geometry/layout';
import { calculateEstimate, type PricingInput } from './calculateEstimate';

const ctx = { config: EXAMPLE_PRICING, materials: EXAMPLE_MATERIALS };

// A 96 x 24 rectangle is exactly 16 sq ft; all-round numbers make the math easy to check.
const rect = { shape: 'rectangle' as const, width: 96, depth: 24 };
const edges = (over: Partial<Record<string, EdgeConfig>> = {}): EdgeConfig[] =>
  ['back', 'right', 'front', 'left'].map(
    (id) => over[id] ?? { edgeId: id, condition: id === 'back' ? 'wall' : 'exposed', profileId: 'eased' },
  );
const base: PricingInput = { layout: rect, materialId: 'quartz', edges: edges(), cutouts: [], enabledChargeIds: [] };
const item = (est: ReturnType<typeof calculateEstimate>, id: string) => est.items.find((i) => i.id === id);

describe('calculateEstimate', () => {
  it('prices material, waste and fabrication from the same area', () => {
    const est = calculateEstimate(base, ctx);
    expect(est.areaSqFt).toBe(16);
    expect(item(est, 'material')).toMatchObject({ quantity: 16, rate: 58, amount: 928 });
    expect(item(est, 'waste')).toMatchObject({ quantity: 2.4, rate: 58, amount: 139.2 });
    expect(item(est, 'fabrication')).toMatchObject({ quantity: 16, rate: 28, amount: 448 });
  });

  it('adds tax on the subtotal and the lines sum to the total', () => {
    const est = calculateEstimate(base, ctx);
    expect(est.subtotal).toBe(928 + 139.2 + 448);
    expect(est.tax).toBe(Math.round(est.subtotal * 8) / 100);
    expect(est.total).toBe(Math.round((est.subtotal + est.tax) * 100) / 100);
    expect(est.items.reduce((s, i) => s + i.amount, 0)).toBeCloseTo(est.subtotal, 2);
  });

  it('never charges for wall edges and includes the eased profile for free', () => {
    const est = calculateEstimate(base, ctx);
    const eased = item(est, 'edge:eased')!;
    // right (24) + front (96) + left (24) = 144 in = 12 lf; back is a wall
    expect(eased.quantity).toBe(12);
    expect(eased.amount).toBe(0);
    expect(eased.included).toBe(true);
    expect(est.exposedEdgeLinearFeet).toBe(12);
  });

  it('charges premium profiles only on exposed edges, grouped by profile', () => {
    const est = calculateEstimate(
      {
        ...base,
        edges: edges({
          back: { edgeId: 'back', condition: 'wall', profileId: 'ogee' }, // wall: ignored
          front: { edgeId: 'front', condition: 'exposed', profileId: 'bullnose' },
          left: { edgeId: 'left', condition: 'exposed', profileId: 'bullnose' },
        }),
      },
      ctx,
    );
    expect(item(est, 'edge:ogee')).toBeUndefined();
    expect(item(est, 'edge:bullnose')).toMatchObject({ quantity: 10, rate: 14, amount: 140 });
    expect(item(est, 'edge:eased')).toMatchObject({ quantity: 2 }); // right edge only
  });

  it('prices cutouts by quantity and type', () => {
    const c = (id: string, typeId: string) => ({ id, typeId, x: 10, y: 10, width: 1, depth: 1 });
    const est = calculateEstimate(
      { ...base, cutouts: [c('a', 'sink-undermount'), c('b', 'faucet-hole'), c('c', 'faucet-hole')] },
      ctx,
    );
    expect(item(est, 'cutout:sink-undermount')).toMatchObject({ quantity: 1, amount: 175 });
    expect(item(est, 'cutout:faucet-hole')).toMatchObject({ quantity: 2, amount: 50 });
  });

  it('only includes optional charges that are enabled', () => {
    const est = calculateEstimate({ ...base, enabledChargeIds: ['installation', 'delivery'] }, ctx);
    expect(item(est, 'charge:installation')).toMatchObject({ quantity: 16, rate: 18, amount: 288 });
    expect(item(est, 'charge:delivery')).toMatchObject({ unit: 'flat', amount: 120 });
    expect(item(est, 'charge:template')).toBeUndefined();
  });

  it('uses the layout geometry for L and U shapes', () => {
    // L: 120x96 box minus a (120-25.5) x (96-25.5) notch
    const l = defaultLayout('l-shape');
    const lEst = calculateEstimate({ ...base, layout: l, edges: [] }, ctx);
    expect(lEst.areaSqFt).toBeCloseTo((120 * 96 - 94.5 * 70.5) / 144, 2);
    // U: 144x108 minus a (144-51) x (108-25.5) opening
    const u = defaultLayout('u-shape');
    const uEst = calculateEstimate({ ...base, layout: u, edges: [] }, ctx);
    expect(uEst.areaSqFt).toBeCloseTo((144 * 108 - 93 * 82.5) / 144, 2);
  });

  it('falls back to the shape defaults for edges that have no saved config', () => {
    const est = calculateEstimate({ ...base, edges: [] }, ctx);
    expect(est.exposedEdgeLinearFeet).toBe(12); // back is a wall by default
  });

  it('reports unknown materials instead of throwing', () => {
    const est = calculateEstimate({ ...base, materialId: 'unobtainium' }, ctx);
    expect(est.issues[0]).toMatch(/unknown material/i);
    expect(item(est, 'material')).toBeUndefined();
  });

  it('uses the config waste % by default and records it on the estimate', () => {
    const est = calculateEstimate(base, ctx);
    expect(est.wastePercent).toBe(15);
    expect(item(est, 'waste')?.label).toMatch(/estimated waste/i);
    expect(item(est, 'waste')?.detail).toMatch(/not actual slab yield/i);
  });

  it('applies a per-quote waste override and keeps the totals consistent', () => {
    const est = calculateEstimate({ ...base, wastePercentOverride: 25 }, ctx);
    expect(est.wastePercent).toBe(25);
    expect(item(est, 'waste')).toMatchObject({ quantity: 4, rate: 58, amount: 232 });
    expect(est.subtotal).toBe(928 + 232 + 448);
  });

  it('allows 0% waste (no waste line) and ignores invalid overrides', () => {
    const none = calculateEstimate({ ...base, wastePercentOverride: 0 }, ctx);
    expect(none.wastePercent).toBe(0);
    expect(item(none, 'waste')).toBeUndefined();
    const bad = calculateEstimate({ ...base, wastePercentOverride: -5 }, ctx);
    expect(bad.wastePercent).toBe(15);
    expect(bad.issues.join(' ')).toMatch(/waste/i);
  });

  describe('with an island', () => {
    const island = { layout: { shape: 'rectangle' as const, width: 60, depth: 36 }, x: 0, y: 80, edges: [] as EdgeConfig[] };
    const withIsland: PricingInput = { ...base, island };

    it('adds the island area to material, waste and fabrication', () => {
      const est = calculateEstimate(withIsland, ctx);
      expect(est.pieces).toEqual([
        { id: 'main', label: 'Counter', areaSqFt: 16 },
        { id: 'island', label: 'Island', areaSqFt: 15 },
      ]);
      expect(est.areaSqFt).toBe(31);
      expect(item(est, 'material')).toMatchObject({ quantity: 31, amount: 31 * 58 });
      expect(item(est, 'material')?.detail).toMatch(/Counter 16 sq ft \+ Island 15 sq ft/);
      expect(item(est, 'fabrication')).toMatchObject({ quantity: 31, amount: 31 * 28 });
    });

    it('finishes every island edge by default and counts them with the counter edges', () => {
      const est = calculateEstimate(withIsland, ctx);
      // counter: 12 lf exposed (back is a wall); island: 2*(60+36)=192 in = 16 lf, all finished
      expect(est.exposedEdgeLinearFeet).toBe(28);
      expect(item(est, 'edge:eased')?.detail).toMatch(/Island front/);
    });

    it('prices island edges by their own profile and skips island wall edges', () => {
      const custom = {
        ...withIsland,
        island: {
          ...island,
          edges: [
            { edgeId: 'back', condition: 'wall' as const, profileId: 'eased' },
            { edgeId: 'front', condition: 'exposed' as const, profileId: 'ogee' },
            { edgeId: 'left', condition: 'exposed' as const, profileId: 'eased' },
            { edgeId: 'right', condition: 'exposed' as const, profileId: 'eased' },
          ],
        },
      };
      const est = calculateEstimate(custom, ctx);
      expect(item(est, 'edge:ogee')).toMatchObject({ quantity: 5, rate: 24, amount: 120 }); // 60 in
      expect(est.exposedEdgeLinearFeet).toBe(12 + (60 + 36 + 36) / 12);
    });

    it('prices cutouts on the island like any other', () => {
      const est = calculateEstimate({ ...withIsland, cutouts: [{ id: 'a', piece: 'island', typeId: 'cooktop', x: 30, y: 18, width: 30, depth: 21 }] }, ctx);
      expect(item(est, 'cutout:cooktop')).toMatchObject({ quantity: 1, amount: 120 });
    });

    it('is unchanged when there is no island', () => {
      const est = calculateEstimate(base, ctx);
      expect(est.pieces).toHaveLength(1);
      expect(item(est, 'material')?.detail).not.toMatch(/Island/);
    });
  });

  it('responds to a changed rate in the config', () => {
    const config: PricingConfig = { ...EXAMPLE_PRICING, wastePercent: 0, taxRatePercent: 0, fabricationRatePerSqFt: 0 };
    const est = calculateEstimate(base, { config, materials: EXAMPLE_MATERIALS });
    expect(est.total).toBe(928);
    expect(item(est, 'waste')).toBeUndefined();
  });
});
