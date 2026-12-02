using System.Globalization;
using CounterQuote.Api.Models;

namespace CounterQuote.Api.Domain;

/// <summary>
/// Server-side pricing engine: a faithful port of frontend/src/pricing/calculateEstimate.ts.
/// Pure functions, no I/O. (design, materials, pricing config) -> itemized Estimate.
///
/// Model (every charge appears exactly once):
///   Material      net area x material supply rate (supply only)
///   Waste         net area x waste % x material supply rate. The % is the quote's
///                 override, else the config default. An allowance, not slab yield.
///   Fabrication   net area x fabrication rate (cutting, polishing, seams, standard eased edge)
///   Edge profiles exposed edge length x profile rate. Wall edges are never charged;
///                 a 0-rate profile is "included" in fabrication.
///   Cutouts       quantity x per-type rate (on either piece)
///   Optional      flat or per-sq-ft charges switched on for the quote
///   Tax           subtotal x tax rate
///
/// Pieces: the main counter and an optional island are priced together. Their areas add up for
/// material, waste, fabrication and per-sq-ft services; each piece's exposed edges are charged by
/// profile (island edges default to finished). See <see cref="Pieces"/>.
///
/// Conventions kept from the frontend so both sides give identical numbers:
///   - Area is the gross outline area; cutouts are NOT deducted.
///   - Quantities are rounded to 2 decimals before multiplying, so every line
///     reads quantity x rate = amount. Amounts are rounded to cents and the
///     subtotal is the sum of the rounded line amounts.
///   - Arithmetic uses IEEE doubles and JavaScript's Math.round semantics (ties
///     toward +infinity), not banker's rounding, to match the frontend exactly.
///   - Seams, slab yield and inside-corner radii are not modelled.
/// </summary>
public static class PricingEngine
{
    // JavaScript's Number.EPSILON. (C#'s double.Epsilon is a different constant.)
    private const double JsEpsilon = 2.220446049250313e-16;

    /// <summary>JavaScript Math.round: nearest integer, ties toward +infinity.</summary>
    private static double JsRound(double x)
    {
        double floor = Math.Floor(x);
        return x - floor >= 0.5 ? floor + 1 : floor;
    }

    public static double RoundMoney(double n) => JsRound((n + JsEpsilon) * 100) / 100;

    private static string Num(double n) => n.ToString("R", CultureInfo.InvariantCulture);

