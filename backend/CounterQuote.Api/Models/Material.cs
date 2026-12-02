using System.Text.Json.Serialization;

namespace CounterQuote.Api.Models;

/// <summary>
/// A catalog material. Doubles as the wire type: it mirrors the frontend's `Material`
/// (camelCase JSON). Supply-only price per square foot; fabrication is priced separately.
/// </summary>
public class Material
{
    /// <summary>Stable slug (e.g. "quartz-midnight"). Quotes reference materials by this id.</summary>
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    /// <summary>Material family, e.g. Quartz, Granite.</summary>
    public string Type { get; set; } = "";
    /// <summary>white | beige | grey | black | brown | blue | green</summary>
    public string ColorFamily { get; set; } = "";
    public string Description { get; set; } = "";
    public double RatePerSqFt { get; set; }
    /// <summary>Display colour (#RRGGBB) used for thumbnails and the countertop fill.</summary>
    public string Swatch { get; set; } = "";
    /// <summary>solid | speckled | veined</summary>
    public string Pattern { get; set; } = "";
    public string? ImageUrl { get; set; }

    /// <summary>Keeps the catalog in a stable, meaningful order. Server-managed; not part of the API.</summary>
    [JsonIgnore]
    public int SortOrder { get; set; }
}
