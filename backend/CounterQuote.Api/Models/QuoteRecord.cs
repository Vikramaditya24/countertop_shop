namespace CounterQuote.Api.Models;

/// <summary>
/// A persisted quote: the design, the pricing it was calculated with and the resulting estimate.
/// The design is stored as one row with the layout, edges, cutouts and enabled charges as JSON
/// text (they are only ever read and written as a whole); the columns that are queried or used
/// to guard the catalog (job, material, shape, total) are real columns. The API shape is
/// <see cref="Domain.Quote"/>; see Data/Mapping.cs.
/// </summary>
public class QuoteRecord
{
    /// <summary>Client-generated id (the frontend uses "quote_&lt;jobId&gt;").</summary>
    public string Id { get; set; } = "";
    public int JobId { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    // Design
    public string Shape { get; set; } = "";
    public string Placement { get; set; } = "";
    public double? WastePercentOverride { get; set; }
    public string MaterialId { get; set; } = "";
    public string Notes { get; set; } = "";
    public string LayoutJson { get; set; } = "{}";
    /// <summary>The optional island ({layout, x, y, edges}) as JSON text; null when the quote has no island.</summary>
    public string? IslandJson { get; set; }
    public string EdgesJson { get; set; } = "[]";
    public string CutoutsJson { get; set; } = "[]";
    public string EnabledChargeIdsJson { get; set; } = "[]";

    // Pricing snapshot
    public string PricingConfigId { get; set; } = "";
    public int PricingConfigVersion { get; set; }
    public double Total { get; set; }
    public string EstimateJson { get; set; } = "{}";
}
