/**
 * Pure operations on a QuoteDesign. The editor hook wires these to React;
 * keeping them pure makes the business rules testable and reusable.
 */
import { newId } from '../domain/ids';
import type {
  Cutout,
  DimensionKey,
  EdgeConfig,
  Layout,
  Placement,
  PricingConfig,
  QuoteDesign,
  ShapeType,
} from '../domain/types';
import { convertLayout, defaultLayout, getEdgeDefinitions, setDimension } from '../geometry/layout';
import { findCutoutPlacement, isLayoutValid } from '../geometry/validation';

/** Islands are freestanding, so every edge starts finished; otherwise wall edges follow the shape's defaults. */
export function defaultEdges(shape: ShapeType, profileId: string, placement: Placement = 'against-walls'): EdgeConfig[] {
  return getEdgeDefinitions(shape).map((def) => ({
    edgeId: def.id,
    condition: placement === 'island' || !def.wallByDefault ? 'exposed' : 'wall',
    profileId,
  }));
}

export function createInitialDesign(config: PricingConfig, materialId: string): QuoteDesign {
  const layout = defaultLayout('rectangle');
  const base: QuoteDesign = {
    layout,
    placement: 'against-walls',
    materialId,
    edges: defaultEdges(layout.shape, config.defaultEdgeProfileId, 'against-walls'),
    cutouts: [],
    enabledChargeIds: config.optionalCharges.filter((c) => c.defaultEnabled).map((c) => c.id),
    notes: '',
  };
  return addCutout(base, 'sink-undermount', config) ?? base;
}

/** Changing shape resets edges (their ids mean different geometry) but keeps cutouts. */
export function changeShape(design: QuoteDesign, shape: ShapeType, config: PricingConfig): QuoteDesign {
  if (design.layout.shape === shape) return design;
  const layout = convertLayout(design.layout, shape, isLayoutValid);
  return { ...design, layout, edges: defaultEdges(shape, config.defaultEdgeProfileId, design.placement) };
}

/** Typical freestanding island size, used only when the layout is still the stock wall rectangle. */
export const ISLAND_RECTANGLE = { width: 84, depth: 40 };

/**
 * Island preset: same geometry, but freestanding. All edges become finished.
 * A stock-size rectangle swaps to a typical island size (and back); custom sizes are kept.
 * Edges are reset by the preset; individual edges can still be changed afterwards.
 */
export function setPlacement(design: QuoteDesign, placement: Placement, config: PricingConfig): QuoteDesign {
  if (design.placement === placement) return design;
  let layout = design.layout;
  if (layout.shape === 'rectangle') {
    const stock = defaultLayout('rectangle');
    const is = (size: { width: number; depth: number }) => layout.width === size.width && layout.depth === size.depth;
    if (placement === 'island' && is(stock)) layout = { ...layout, ...ISLAND_RECTANGLE };
    else if (placement === 'against-walls' && is(ISLAND_RECTANGLE)) layout = { ...layout, width: stock.width, depth: stock.depth };
  }
  return { ...design, placement, layout, edges: defaultEdges(layout.shape, config.defaultEdgeProfileId, placement) };
}

/** Sets the quote's waste %. null (or the config default) clears the override. */
export function setWastePercent(design: QuoteDesign, percent: number | null, config: PricingConfig): QuoteDesign {
  const next = { ...design };
  if (percent === null || percent === config.wastePercent) delete next.wastePercentOverride;
  else next.wastePercentOverride = percent;
  return next;
}

export function withLayout(design: QuoteDesign, layout: Layout): QuoteDesign {
  return { ...design, layout };
}

export function withDimension(design: QuoteDesign, key: DimensionKey, value: number): QuoteDesign {
  return { ...design, layout: setDimension(design.layout, key, value) };
}

export function setMirrored(design: QuoteDesign, mirrored: boolean): QuoteDesign {
  if (design.layout.shape !== 'l-shape' || design.layout.mirrored === mirrored) return design;
  return { ...design, layout: { ...design.layout, mirrored } };
}

export function patchEdge(design: QuoteDesign, edgeId: string, patch: Partial<Omit<EdgeConfig, 'edgeId'>>): QuoteDesign {
  return { ...design, edges: design.edges.map((e) => (e.edgeId === edgeId ? { ...e, ...patch } : e)) };
}

/** Sets the profile on every exposed edge (wall edges are left alone). */
export function setProfileOnExposedEdges(design: QuoteDesign, profileId: string): QuoteDesign {
  return { ...design, edges: design.edges.map((e) => (e.condition === 'exposed' ? { ...e, profileId } : e)) };
}

/** Adds a cutout at a free spot, or returns null when the countertop has no room. */
export function addCutout(design: QuoteDesign, typeId: string, config: PricingConfig): QuoteDesign | null {
  const type = config.cutoutTypes.find((t) => t.id === typeId);
  if (!type) return null;
  const size = { width: type.defaultWidth, depth: type.defaultDepth };

  // A faucet hole belongs just behind a sink, if there is one.
  const sink = design.cutouts.find((c) => c.typeId.startsWith('sink'));
  const prefer = type.appearance === 'hole' && sink ? { x: sink.x, y: sink.y - sink.depth / 2 - 2.5 } : undefined;

  const spot = findCutoutPlacement(size, design.layout, design.cutouts, prefer);
  if (!spot) return null;
  const cutout: Cutout = { id: newId('cut'), typeId, x: spot.x, y: spot.y, ...size };
  return { ...design, cutouts: [...design.cutouts, cutout] };
}

export function patchCutout(design: QuoteDesign, id: string, patch: Partial<Omit<Cutout, 'id'>>): QuoteDesign {
  return { ...design, cutouts: design.cutouts.map((c) => (c.id === id ? { ...c, ...patch } : c)) };
}

export function removeCutout(design: QuoteDesign, id: string): QuoteDesign {
  return { ...design, cutouts: design.cutouts.filter((c) => c.id !== id) };
}

export function toggleCharge(design: QuoteDesign, chargeId: string): QuoteDesign {
  const on = design.enabledChargeIds.includes(chargeId);
  return {
    ...design,
    enabledChargeIds: on ? design.enabledChargeIds.filter((id) => id !== chargeId) : [...design.enabledChargeIds, chargeId],
  };
}
