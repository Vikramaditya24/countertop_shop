namespace CounterQuote.Api.Domain;

// Wire/domain types. They mirror frontend/src/domain/types.ts field for field
// (camelCase JSON), so the frontend's `Quote`, `PricingConfig` and `Estimate`
// shapes can be sent to and received from the API unchanged. Null members are
// omitted from JSON (see Program.cs), matching the TypeScript optional fields.

public static class Shapes
{
    public const string Rectangle = "rectangle";
    public const string LShape = "l-shape";
    public const string UShape = "u-shape";
    public static readonly string[] All = [Rectangle, LShape, UShape];
}

public static class PieceIds
{
    public const string Main = "main";
    public const string Island = "island";
    public static readonly string[] All = [Main, Island];
}

/// <summary>
/// Legacy. The frontend no longer sends a placement (an island is now a separate piece, see
/// <see cref="IslandPiece"/>). Kept only so existing rows and clients keep working.
/// </summary>
public static class Placements
{
    public const string AgainstWalls = "against-walls";
    public const string Island = "island";
    public static readonly string[] All = [AgainstWalls, Island];
}

public static class EdgeConditions
{
    public const string Wall = "wall";
    public const string Exposed = "exposed";
    public static readonly string[] All = [Wall, Exposed];
}

/// <summary>
/// Layout as one flat object with a `shape` discriminator, exactly like the
/// frontend's Layout union. Only the dimensions relevant to the shape are set.
/// Lengths are inches.
/// </summary>
public class Layout
{
    public string Shape { get; set; } = "";
    public double? Width { get; set; }
    public double? Depth { get; set; }
    // l-shape
    public double? RunDepth { get; set; }
    public double? LegWidth { get; set; }
    public bool? Mirrored { get; set; }
    // u-shape
    public double? BackDepth { get; set; }
    public double? LeftLegWidth { get; set; }
    public double? RightLegWidth { get; set; }
}

public class EdgeConfig
{
    public string EdgeId { get; set; } = "";
    public string Condition { get; set; } = "";
    public string ProfileId { get; set; } = "";
}

/// <summary>A hole positioned by its center in the coordinates of the piece it sits on.</summary>
public class Cutout
{
    public string Id { get; set; } = "";
    /// <summary>"main" or "island". Null (older quotes) means the main counter.</summary>
    public string? Piece { get; set; }
    public string TypeId { get; set; } = "";
    public double X { get; set; }
    public double Y { get; set; }
    public double Width { get; set; }
    public double Depth { get; set; }
}

/// <summary>
/// A separate, freestanding countertop (e.g. a kitchen island) next to the main counter. Always a
/// rectangle. X/Y place its back-left corner in the main counter's coordinates (origin = the main
/// counter's back-left corner, y grows away from the back wall). It has its own edges and cutouts.
/// </summary>
public class IslandPiece
{
    public Layout Layout { get; set; } = new();
    public double X { get; set; }
    public double Y { get; set; }
    public List<EdgeConfig> Edges { get; set; } = [];
}

/// <summary>Everything the salesperson chooses; the input to the pricing engine.</summary>
public class QuoteDesign
{
    public Layout Layout { get; set; } = new();
    /// <summary>Optional separate island counter. Null means the quote has only the main counter.</summary>
    public IslandPiece? Island { get; set; }
    /// <summary>Legacy, see <see cref="Placements"/>. Ignored by pricing.</summary>
    public string Placement { get; set; } = Placements.AgainstWalls;
    /// <summary>Per-quote override of the config's waste %. Null means "use the default".</summary>
    public double? WastePercentOverride { get; set; }
    public string MaterialId { get; set; } = "";
    public List<EdgeConfig> Edges { get; set; } = [];
    public List<Cutout> Cutouts { get; set; } = [];
    public List<string> EnabledChargeIds { get; set; } = [];
    public string Notes { get; set; } = "";
}

public class EdgeProfile
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";
    /// <summary>0 means the profile is included in the fabrication rate.</summary>
    public double RatePerLinearFoot { get; set; }
}

