/**
 * Pure operations on a QuoteDesign. The editor hook wires these to React;
 * keeping them pure makes the business rules testable and reusable.
 */
import { newId } from '../domain/ids';
import type {
  Cutout,
  DimensionKey,
  EdgeConfig,
  PieceId,
  PricingConfig,
  QuoteDesign,
  RectangleLayout,
  ShapeType,
} from '../domain/types';
import { convertLayout, defaultLayout, getEdgeDefinitions, setDimension } from '../geometry/layout';
import { DEFAULT_ISLAND_SIZE, cutoutsOnPiece, findIslandPlacement, getPieces, islandOverlapsCounter, pieceOf } from '../geometry/pieces';
import { findCutoutPlacement, isLayoutValid } from '../geometry/validation';

/** Counter edges follow the shape's wall defaults; `allFinished` (islands) makes every edge finished. */
export function defaultEdges(shape: ShapeType, profileId: string, allFinished = false): EdgeConfig[] {
  return getEdgeDefinitions(shape).map((def) => ({
    edgeId: def.id,
    condition: allFinished || !def.wallByDefault ? 'exposed' : 'wall',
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

/** Changing shape resets the counter's edges (their ids mean different geometry) but keeps cutouts. */
export function changeShape(design: QuoteDesign, shape: ShapeType, config: PricingConfig): QuoteDesign {
  if (design.layout.shape === shape) return design;
  const layout = convertLayout(design.layout, shape, isLayoutValid);
  const next: QuoteDesign = { ...design, layout, edges: defaultEdges(shape, config.defaultEdgeProfileId) };
  // A new counter shape may now cover the island: move the island to open space.
  return next.island && islandOverlapsCounter(next) ? relocateIsland(next) : next;
}

function relocateIsland(design: QuoteDesign): QuoteDesign {
  if (!design.island) return design;
  const spot = findIslandPlacement(design.layout, design.island.layout);
  return spot ? { ...design, island: { ...design.island, x: spot.x, y: spot.y } } : design;
}

/** Sets the quote's waste %. null (or the config default) clears the override. */
export function setWastePercent(design: QuoteDesign, percent: number | null, config: PricingConfig): QuoteDesign {
  const next = { ...design };
  if (percent === null || percent === config.wastePercent) delete next.wastePercentOverride;
  else next.wastePercentOverride = percent;
  return next;
}

// ---------- Dimensions and edges (per piece) ----------

export function withDimension(design: QuoteDesign, piece: PieceId, key: DimensionKey, value: number): QuoteDesign {
  if (piece === 'island') {
    if (!design.island) return design;
    return { ...design, island: { ...design.island, layout: setDimension(design.island.layout, key, value) as RectangleLayout } };
  }
  return { ...design, layout: setDimension(design.layout, key, value) };
}

export function setMirrored(design: QuoteDesign, mirrored: boolean): QuoteDesign {
  if (design.layout.shape !== 'l-shape' || design.layout.mirrored === mirrored) return design;
  return { ...design, layout: { ...design.layout, mirrored } };
}

function mapEdges(design: QuoteDesign, piece: PieceId, fn: (edges: EdgeConfig[]) => EdgeConfig[]): QuoteDesign {
  if (piece === 'island') return design.island ? { ...design, island: { ...design.island, edges: fn(design.island.edges) } } : design;
  return { ...design, edges: fn(design.edges) };
}

export function patchEdge(design: QuoteDesign, piece: PieceId, edgeId: string, patch: Partial<Omit<EdgeConfig, 'edgeId'>>): QuoteDesign {
  return mapEdges(design, piece, (edges) => edges.map((e) => (e.edgeId === edgeId ? { ...e, ...patch } : e)));
}

/** Sets the profile on every finished edge of a piece (wall edges are left alone). */
export function setProfileOnExposedEdges(design: QuoteDesign, piece: PieceId, profileId: string): QuoteDesign {
  return mapEdges(design, piece, (edges) => edges.map((e) => (e.condition === 'exposed' ? { ...e, profileId } : e)));
}

// ---------- Island ----------

/** Adds a separate island counter in open space, all edges finished. Returns null if no spot exists. */
export function addIsland(design: QuoteDesign, config: PricingConfig): QuoteDesign | null {
  if (design.island) return design;
  const layout: RectangleLayout = { shape: 'rectangle', ...DEFAULT_ISLAND_SIZE };
  const spot = findIslandPlacement(design.layout, layout);
  if (!spot) return null;
  return { ...design, island: { layout, x: spot.x, y: spot.y, edges: defaultEdges('rectangle', config.defaultEdgeProfileId, true) } };
}

/** Removes the island and the cutouts that were on it. */
export function removeIsland(design: QuoteDesign): QuoteDesign {
  if (!design.island) return design;
  const { island: _removed, ...rest } = design;
  return { ...rest, cutouts: design.cutouts.filter((c) => pieceOf(c) !== 'island') };
}

export function setIslandPosition(design: QuoteDesign, x: number, y: number): QuoteDesign {
  return design.island ? { ...design, island: { ...design.island, x, y } } : design;
}

// ---------- Cutouts ----------

/** Adds a cutout at a free spot on the given piece, or returns null when it has no room. */
export function addCutout(design: QuoteDesign, typeId: string, config: PricingConfig, piece: PieceId = 'main'): QuoteDesign | null {
  const type = config.cutoutTypes.find((t) => t.id === typeId);
  const target = getPieces(design).find((p) => p.id === piece);
  if (!type || !target) return null;
  const size = { width: type.defaultWidth, depth: type.defaultDepth };
  const here = cutoutsOnPiece(design.cutouts, piece);

  // A faucet hole belongs just behind a sink on the same piece, if there is one.
  const sink = here.find((c) => c.typeId.startsWith('sink'));
  const prefer = type.appearance === 'hole' && sink ? { x: sink.x, y: sink.y - sink.depth / 2 - 2.5 } : undefined;

  const spot = findCutoutPlacement(size, target.layout, here, prefer);
  if (!spot) return null;
  const cutout: Cutout = { id: newId('cut'), piece, typeId, x: spot.x, y: spot.y, ...size };
  return { ...design, cutouts: [...design.cutouts, cutout] };
}

/** Moves a cutout to the other piece (e.g. the sink onto the island), at a free spot. Null if no room. */
export function moveCutoutToPiece(design: QuoteDesign, id: string, piece: PieceId): QuoteDesign | null {
  const cutout = design.cutouts.find((c) => c.id === id);
  const target = getPieces(design).find((p) => p.id === piece);
  if (!cutout || !target) return null;
  if (pieceOf(cutout) === piece) return design;
  const spot = findCutoutPlacement(cutout, target.layout, cutoutsOnPiece(design.cutouts, piece));
  if (!spot) return null;
  return { ...design, cutouts: design.cutouts.map((c) => (c.id === id ? { ...c, piece, x: spot.x, y: spot.y } : c)) };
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
