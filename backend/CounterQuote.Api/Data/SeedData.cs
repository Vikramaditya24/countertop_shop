using CounterQuote.Api.Domain;
using CounterQuote.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace CounterQuote.Api.Data;

/// <summary>
/// Initial catalog, copied from frontend/src/services/mock/catalogData.ts (the example data). It is
/// written to the database once, on first start; after that the database is the source of truth and
/// is edited through the API. SeedDataTests compares this with the frontend's data (parity.json).
/// </summary>
public static class SeedData
{
    public static List<Material> DefaultMaterials() =>
    [
        new() { Id = "quartz", Name = "Quartz", Type = "Quartz", ColorFamily = "white", Pattern = "speckled", Description = "Engineered, non-porous, consistent pattern", RatePerSqFt = 58, Swatch = "#E4E1DA", SortOrder = 1 },
        new() { Id = "granite", Name = "Granite", Type = "Granite", ColorFamily = "grey", Pattern = "speckled", Description = "Natural stone, heat resistant", RatePerSqFt = 52, Swatch = "#BDB7AD", SortOrder = 2 },
        new() { Id = "marble", Name = "Marble", Type = "Marble", ColorFamily = "white", Pattern = "veined", Description = "Natural stone, soft veining, needs sealing", RatePerSqFt = 78, Swatch = "#EEEDEA", SortOrder = 3 },
        new() { Id = "quartzite", Name = "Quartzite", Type = "Quartzite", ColorFamily = "grey", Pattern = "veined", Description = "Natural stone, harder than granite", RatePerSqFt = 85, Swatch = "#D5D8D6", SortOrder = 4 },
        new() { Id = "porcelain", Name = "Porcelain", Type = "Porcelain", ColorFamily = "grey", Pattern = "solid", Description = "Large-format ceramic slab, very low maintenance", RatePerSqFt = 62, Swatch = "#DAD9D6", SortOrder = 5 },
        new() { Id = "quartz-midnight", Name = "Quartz Midnight", Type = "Quartz", ColorFamily = "black", Pattern = "speckled", Description = "Engineered, deep black with fine flecks", RatePerSqFt = 62, Swatch = "#2F3235", SortOrder = 6 },
        new() { Id = "quartz-greige", Name = "Quartz Greige", Type = "Quartz", ColorFamily = "beige", Pattern = "speckled", Description = "Engineered, warm neutral", RatePerSqFt = 58, Swatch = "#CFC5B6", SortOrder = 7 },
        new() { Id = "granite-black", Name = "Granite Absolute Black", Type = "Granite", ColorFamily = "black", Pattern = "solid", Description = "Natural stone, uniform black", RatePerSqFt = 56, Swatch = "#25282A", SortOrder = 8 },
        new() { Id = "granite-tan", Name = "Granite Tan Brown", Type = "Granite", ColorFamily = "brown", Pattern = "speckled", Description = "Natural stone, brown with dark flecks", RatePerSqFt = 54, Swatch = "#8C6B50", SortOrder = 9 },
        new() { Id = "marble-grey", Name = "Marble Grey Veined", Type = "Marble", ColorFamily = "grey", Pattern = "veined", Description = "Natural stone, grey with white veining", RatePerSqFt = 82, Swatch = "#B7BABB", SortOrder = 10 },
        new() { Id = "quartzite-sand", Name = "Quartzite Sand", Type = "Quartzite", ColorFamily = "beige", Pattern = "veined", Description = "Natural stone, sandy tones with soft veins", RatePerSqFt = 88, Swatch = "#D9CDB8", SortOrder = 11 },
        new() { Id = "porcelain-white", Name = "Porcelain Matte White", Type = "Porcelain", ColorFamily = "white", Pattern = "solid", Description = "Large-format ceramic slab, matte white", RatePerSqFt = 64, Swatch = "#F0EFEC", SortOrder = 12 },
        new() { Id = "porcelain-charcoal", Name = "Porcelain Charcoal", Type = "Porcelain", ColorFamily = "black", Pattern = "solid", Description = "Large-format ceramic slab, charcoal", RatePerSqFt = 66, Swatch = "#3A3E41", SortOrder = 13 },
    ];

    public static PricingConfig DefaultPricingConfig() => new()
    {
        Id = "example-pricing",
        Version = 1,
        Label = "Example pricing",
        Currency = "USD",
        Disclaimer = "Illustrative example rates for this prototype. They are configurable and are not verified fabricator or industry pricing.",
        WastePercent = 15,
        FabricationRatePerSqFt = 28,
        TaxRatePercent = 8,
        DefaultEdgeProfileId = "eased",
        EdgeProfiles =
        [
            new() { Id = "eased", Name = "Eased", Description = "Standard softened edge, included in fabrication", RatePerLinearFoot = 0 },
            new() { Id = "bullnose", Name = "Bullnose", Description = "Fully rounded edge", RatePerLinearFoot = 14 },
            new() { Id = "bevel", Name = "Bevel", Description = "Angled edge", RatePerLinearFoot = 10 },
            new() { Id = "ogee", Name = "Ogee", Description = "Decorative S-curve edge", RatePerLinearFoot = 24 },
        ],
        CutoutTypes =
        [
            new() { Id = "sink-undermount", Name = "Undermount sink cutout", Description = "Polished cutout edge", RatePerUnit = 175, DefaultWidth = 30, DefaultDepth = 18, Appearance = "sink" },
            new() { Id = "sink-dropin", Name = "Drop-in sink cutout", Description = "Sink sits on top of the stone", RatePerUnit = 95, DefaultWidth = 25, DefaultDepth = 22, Appearance = "sink" },
            new() { Id = "cooktop", Name = "Cooktop cutout", Description = "Rectangular appliance cutout", RatePerUnit = 120, DefaultWidth = 30, DefaultDepth = 21, Appearance = "cooktop" },
            new() { Id = "faucet-hole", Name = "Faucet hole", Description = "Drilled hole", RatePerUnit = 25, DefaultWidth = 1.5, DefaultDepth = 1.5, Appearance = "hole" },
        ],
        OptionalCharges =
        [
            new() { Id = "installation", Name = "Installation", Description = "On-site install, per sq ft", Basis = "perSqFt", Rate = 18, DefaultEnabled = true },
            new() { Id = "template", Name = "Template & measure", Description = "Site visit to template", Basis = "flat", Rate = 150, DefaultEnabled = true },
            new() { Id = "delivery", Name = "Delivery", Description = "Truck delivery", Basis = "flat", Rate = 120, DefaultEnabled = false },
        ],
    };

    /// <summary>Applies pending seed data. Safe to run on every start: it only fills tables that are empty.</summary>
    public static void EnsureSeeded(AppDbContext db)
    {
        if (!db.Materials.Any())
            db.Materials.AddRange(DefaultMaterials());
        if (!db.PricingConfigs.Any())
            db.PricingConfigs.Add(Mapping.ToRecord(DefaultPricingConfig(), DateTime.UtcNow));
        db.SaveChanges();
    }
}
