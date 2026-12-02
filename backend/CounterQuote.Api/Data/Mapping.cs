using System.Text.Json;
using System.Text.Json.Serialization;
using CounterQuote.Api.Domain;
using CounterQuote.Api.Models;

namespace CounterQuote.Api.Data;

/// <summary>JSON used for the text columns. Same conventions as the API (camelCase, nulls omitted).</summary>
public static class StoredJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    public static string Write<T>(T value) => JsonSerializer.Serialize(value, Options);

    public static T Read<T>(string json) where T : new() =>
        JsonSerializer.Deserialize<T>(json, Options) ?? new T();
}

/// <summary>Converts between persisted records and the API/domain shapes (the frontend's `PricingConfig` and `Quote`).</summary>
public static class Mapping
{
    // ----- pricing config -----

    public static PricingConfig ToConfig(PricingConfigRecord r) => new()
    {
        Id = r.Id,
        Version = r.Version,
        Label = r.Label,
        Currency = r.Currency,
        Disclaimer = r.Disclaimer,
        WastePercent = r.WastePercent,
        FabricationRatePerSqFt = r.FabricationRatePerSqFt,
        TaxRatePercent = r.TaxRatePercent,
        DefaultEdgeProfileId = r.DefaultEdgeProfileId,
        EdgeProfiles = StoredJson.Read<List<EdgeProfile>>(r.EdgeProfilesJson),
        CutoutTypes = StoredJson.Read<List<CutoutType>>(r.CutoutTypesJson),
        OptionalCharges = StoredJson.Read<List<OptionalCharge>>(r.OptionalChargesJson),
    };

    /// <summary>Copies the config's values onto the record. Id and Version are managed by the caller.</summary>
    public static void Apply(PricingConfigRecord r, PricingConfig c)
    {
        r.Label = c.Label.Trim();
        r.Currency = c.Currency;
        r.Disclaimer = c.Disclaimer ?? "";
        r.WastePercent = c.WastePercent;
        r.FabricationRatePerSqFt = c.FabricationRatePerSqFt;
        r.TaxRatePercent = c.TaxRatePercent;
        r.DefaultEdgeProfileId = c.DefaultEdgeProfileId;
        r.EdgeProfilesJson = StoredJson.Write(c.EdgeProfiles);
        r.CutoutTypesJson = StoredJson.Write(c.CutoutTypes);
        r.OptionalChargesJson = StoredJson.Write(c.OptionalCharges);
    }

    public static PricingConfigRecord ToRecord(PricingConfig c, DateTime now)
    {
        var record = new PricingConfigRecord { Id = c.Id, Version = c.Version, UpdatedAt = now };
        Apply(record, c);
        return record;
    }

    // ----- quotes -----

    public static Quote ToQuote(QuoteRecord r) => new()
    {
        Id = r.Id,
        JobId = r.JobId,
        CreatedAt = r.CreatedAt,
        UpdatedAt = r.UpdatedAt,
        Layout = StoredJson.Read<Layout>(r.LayoutJson),
        Island = r.IslandJson is null ? null : StoredJson.Read<IslandPiece>(r.IslandJson),
        Placement = r.Placement,
        WastePercentOverride = r.WastePercentOverride,
        MaterialId = r.MaterialId,
        Edges = StoredJson.Read<List<EdgeConfig>>(r.EdgesJson),
        Cutouts = StoredJson.Read<List<Cutout>>(r.CutoutsJson),
        EnabledChargeIds = StoredJson.Read<List<string>>(r.EnabledChargeIdsJson),
        Notes = r.Notes,
        Pricing = new PricingRef { ConfigId = r.PricingConfigId, ConfigVersion = r.PricingConfigVersion },
        Estimate = StoredJson.Read<Estimate>(r.EstimateJson),
    };

    /// <summary>Writes a validated design plus its freshly calculated estimate onto the record. Dates are set by the caller.</summary>
    public static void Apply(QuoteRecord r, QuoteDesign design, PricingConfig config, Estimate estimate)
    {
        r.Shape = design.Layout.Shape;
        r.Placement = design.Placement;
        r.IslandJson = design.Island is null ? null : StoredJson.Write(design.Island);
        r.WastePercentOverride = design.WastePercentOverride;
        r.MaterialId = design.MaterialId;
        r.Notes = design.Notes;
        r.LayoutJson = StoredJson.Write(design.Layout);
        r.EdgesJson = StoredJson.Write(design.Edges);
        r.CutoutsJson = StoredJson.Write(design.Cutouts);
        r.EnabledChargeIdsJson = StoredJson.Write(design.EnabledChargeIds);
        r.PricingConfigId = config.Id;
        r.PricingConfigVersion = config.Version;
        r.Total = estimate.Total;
        r.EstimateJson = StoredJson.Write(estimate);
    }
}
