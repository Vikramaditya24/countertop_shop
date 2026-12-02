/**
 * Pricing engine: pure functions, no React, no I/O.
 *
 * (design, materials, pricing config) -> structured Estimate
 *
 * Model (every charge appears exactly once):
 *   Material      net area x material supply rate          (supply only)
 *   Waste         net area x waste % x material supply rate (extra slab to buy).
 *                 The % is the quote's override, else the config default. It is an
 *                 estimated allowance, not an actual slab-yield calculation.
 *   Fabrication   net area x fabrication rate              (cutting, polishing,
 *                                                           seams, standard eased edge)
 *   Edge profiles exposed edge length x profile rate       (wall edges are never
 *                                                           charged; a 0-rate profile
 *                                                           is "included" in fabrication)
 *   Cutouts       quantity x per-type rate
 *   Optional      flat or per-sq-ft charges the salesperson switched on
 *                 (installation, template, delivery, ...)
 *   Tax           subtotal x tax rate
 *
 * Pieces: the main counter and an optional island are priced together: their areas
 *   add up for material/waste/fabrication/installation, and each piece's exposed
 *   edges are charged by profile. Cutouts are priced the same on either piece.
 *
 * Assumptions:
 *   - Area is the gross outline area; cutouts are NOT deducted (the removed
 *     stone is not resold, and fabrication still handles the full piece).
 *   - Quantities are rounded to 2 decimals *before* multiplying, so every line
 *     reads quantity x rate = amount exactly. Amounts are rounded to cents and
 *     the subtotal is the sum of the rounded line amounts.
 *   - Seams, slab sizes/yield and inside-corner radii are not modelled.
 */
import type {
  Estimate,
  LineItem,
  Material,
  PricingConfig,
  QuoteDesign,
} from '../domain/types';
import { getAreaSqFt, getEdges } from '../geometry/layout';
import { getPieces } from '../geometry/pieces';

export interface PricingContext {
  config: PricingConfig;
  materials: Material[];
}

export type PricingInput = Pick<QuoteDesign, 'layout' | 'island' | 'materialId' | 'edges' | 'cutouts' | 'enabledChargeIds' | 'wastePercentOverride'>;

export const roundMoney = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const round2 = roundMoney;

export function calculateEstimate(input: PricingInput, { config, materials }: PricingContext): Estimate {
  const issues: string[] = [];
  const items: LineItem[] = [];

  const pieces = getPieces(input);
  const pieceAreas = pieces.map((piece) => ({ id: piece.id, label: piece.label, areaSqFt: round2(getAreaSqFt(piece.layout)) }));
  const areaSqFt = round2(pieces.reduce((sum, piece) => sum + getAreaSqFt(piece.layout), 0));
  let wastePercent = config.wastePercent;
  if (input.wastePercentOverride !== undefined) {
    if (Number.isFinite(input.wastePercentOverride) && input.wastePercentOverride >= 0) wastePercent = input.wastePercentOverride;
    else issues.push(`Invalid waste percentage. Using the default ${config.wastePercent}%.`);
  }
  const material = materials.find((m) => m.id === input.materialId);
  if (!material) issues.push(`Unknown material "${input.materialId}". Material cost is not included.`);

  // Material (supply only)
  if (material) {
    items.push(line('material', 'material', `${material.name} slab`, areaSqFt, 'sqft', material.ratePerSqFt, {
      detail: `${pieces.length > 1 ? `${pieceAreas.map((p) => `${p.label} ${p.areaSqFt} sq ft`).join(' + ')}. ` : ''}Supply only. Fabrication and installation are charged separately below.`,
    }));
    // Waste
    const wasteSqFt = round2((areaSqFt * wastePercent) / 100);
    if (wasteSqFt > 0) {
      items.push(line('waste', 'waste', 'Estimated waste allowance', wasteSqFt, 'sqft', material.ratePerSqFt, {
        detail: `${wastePercent}% of ${areaSqFt} sq ft for cut-offs and breakage. An estimate, not actual slab yield.`,
      }));
    }
  }

  // Fabrication
  items.push(line('fabrication', 'fabrication', 'Fabrication', areaSqFt, 'sqft', config.fabricationRatePerSqFt, {
    detail: 'Cutting, polishing, seams and standard eased edge',
  }));

  // Edge profiles: only exposed edges count.
  const exposedByProfile = new Map<string, { inches: number; labels: string[] }>();
  let exposedInches = 0;
  for (const piece of pieces) {
    for (const edge of getEdges(piece.layout)) {
      const chosen = piece.edges.find((e) => e.edgeId === edge.id);
      const defaultCondition = piece.finishedByDefault || !edge.wallByDefault ? 'exposed' : 'wall';
      if ((chosen?.condition ?? defaultCondition) !== 'exposed') continue;
      const profileId = chosen?.profileId ?? config.defaultEdgeProfileId;
      const entry = exposedByProfile.get(profileId) ?? { inches: 0, labels: [] };
      entry.inches += edge.length;
      entry.labels.push(pieces.length > 1 ? `${piece.label} ${edge.label.toLowerCase()}` : edge.label);
      exposedByProfile.set(profileId, entry);
      exposedInches += edge.length;
    }
  }
  for (const profile of config.edgeProfiles) {
    const entry = exposedByProfile.get(profile.id);
    if (!entry) continue;
    items.push(line(`edge:${profile.id}`, 'edge', `${profile.name} edge`, round2(entry.inches / 12), 'lf', profile.ratePerLinearFoot, {
      detail: entry.labels.join(', '),
      included: profile.ratePerLinearFoot === 0,
    }));
  }
  for (const profileId of exposedByProfile.keys()) {
    if (!config.edgeProfiles.some((p) => p.id === profileId)) issues.push(`Unknown edge profile "${profileId}". It is not priced.`);
  }

  // Cutouts, grouped by type.
  for (const type of config.cutoutTypes) {
    const count = input.cutouts.filter((c) => c.typeId === type.id).length;
    if (count > 0) items.push(line(`cutout:${type.id}`, 'cutout', type.name, count, 'each', type.ratePerUnit));
  }
  for (const typeId of new Set(input.cutouts.map((c) => c.typeId))) {
    if (!config.cutoutTypes.some((t) => t.id === typeId)) issues.push(`Unknown cutout type "${typeId}". It is not priced.`);
  }

  // Optional charges the salesperson switched on.
  for (const charge of config.optionalCharges) {
    if (!input.enabledChargeIds.includes(charge.id)) continue;
    items.push(
      charge.basis === 'flat'
        ? line(`charge:${charge.id}`, 'charge', charge.name, 1, 'flat', charge.rate)
        : line(`charge:${charge.id}`, 'charge', charge.name, areaSqFt, 'sqft', charge.rate),
    );
  }

  const subtotal = round2(items.reduce((sum, item) => sum + item.amount, 0));
  const tax = round2((subtotal * config.taxRatePercent) / 100);
  return {
    currency: config.currency,
    areaSqFt,
    pieces: pieceAreas,
    wastePercent,
    exposedEdgeLinearFeet: round2(exposedInches / 12),
    items,
    subtotal,
    taxRatePercent: config.taxRatePercent,
    tax,
    total: round2(subtotal + tax),
    issues,
  };
}

function line(
  id: string,
  category: LineItem['category'],
  label: string,
  quantity: number,
  unit: LineItem['unit'],
  rate: number,
  extra: Partial<Pick<LineItem, 'detail' | 'included'>> = {},
): LineItem {
  return { id, category, label, quantity, unit, rate, amount: round2(quantity * rate), ...extra };
}
