namespace CounterQuote.Api.Models;

/// <summary>
/// Persisted pricing configuration. Scalars are columns; the three catalog lists are stored as
/// JSON text (they are always read and written together with the config). The API shape is
/// <see cref="Domain.PricingConfig"/>; see Data/Mapping.cs.
/// </summary>
public class PricingConfigRecord
{
    public string Id { get; set; } = "";
    /// <summary>Bumped on every update so quotes can record which version priced them.</summary>
    public int Version { get; set; }
    public string Label { get; set; } = "";
    public string Currency { get; set; } = "USD";
    public string Disclaimer { get; set; } = "";
    public double WastePercent { get; set; }
    public double FabricationRatePerSqFt { get; set; }
    public double TaxRatePercent { get; set; }
    public string DefaultEdgeProfileId { get; set; } = "";
    public string EdgeProfilesJson { get; set; } = "[]";
    public string CutoutTypesJson { get; set; } = "[]";
    public string OptionalChargesJson { get; set; } = "[]";
    public DateTime UpdatedAt { get; set; }
}
