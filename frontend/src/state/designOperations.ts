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
  PricingConfig,
  QuoteDesign,
  ShapeType,
} from '../domain/types';
import { convertLayout, defaultLayout, getEdgeDefinitions, setDimension } from '../geometry/layout';
import { findCutoutPlacement, isLayoutValid } from '../geometry/validation';

export function defaultEdges(shape: ShapeType, profileId: string): EdgeConfig[] {
  return getEdgeDefinitions(shape).map((def) => ({
    edgeId: def.id,
    condition: def.wallByDefault ? 'wall' : 'exposed',
    profileId,
  }));
}

export function createInitialDesign(config: PricingConfig, materialId: string): QuoteDesign {
  const layout = defaultLayout('rectangle');
  const base: QuoteDesign = {
    layout,
    materialId,
    edges: defaultEdges(layout.shape, config.defaultEdgeProfileId),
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
  return { ...design, layout, edges: defaultEdges(shape, config.defaultEdgeProfileId) };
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
