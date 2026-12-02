/**
 * Generates parity.json: reference outputs from the FRONTEND pricing and
 * geometry code, which the backend tests compare against exactly.
 *
 * Regenerate whenever frontend pricing/validation rules or the example catalog change:
 *
 *   npx tsx backend/CounterQuote.Api.Tests/Parity/generate.ts
 *
 * (run from the repository root; tsx is only needed for this script)
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Cutout, EdgeConfig, IslandPiece, Layout, QuoteDesign, RectangleLayout } from '../../../frontend/src/domain/types';
import { calculateEstimate } from '../../../frontend/src/pricing/calculateEstimate';
import { getEdgeDefinitions } from '../../../frontend/src/geometry/layout';
import { getCutoutProblem, validateLayout } from '../../../frontend/src/geometry/validation';
import { islandClearance, islandOverlapsCounter } from '../../../frontend/src/geometry/pieces';
import { EXAMPLE_MATERIALS, EXAMPLE_PRICING } from '../../../frontend/src/services/mock/catalogData';

// Deterministic PRNG (mulberry32) so regenerating gives identical fixtures.
let seed = 20261130;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const between = (lo: number, hi: number, step = 0.25) => lo + Math.floor((rand() * (hi - lo)) / step) * step;
const pick = <T>(xs: T[]): T => xs[Math.floor(rand() * xs.length)];

const config = EXAMPLE_PRICING;
const materials = EXAMPLE_MATERIALS;
const ctx = { config, materials };

function randomLayout(): Layout {
  const shape = pick(['rectangle', 'l-shape', 'u-shape'] as const);
  if (shape === 'rectangle') return { shape, width: between(12, 200), depth: between(6, 60) };
  if (shape === 'l-shape') {
    const width = between(48, 200, 0.5);
    const depth = between(48, 160, 0.5);
    return {
      shape, width, depth,
      runDepth: between(12, depth - 12, 0.5), legWidth: between(12, width - 12, 0.5), mirrored: rand() < 0.5,
    };
  }
  const width = between(72, 240, 0.5);
  const depth = between(48, 160, 0.5);
  const left = between(12, width / 2 - 6, 0.5);
  const right = between(12, width - 12 - left, 0.5);
  return { shape, width, depth, backDepth: between(12, depth - 12, 0.5), leftLegWidth: left, rightLegWidth: right };
}

function randomEdges(layout: Layout): EdgeConfig[] {
  const defs = getEdgeDefinitions(layout.shape);
  // Sometimes leave edges out entirely, so the engine's defaults are exercised too.
  const subset = rand() < 0.25 ? defs.filter(() => rand() < 0.5) : defs;
  return subset.map((d) => ({
    edgeId: d.id,
    condition: rand() < 0.5 ? (d.wallByDefault ? 'wall' : 'exposed') : pick(['wall', 'exposed'] as const),
    profileId: pick(config.edgeProfiles.map((p) => p.id)),
  }));
}

function randomIsland(): IslandPiece {
  const layout: RectangleLayout = { shape: 'rectangle', width: between(12, 120), depth: between(6, 60) };
  return { layout, x: between(-50, 250, 0.5), y: between(0, 200, 0.5), edges: randomEdges(layout) };
}

function randomCutouts(hasIsland: boolean): Cutout[] {
  const n = Math.floor(rand() * 5);
  return Array.from({ length: n }, (_, i) => {
    // Pieces: island cutouts only when there is an island; the main counter's piece may be omitted (older quotes).
    const piece = hasIsland && rand() < 0.4 ? 'island' : rand() < 0.5 ? 'main' : undefined;
    return {
      id: `c${i}`, ...(piece ? { piece } : {}),
      typeId: pick(config.cutoutTypes.map((t) => t.id)),
      x: between(0, 100), y: between(0, 30), width: between(1, 35), depth: between(1, 25),
    };
  });
}

function randomDesign(): QuoteDesign {
  const layout = randomLayout();
  const island = rand() < 0.4 ? randomIsland() : undefined;
  const design: QuoteDesign = {
    layout,
    ...(island ? { island } : {}),
    materialId: pick(materials.map((m) => m.id)),
    edges: randomEdges(layout),
    cutouts: randomCutouts(!!island),
    enabledChargeIds: config.optionalCharges.filter(() => rand() < 0.5).map((c) => c.id),
    notes: '',
  };
  const r = rand();
  if (r < 0.2) design.wastePercentOverride = pick([0, 5, 10, 12.5, 20, 33.3]);
  return design;
}

const rect = (width: number, depth: number): Layout => ({ shape: 'rectangle', width, depth });
const base = (layout: Layout, extra: Partial<QuoteDesign> = {}): QuoteDesign => ({
  layout, materialId: 'quartz',
  edges: getEdgeDefinitions(layout.shape).map((d) => ({ edgeId: d.id, condition: d.wallByDefault ? 'wall' : 'exposed', profileId: 'eased' })),
  cutouts: [], enabledChargeIds: [], notes: '', ...extra,
});

// Hand-written cases that exercise each documented rule and edge case.
const named: Record<string, QuoteDesign> = {
  'default kitchen': base(rect(96, 25.5), {
    cutouts: [{ id: 's', typeId: 'sink-undermount', x: 48, y: 12.75, width: 30, depth: 18 }],
    enabledChargeIds: ['installation', 'template'],
  }),
  'all edges finished with extras': base(rect(84, 40), {
    materialId: 'marble-grey', wastePercentOverride: 10,
    edges: getEdgeDefinitions('rectangle').map((d) => ({ edgeId: d.id, condition: 'exposed', profileId: d.id === 'front' ? 'ogee' : 'bullnose' })),
    cutouts: [
      { id: 'a', typeId: 'cooktop', x: 42, y: 20, width: 30, depth: 21 },
      { id: 'b', typeId: 'faucet-hole', x: 10, y: 10, width: 1.5, depth: 1.5 },
      { id: 'c', typeId: 'faucet-hole', x: 70, y: 10, width: 1.5, depth: 1.5 },
    ],
    enabledChargeIds: ['installation', 'template', 'delivery'],
  }),
  'mirrored L': base({ shape: 'l-shape', width: 120, depth: 96, runDepth: 25.5, legWidth: 25.5, mirrored: true }, {
    materialId: 'granite', enabledChargeIds: ['installation'],
  }),
  'default U': base({ shape: 'u-shape', width: 144, depth: 108, backDepth: 25.5, leftLegWidth: 25.5, rightLegWidth: 25.5 }, {
    materialId: 'quartzite-sand', enabledChargeIds: ['installation', 'delivery'],
  }),
  'unknown references': base(rect(60, 24), {
    materialId: 'nope',
    edges: [{ edgeId: 'front', condition: 'exposed', profileId: 'mystery' }],
    cutouts: [{ id: 'x', typeId: 'weird', x: 30, y: 12, width: 10, depth: 10 }],
    enabledChargeIds: ['not-a-charge'],
  }),
  // ----- separate island piece -----
  'U with island holding the cooktop and sink': base({ shape: 'u-shape', width: 200, depth: 140, backDepth: 25.5, leftLegWidth: 25.5, rightLegWidth: 25.5 }, {
    materialId: 'quartz-greige', enabledChargeIds: ['installation', 'template'],
    island: {
      layout: rect(96, 36), x: 52, y: 60,
      edges: [
        { edgeId: 'back', condition: 'exposed', profileId: 'bullnose' },
        { edgeId: 'right', condition: 'exposed', profileId: 'eased' },
        { edgeId: 'front', condition: 'exposed', profileId: 'ogee' },
        { edgeId: 'left', condition: 'exposed', profileId: 'eased' },
      ],
    },
    cutouts: [
      { id: 'c1', piece: 'island', typeId: 'cooktop', x: 30, y: 18, width: 30, depth: 21 },
      { id: 'c2', piece: 'island', typeId: 'sink-undermount', x: 70, y: 18, width: 30, depth: 18 },
      { id: 'c3', piece: 'main', typeId: 'faucet-hole', x: 100, y: 5, width: 1.5, depth: 1.5 },
    ],
  }),
  'L with island, island wall edge': base({ shape: 'l-shape', width: 120, depth: 96, runDepth: 25.5, legWidth: 25.5, mirrored: true }, {
    materialId: 'granite-tan', enabledChargeIds: ['installation'],
    island: {
      layout: rect(60, 36), x: 20, y: 50,
      edges: [
        { edgeId: 'back', condition: 'wall', profileId: 'ogee' },
        { edgeId: 'right', condition: 'exposed', profileId: 'bevel' },
        { edgeId: 'front', condition: 'exposed', profileId: 'bevel' },
        { edgeId: 'left', condition: 'exposed', profileId: 'eased' },
      ],
    },
  }),
  'island edges omitted default to finished': base(rect(96, 25.5), { island: { layout: rect(72, 36), x: 10, y: 80, edges: [] } }),
  'island cutout without piece goes to the counter': base(rect(96, 25.5), {
    island: { layout: rect(72, 36), x: 10, y: 80, edges: [] },
    cutouts: [{ id: 'm', typeId: 'sink-dropin', x: 48, y: 12, width: 25, depth: 22 }],
  }),
  'zero waste': base(rect(100, 30), { wastePercentOverride: 0 }),
  'negative waste is invalid': base(rect(100, 30), { wastePercentOverride: -5 }),
  'edge defaults when edges omitted': base(rect(100, 30), { edges: [] }),
  'half-cent rounding': base(rect(97.3, 25.75), { materialId: 'quartzite-sand', wastePercentOverride: 12.5, enabledChargeIds: ['installation'] }),
};

const estimateCases = [
  ...Object.entries(named).map(([name, design]) => ({ name, design })),
  ...Array.from({ length: 150 }, (_, i) => ({ name: `random ${i}`, design: randomDesign() })),
].map(({ name, design }) => ({ name, design, estimate: calculateEstimate(design, ctx) }));

// Layout validation: valid, invalid, and incomplete layouts.
const layoutCases: Layout[] = [
  rect(96, 25.5), rect(5, 25), rect(400, 25), rect(96, 3), rect(96, 130), rect(12, 6), rect(300, 120),
  { shape: 'l-shape', width: 120, depth: 96, runDepth: 25.5, legWidth: 25.5, mirrored: false },
  { shape: 'l-shape', width: 20, depth: 96, runDepth: 25.5, legWidth: 25.5, mirrored: false },
  { shape: 'l-shape', width: 120, depth: 30, runDepth: 25.5, legWidth: 25.5, mirrored: false },
  { shape: 'l-shape', width: 120, depth: 96, runDepth: 90, legWidth: 110, mirrored: true },
  { shape: 'l-shape', width: 24, depth: 24, runDepth: 12, legWidth: 12, mirrored: false },
  { shape: 'u-shape', width: 144, depth: 108, backDepth: 25.5, leftLegWidth: 25.5, rightLegWidth: 25.5 },
  { shape: 'u-shape', width: 40, depth: 108, backDepth: 25.5, leftLegWidth: 25.5, rightLegWidth: 25.5 },
  { shape: 'u-shape', width: 100, depth: 108, backDepth: 25.5, leftLegWidth: 60, rightLegWidth: 60 },
  { shape: 'u-shape', width: 60, depth: 50, backDepth: 40, leftLegWidth: 12, rightLegWidth: 12 },
  { shape: 'u-shape', width: 500, depth: 500, backDepth: 5, leftLegWidth: 5, rightLegWidth: 5 },
  // Incomplete: fields the shape needs are missing.
  { shape: 'l-shape', width: 120, depth: 96 } as unknown as Layout,
  { shape: 'u-shape', width: 120 } as unknown as Layout,
  { shape: 'rectangle', width: 96 } as unknown as Layout,
].map((l) => l);
const layoutValidation = layoutCases.map((layout) => ({ layout, issues: validateLayout(layout) }));

// Cutout placement problems on a few layouts.
const cutoutLayouts: Layout[] = [
  rect(96, 25.5),
  { shape: 'l-shape', width: 120, depth: 96, runDepth: 25.5, legWidth: 25.5, mirrored: false },
  { shape: 'l-shape', width: 120, depth: 96, runDepth: 25.5, legWidth: 25.5, mirrored: true },
  { shape: 'u-shape', width: 144, depth: 108, backDepth: 25.5, leftLegWidth: 25.5, rightLegWidth: 25.5 },
];
const cutoutCases = cutoutLayouts.map((layout) => {
  const cutouts: Cutout[] = [];
  for (let i = 0; i < 80; i++) {
    cutouts.push({
      id: `k${i}`, typeId: 'sink-dropin',
      x: between(-5, layout.width + 5, 0.5), y: between(-5, layout.depth + 5, 0.5),
      width: between(1, 12, 0.5), depth: between(1, 10, 0.5),
    });
  }
  // Hand-placed boundary cases: touching clearance, exact overlap gap.
  cutouts.push({ id: 'edge-ok', typeId: 'faucet-hole', x: 2.5, y: 2.5, width: 3, depth: 3 });
  cutouts.push({ id: 'edge-bad', typeId: 'faucet-hole', x: 1.9, y: 2.5, width: 3, depth: 3 });
  cutouts.push({ id: 'gap-a', typeId: 'faucet-hole', x: 50, y: 12, width: 4, depth: 4 });
  cutouts.push({ id: 'gap-b', typeId: 'faucet-hole', x: 54.5, y: 12, width: 4, depth: 4 });
  // Evaluate each cutout against the full set (the UI does the same).
  const problems = cutouts.map((c) => ({ id: c.id, problem: getCutoutProblem(c, layout, cutouts) }));
  return { layout, cutouts, problems };
});

// Island vs counter: overlap and clearance on several counter shapes (incl. touching and mirrored cases).
const counterLayouts: Layout[] = [...cutoutLayouts, { shape: 'u-shape', width: 200, depth: 140, backDepth: 30, leftLegWidth: 30, rightLegWidth: 40 }];
const islandCases = counterLayouts.flatMap((layout) => {
  const cases = [];
  for (let i = 0; i < 60; i++) {
    const island = { layout: { shape: 'rectangle' as const, width: between(12, 90, 0.5), depth: between(6, 50, 0.5) }, x: between(-10, layout.width + 60, 0.5), y: between(0, layout.depth + 120, 0.5), edges: [] };
    cases.push({ layout, island });
  }
  // touching, overlapping by a hair, and just clear
  const r = layout.shape === 'rectangle' ? layout : null;
  if (r) {
    for (const y of [r.depth, r.depth - 0.5, r.depth + 0.5, r.depth + 36]) cases.push({ layout, island: { layout: { shape: 'rectangle' as const, width: 40, depth: 30 }, x: 10, y, edges: [] } });
  }
  return cases.map((c) => ({ ...c, overlap: islandOverlapsCounter({ layout: c.layout, edges: [], island: c.island }), clearance: islandClearance({ layout: c.layout, edges: [], island: c.island }) }));
});

const out = { materials, config, estimateCases, layoutValidation, cutoutCases, islandCases };
const file = join(dirname(fileURLToPath(import.meta.url)), 'parity.json');
writeFileSync(file, JSON.stringify(out));
console.log(`island cases: ${islandCases.length}, overlapping: ${islandCases.filter((c) => c.overlap).length}, with island estimates: ${estimateCases.filter((c) => c.design.island).length}`);
console.log(`wrote ${file}: ${estimateCases.length} estimates, ${layoutValidation.length} layouts, ${cutoutCases.length} cutout sets`);
const problemCount = cutoutCases.flatMap((c) => c.problems).filter((p) => p.problem).length;
console.log(`cutout problems recorded: ${problemCount}`);
