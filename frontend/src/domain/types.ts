/**
 * Domain model for the countertop quoting tool.
 *
 * Everything here is plain, serializable data (no functions, no class
 * instances, no Dates) so it can be sent to / received from a backend as JSON.
 * All lengths are in inches and all areas in square inches unless a field name
 * says otherwise. Money is in the pricing config's currency, rounded to cents.
 */

// ---------- Geometry / layout ----------

export interface Point {
  x: number;
  y: number;
}

export type ShapeType = 'rectangle' | 'l-shape' | 'u-shape';

/**
 * Layout coordinates: origin is the back-left corner of the bounding box,
 * x grows to the right, y grows toward the front (away from the back wall).
 */
export interface RectangleLayout {
  shape: 'rectangle';
  width: number;
  depth: number;
}

/** Back run along the top plus one leg running toward the front. */
export interface LShapeLayout {
  shape: 'l-shape';
  /** Overall width of the bounding box. */
  width: number;
  /** Overall depth of the bounding box. */
  depth: number;
  /** Depth (front-to-back) of the back run. */
  runDepth: number;
  /** Width (side-to-side) of the leg. */
  legWidth: number;
  /** When true the leg is on the right instead of the left. */
  mirrored: boolean;
}

/** Back run plus two legs running toward the front. */
export interface UShapeLayout {
  shape: 'u-shape';
  width: number;
  depth: number;
  backDepth: number;
  leftLegWidth: number;
  rightLegWidth: number;
}

export type Layout = RectangleLayout | LShapeLayout | UShapeLayout;

export type DimensionKey =
  | 'width'
  | 'depth'
  | 'runDepth'
  | 'legWidth'
  | 'backDepth'
  | 'leftLegWidth'
  | 'rightLegWidth';

// ---------- Design choices ----------

export type EdgeCondition = 'wall' | 'exposed';

/** Per-edge choice. `edgeId` is a stable semantic id (e.g. "back", "leg-end"). */
export interface EdgeConfig {
  edgeId: string;
  /** "wall" edges are unfinished (against a wall) and never charged for profiling. */
  condition: EdgeCondition;
  profileId: string;
}

/** Which countertop piece something belongs to: the main counter or the separate island. */
export type PieceId = 'main' | 'island';

/** A rectangular (or round) hole, positioned by its center in its piece's own coordinates. */
export interface Cutout {
  id: string;
  /** Piece the cutout sits on. Absent (older quotes) means the main counter. */
  piece?: PieceId;
  typeId: string;
  x: number;
  y: number;
  width: number;
  depth: number;
}

/** Everything the salesperson chooses. This is the input to the pricing engine. */
/**
 * A separate, freestanding countertop (e.g. a kitchen island) next to the main counter.
 * It reuses the rectangle geometry; `x`/`y` place its back-left corner in the main
 * counter's coordinate system (origin = main counter's back-left corner, y grows
 * away from the back wall). It has its own edge configuration and can hold cutouts.
 */
export interface IslandPiece {
  layout: RectangleLayout;
  x: number;
  y: number;
  edges: EdgeConfig[];
}

export interface QuoteDesign {
  layout: Layout;
  /** Optional separate island counter. Absent means the quote has only the main counter. */
  island?: IslandPiece;
  /** Per-quote override of the config's waste %. Absent means "use the default". */
  wastePercentOverride?: number;
  materialId: string;
  edges: EdgeConfig[];
  cutouts: Cutout[];
  /** Ids of optional charges (installation, delivery, ...) that are switched on. */
  enabledChargeIds: string[];
  notes: string;
}

// ---------- Catalog / pricing configuration ----------

export type ColorFamily = 'white' | 'beige' | 'grey' | 'black' | 'brown' | 'blue' | 'green';
/** Placeholder look for a material thumbnail when there is no slab photo. */
export type MaterialPattern = 'solid' | 'speckled' | 'veined';

export interface Material {
  id: string;
  name: string;
  /** Material family, e.g. Quartz, Granite. */
  type: string;
  colorFamily: ColorFamily;
  description: string;
  /** Supply-only price per square foot. Excludes fabrication and installation. */
  ratePerSqFt: number;
  /** Display colour used for the thumbnail and the countertop fill. */
  swatch: string;
  pattern: MaterialPattern;
  /** Optional slab photo URL. When absent a swatch + pattern placeholder is drawn. */
  imageUrl?: string;
}

export interface EdgeProfile {
  id: string;
  name: string;
  description: string;
  /** 0 means the profile is included in the fabrication rate. */
  ratePerLinearFoot: number;
}

export interface CutoutType {
  id: string;
  name: string;
  description: string;
  ratePerUnit: number;
  defaultWidth: number;
  defaultDepth: number;
  appearance: 'sink' | 'cooktop' | 'hole';
}

export interface OptionalCharge {
  id: string;
  name: string;
  description: string;
  basis: 'flat' | 'perSqFt';
  rate: number;
  defaultEnabled: boolean;
}

export interface PricingConfig {
  id: string;
  /** Bump when rates change so saved quotes can say which version priced them. */
  version: number;
  label: string;
  currency: 'USD';
  disclaimer: string;
  /** Extra material ordered to cover cut-offs and breakage, as a % of net area. */
  wastePercent: number;
  /** Cutting, polishing, seams and the default eased edge. */
  fabricationRatePerSqFt: number;
  taxRatePercent: number;
  defaultEdgeProfileId: string;
  edgeProfiles: EdgeProfile[];
  cutoutTypes: CutoutType[];
  optionalCharges: OptionalCharge[];
}

// ---------- Estimate ----------

export type LineItemCategory = 'material' | 'waste' | 'fabrication' | 'edge' | 'cutout' | 'charge';
export type LineItemUnit = 'sqft' | 'lf' | 'each' | 'flat';

export interface LineItem {
  id: string;
  category: LineItemCategory;
  label: string;
  detail?: string;
  quantity: number;
  unit: LineItemUnit;
  rate: number;
  amount: number;
  /** True when the item is shown for transparency but has no separate charge. */
  included?: boolean;
}

export interface Estimate {
  currency: 'USD';
  areaSqFt: number;
  /** Waste % actually applied (the quote's override or the config default). */
  wastePercent: number;
  /** Area of each countertop piece (the totals above cover all pieces together). */
  pieces: { id: PieceId; label: string; areaSqFt: number }[];
  exposedEdgeLinearFeet: number;
  items: LineItem[];
  subtotal: number;
  taxRatePercent: number;
  tax: number;
  total: number;
  /** Problems with the inputs (unknown material, ...). Empty when all is well. */
  issues: string[];
}

// ---------- Saved quote ----------

export interface Quote extends QuoteDesign {
  id: string;
  /** The job (customer) this quote belongs to. */
  jobId: number;
  createdAt: string;
  updatedAt: string;
  pricing: { configId: string; configVersion: number };
  estimate: Estimate;
}