    public static Estimate Calculate(QuoteDesign input, PricingConfig config, IReadOnlyList<Material> materials)
    {
        var issues = new List<string>();
        var items = new List<LineItem>();

        List<Piece> pieces = Pieces.GetPieces(input);
        var pieceAreas = pieces
            .Select(p => new PieceArea { Id = p.Id, Label = p.Label, AreaSqFt = RoundMoney(Geometry.GetAreaSqFt(p.Layout)) })
            .ToList();
        double rawArea = 0;
        foreach (Piece piece in pieces) rawArea += Geometry.GetAreaSqFt(piece.Layout);
        double areaSqFt = RoundMoney(rawArea);
        double wastePercent = config.WastePercent;
        if (input.WastePercentOverride is double overridePercent)
        {
            if (double.IsFinite(overridePercent) && overridePercent >= 0) wastePercent = overridePercent;
            else issues.Add($"Invalid waste percentage. Using the default {Num(config.WastePercent)}%.");
        }
        Material? material = materials.FirstOrDefault(m => m.Id == input.MaterialId);
        if (material is null) issues.Add($"Unknown material \"{input.MaterialId}\". Material cost is not included.");

        // Material (supply only) and waste.
        if (material is not null)
        {
            items.Add(Line("material", "material", $"{material.Name} slab", areaSqFt, "sqft", material.RatePerSqFt,
                detail: (pieces.Count > 1
                    ? string.Join(" + ", pieceAreas.Select(p => $"{p.Label} {Num(p.AreaSqFt)} sq ft")) + ". "
                    : "") + "Supply only. Fabrication and installation are charged separately below."));
            double wasteSqFt = RoundMoney(areaSqFt * wastePercent / 100);
            if (wasteSqFt > 0)
            {
                items.Add(Line("waste", "waste", "Estimated waste allowance", wasteSqFt, "sqft", material.RatePerSqFt,
                    detail: $"{Num(wastePercent)}% of {Num(areaSqFt)} sq ft for cut-offs and breakage. An estimate, not actual slab yield."));
            }
        }

        // Fabrication
        items.Add(Line("fabrication", "fabrication", "Fabrication", areaSqFt, "sqft", config.FabricationRatePerSqFt,
            detail: "Cutting, polishing, seams and standard eased edge"));

        // Edge profiles: only exposed edges count. Insertion order is kept for the "unknown profile" issues.
        var exposedByProfile = new Dictionary<string, (double Inches, List<string> Labels)>();
        var profileOrder = new List<string>();
        double exposedInches = 0;
        foreach (Piece piece in pieces)
        {
            foreach (EdgeGeometry edge in Geometry.GetEdges(piece.Layout))
            {
                EdgeConfig? chosen = piece.Edges.FirstOrDefault(e => e.EdgeId == edge.Id);
                string defaultCondition = piece.FinishedByDefault || !edge.WallByDefault ? EdgeConditions.Exposed : EdgeConditions.Wall;
                if ((chosen?.Condition ?? defaultCondition) != EdgeConditions.Exposed) continue;
                string profileId = chosen?.ProfileId ?? config.DefaultEdgeProfileId;
                if (!exposedByProfile.TryGetValue(profileId, out var entry))
                {
                    entry = (0, new List<string>());
                    profileOrder.Add(profileId);
                }
                entry.Labels.Add(pieces.Count > 1 ? $"{piece.Label} {edge.Label.ToLowerInvariant()}" : edge.Label);
                exposedByProfile[profileId] = (entry.Inches + edge.Length, entry.Labels);
                exposedInches += edge.Length;
            }
        }
        foreach (EdgeProfile profile in config.EdgeProfiles)
        {
            if (!exposedByProfile.TryGetValue(profile.Id, out var entry)) continue;
            items.Add(Line($"edge:{profile.Id}", "edge", $"{profile.Name} edge", RoundMoney(entry.Inches / 12), "lf",
                profile.RatePerLinearFoot, detail: string.Join(", ", entry.Labels), included: profile.RatePerLinearFoot == 0));
        }
        foreach (string profileId in profileOrder)
        {
            if (!config.EdgeProfiles.Any(p => p.Id == profileId))
                issues.Add($"Unknown edge profile \"{profileId}\". It is not priced.");
        }

        // Cutouts, grouped by type.
        foreach (CutoutType type in config.CutoutTypes)
        {
            int count = input.Cutouts.Count(c => c.TypeId == type.Id);
            if (count > 0) items.Add(Line($"cutout:{type.Id}", "cutout", type.Name, count, "each", type.RatePerUnit));
        }
        foreach (string typeId in input.Cutouts.Select(c => c.TypeId).Distinct())
        {
            if (!config.CutoutTypes.Any(t => t.Id == typeId))
                issues.Add($"Unknown cutout type \"{typeId}\". It is not priced.");
        }

        // Optional charges that are switched on.
        foreach (OptionalCharge charge in config.OptionalCharges)
        {
            if (!input.EnabledChargeIds.Contains(charge.Id)) continue;
            items.Add(charge.Basis == "flat"
                ? Line($"charge:{charge.Id}", "charge", charge.Name, 1, "flat", charge.Rate)
                : Line($"charge:{charge.Id}", "charge", charge.Name, areaSqFt, "sqft", charge.Rate));
        }

        double sum = 0;
        foreach (LineItem item in items) sum += item.Amount;
        double subtotal = RoundMoney(sum);
        double tax = RoundMoney(subtotal * config.TaxRatePercent / 100);
        return new Estimate
        {
            Currency = config.Currency,
            AreaSqFt = areaSqFt,
            Pieces = pieceAreas,
            WastePercent = wastePercent,
            ExposedEdgeLinearFeet = RoundMoney(exposedInches / 12),
            Items = items,
            Subtotal = subtotal,
            TaxRatePercent = config.TaxRatePercent,
            Tax = tax,
            Total = RoundMoney(subtotal + tax),
            Issues = issues,
        };
    }

    private static LineItem Line(string id, string category, string label, double quantity, string unit, double rate,
        string? detail = null, bool? included = null) => new()
    {
        Id = id,
        Category = category,
        Label = label,
        Detail = detail,
        Quantity = quantity,
        Unit = unit,
        Rate = rate,
        Amount = RoundMoney(quantity * rate),
        Included = included,
    };
}