public class CutoutType
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";
    public double RatePerUnit { get; set; }
    public double DefaultWidth { get; set; }
    public double DefaultDepth { get; set; }
    /// <summary>sink | cooktop | hole</summary>
    public string Appearance { get; set; } = "";
}

public class OptionalCharge
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";
    /// <summary>flat | perSqFt</summary>
    public string Basis { get; set; } = "";
    public double Rate { get; set; }
    public bool DefaultEnabled { get; set; }
}

public class PricingConfig
{
    public string Id { get; set; } = "";
    /// <summary>Server-managed: bumped on every update so quotes can record which version priced them.</summary>
    public int Version { get; set; }
    public string Label { get; set; } = "";
    public string Currency { get; set; } = "USD";
    public string Disclaimer { get; set; } = "";
    /// <summary>Extra material ordered to cover cut-offs and breakage, as a % of net area.</summary>
    public double WastePercent { get; set; }
    public double FabricationRatePerSqFt { get; set; }
    public double TaxRatePercent { get; set; }
    public string DefaultEdgeProfileId { get; set; } = "";
    public List<EdgeProfile> EdgeProfiles { get; set; } = [];
    public List<CutoutType> CutoutTypes { get; set; } = [];
    public List<OptionalCharge> OptionalCharges { get; set; } = [];
}

public class LineItem
{
    public string Id { get; set; } = "";
    /// <summary>material | waste | fabrication | edge | cutout | charge</summary>
    public string Category { get; set; } = "";
    public string Label { get; set; } = "";
    public string? Detail { get; set; }
    public double Quantity { get; set; }
    /// <summary>sqft | lf | each | flat</summary>
    public string Unit { get; set; } = "";
    public double Rate { get; set; }
    public double Amount { get; set; }
    /// <summary>True when shown for transparency but with no separate charge.</summary>
    public bool? Included { get; set; }
}

/// <summary>Area of one countertop piece. The estimate's totals cover all pieces together.</summary>
public class PieceArea
{
    public string Id { get; set; } = "";
    public string Label { get; set; } = "";
    public double AreaSqFt { get; set; }
}

public class Estimate
{
    public string Currency { get; set; } = "USD";
    public double AreaSqFt { get; set; }
    /// <summary>Per-piece areas (counter, then island if present). Estimates saved before islands have none.</summary>
    public List<PieceArea> Pieces { get; set; } = [];
    public double WastePercent { get; set; }
    public double ExposedEdgeLinearFeet { get; set; }
    public List<LineItem> Items { get; set; } = [];
    public double Subtotal { get; set; }
    public double TaxRatePercent { get; set; }
    public double Tax { get; set; }
    public double Total { get; set; }
    /// <summary>Problems with the inputs (unknown material, ...). Empty when all is well.</summary>
    public List<string> Issues { get; set; } = [];
}

public class PricingRef
{
    public string ConfigId { get; set; } = "";
    public int ConfigVersion { get; set; }
}

/// <summary>Request body for creating or replacing a quote. Anything else the client sends (estimate, dates, pricing) is ignored: the server owns those.</summary>
public class QuoteWrite : QuoteDesign
{
    /// <summary>Client-generated id. Empty on create means "generate one".</summary>
    public string Id { get; set; } = "";
    public int JobId { get; set; }
}

/// <summary>A saved quote, exactly the frontend's `Quote`.</summary>
public class Quote : QuoteWrite
{
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public PricingRef Pricing { get; set; } = new();
    public Estimate Estimate { get; set; } = new();
}

/// <summary>A cutout that cannot be placed where it is: "outside" the outline or too close ("overlap") to another.</summary>
public record CutoutProblemItem(string Id, string Problem);

/// <summary>
/// Result of pricing a design without saving it. `Estimate` is null when the layout itself is
/// invalid (it has no area to price); `LayoutIssues` then says why.
/// </summary>
public class EstimateResult
{
    public PricingRef Pricing { get; set; } = new();
    public Estimate? Estimate { get; set; }
    public List<LayoutIssue> LayoutIssues { get; set; } = [];
    public List<CutoutProblemItem> CutoutProblems { get; set; } = [];
    /// <summary>"overlap" when the island covers part of the counter (a warning, like cutout problems), else null.</summary>
    public string? IslandProblem { get; set; }
}
