using CounterQuote.Api.Models;

namespace CounterQuote.Api.Domain;

/// <summary>
/// Outcome of checking a design. <see cref="Errors"/> block saving (keys are field paths such as
/// "layout.width" or "cutouts[1].typeId", matching ASP.NET validation problem details).
/// <see cref="CutoutProblems"/> are warnings only: the frontend shows them but still saves, so the
/// backend does too.
/// </summary>
public class DesignCheck
{
    public Dictionary<string, List<string>> Errors { get; } = new();
    public List<LayoutIssue> LayoutIssues { get; } = [];
    public List<CutoutProblemItem> CutoutProblems { get; } = [];
    /// <summary>"overlap" when the island covers part of the counter. A warning, like <see cref="CutoutProblems"/>.</summary>
    public string? IslandProblem { get; set; }

    /// <summary>True when the layout is a well-formed, in-range shape that can be priced.</summary>
    public bool LayoutValid { get; set; }
    public bool IsValid => Errors.Count == 0;

    public void Add(string field, string message)
    {
        if (!Errors.TryGetValue(field, out var list)) Errors[field] = list = [];
        list.Add(message);
    }
}

/// <summary>
/// Server-side design validation: geometry rules from the frontend (GeometryValidation) plus
/// structural and catalog-reference checks that only matter once designs are persisted.
/// Pure: no I/O.
/// </summary>
public static class DesignValidator
{
    public const int MaxEdges = 50;
    public const int MaxCutouts = 200;
    public const int MaxCharges = 100;
    public const int MaxNotesLength = 5000;
    public const double MaxWastePercent = 50;
    /// <summary>The island's position must stay within this many inches of the counter's back-left corner.</summary>
    public const double MaxIslandOffset = 600;

    public static DesignCheck Check(QuoteDesign design, PricingConfig config, IReadOnlyList<Material> materials)
    {
        var check = new DesignCheck();
        if (design.Layout is null)
        {
            check.Add("layout", "Layout is required.");
            return check;
        }

        Sanitize(design);

        // ----- layout -----
        foreach (LayoutIssue issue in GeometryValidation.ValidateLayout(design.Layout))
        {
            check.LayoutIssues.Add(issue);
            check.Add($"layout.{issue.Fields[0]}", issue.Message);
        }
        bool mainLayoutValid = check.LayoutIssues.Count == 0;
        bool shapeKnown = Shapes.All.Contains(design.Layout.Shape);

        // ----- island (optional separate piece) -----
        bool islandUsable = true;
        if (design.Island is { } island)
        {
            islandUsable = false;
            if (island.Layout is null) check.Add("island.layout", "Island layout is required.");
            else if (island.Layout.Shape != Shapes.Rectangle) check.Add("island.layout.shape", "The island must be a rectangle.");
            else
            {
                List<LayoutIssue> islandIssues = GeometryValidation.ValidateLayout(island.Layout);
                foreach (LayoutIssue issue in islandIssues)
                {
                    check.LayoutIssues.Add(new LayoutIssue(issue.Fields.Select(f => $"island.{f}").ToArray(), issue.Message));
                    check.Add($"island.layout.{issue.Fields[0]}", issue.Message);
                }
                islandUsable = islandIssues.Count == 0;
            }
            if (!double.IsFinite(island.X) || !double.IsFinite(island.Y))
            {
                check.Add("island.position", "Island position must be numbers.");
                islandUsable = false;
            }
            else if (island.Y < 0 || Math.Abs(island.X) > MaxIslandOffset || island.Y > MaxIslandOffset)
                check.Add("island.position", $"Island position must be within {MaxIslandOffset} in of the counter, and not behind its back wall.");
            if (island.Layout is not null)
                CheckEdges(check, "island.edges", island.Edges, Shapes.Rectangle, true, config);
        }
        check.LayoutValid = mainLayoutValid && islandUsable;

        // ----- scalars -----
        if (!Placements.All.Contains(design.Placement))
            check.Add("placement", $"Placement must be one of: {string.Join(", ", Placements.All)}.");
        if (design.WastePercentOverride is double waste && (!double.IsFinite(waste) || waste < 0 || waste > MaxWastePercent))
            check.Add("wastePercentOverride", $"Waste percentage must be between 0 and {MaxWastePercent}%.");
        if (design.Notes.Length > MaxNotesLength)
            check.Add("notes", $"Notes can be at most {MaxNotesLength} characters.");
        if (!materials.Any(m => m.Id == design.MaterialId))
            check.Add("materialId", $"Unknown material \"{design.MaterialId}\".");

        // ----- edges -----
        CheckEdges(check, "edges", design.Edges, design.Layout.Shape, shapeKnown, config);

        // ----- cutouts -----
        bool cutoutsUsable = design.Cutouts.Count <= MaxCutouts;
        if (!cutoutsUsable) check.Add("cutouts", $"At most {MaxCutouts} cutouts are allowed.");
        else
        {
            var seenCutouts = new HashSet<string>();
            for (int i = 0; i < design.Cutouts.Count; i++)
            {
                Cutout? cutout = design.Cutouts[i];
                string key = $"cutouts[{i}]";
                if (cutout is null) { check.Add(key, "Cutout is required."); cutoutsUsable = false; continue; }
                if (string.IsNullOrWhiteSpace(cutout.Id)) check.Add($"{key}.id", "Cutout id is required.");
                else if (!seenCutouts.Add(cutout.Id)) check.Add($"{key}.id", $"Cutout id \"{cutout.Id}\" is used more than once.");
                if (cutout.Piece is not null && !PieceIds.All.Contains(cutout.Piece))
                    check.Add($"{key}.piece", $"Piece must be one of: {string.Join(", ", PieceIds.All)}.");
                else if (cutout.Piece == PieceIds.Island && design.Island is null)
                    check.Add($"{key}.piece", "The cutout is on the island, but the quote has no island.");
                if (!config.CutoutTypes.Any(t => t.Id == cutout.TypeId))
                    check.Add($"{key}.typeId", $"Unknown cutout type \"{cutout.TypeId}\".");
                if (!double.IsFinite(cutout.X) || !double.IsFinite(cutout.Y))
                    check.Add($"{key}.position", "Cutout position must be numbers.");
                if (!double.IsFinite(cutout.Width) || cutout.Width <= 0 || !double.IsFinite(cutout.Depth) || cutout.Depth <= 0)
                    check.Add($"{key}.size", "Cutout width and depth must be greater than zero.");
            }
        }

        // ----- optional charges -----
        if (design.EnabledChargeIds.Count > MaxCharges)
            check.Add("enabledChargeIds", $"At most {MaxCharges} charges are allowed.");
        else
            foreach (string? chargeId in design.EnabledChargeIds.Distinct())
                if (!config.OptionalCharges.Any(c => c.Id == chargeId))
                    check.Add("enabledChargeIds", $"Unknown optional charge \"{chargeId}\".");

        // ----- placement (warnings) -----
        // Only meaningful on valid layouts and well-formed cutouts, and never blocks saving.
        // Each cutout is checked against the piece it sits on, in that piece's own coordinates.
        if (check.LayoutValid && cutoutsUsable
            && design.Cutouts.All(c => double.IsFinite(c.X) && double.IsFinite(c.Y) && double.IsFinite(c.Width) && double.IsFinite(c.Depth)))
        {
            foreach (Piece piece in Pieces.GetPieces(design))
            {
                List<Cutout> here = Pieces.CutoutsOnPiece(design.Cutouts, piece.Id);
                foreach (Cutout cutout in here)
                {
                    string? problem = GeometryValidation.GetCutoutProblem(cutout, piece.Layout, here);
                    if (problem is not null) check.CutoutProblems.Add(new CutoutProblemItem(cutout.Id, problem));
                }
            }
        }
        if (check.LayoutValid && design.Island is not null && Pieces.IslandOverlapsCounter(design))
            check.IslandProblem = IslandProblems.Overlap;
        return check;
    }

    /// <summary>Checks one piece's edge list: known ids for its shape, no duplicates, valid condition and profile.</summary>
    private static void CheckEdges(DesignCheck check, string path, List<EdgeConfig> edges, string shape, bool shapeKnown, PricingConfig config)
    {
        if (edges.Count > MaxEdges)
        {
            check.Add(path, $"At most {MaxEdges} edges are allowed.");
            return;
        }
        HashSet<string>? knownEdgeIds = shapeKnown
            ? Geometry.GetEdgeDefinitions(shape).Select(d => d.Id).ToHashSet()
            : null;
        var seenEdges = new HashSet<string>();
        for (int i = 0; i < edges.Count; i++)
        {
            EdgeConfig? edge = edges[i];
            string key = $"{path}[{i}]";
            if (edge is null) { check.Add(key, "Edge is required."); continue; }
            if (knownEdgeIds is not null && !knownEdgeIds.Contains(edge.EdgeId ?? ""))
                check.Add($"{key}.edgeId", $"Edge \"{edge.EdgeId}\" does not exist on a {shape} layout.");
            else if (!seenEdges.Add(edge.EdgeId ?? ""))
                check.Add($"{key}.edgeId", $"Edge \"{edge.EdgeId}\" is listed more than once.");
            if (!EdgeConditions.All.Contains(edge.Condition))
                check.Add($"{key}.condition", $"Edge condition must be one of: {string.Join(", ", EdgeConditions.All)}.");
            if (!config.EdgeProfiles.Any(p => p.Id == edge.ProfileId))
                check.Add($"{key}.profileId", $"Unknown edge profile \"{edge.ProfileId}\".");
        }
    }

    /// <summary>
    /// Replaces explicit JSON nulls (a null list, a null entry, a null id) with empty values so the
    /// checks and the pricing engine never hit a NullReferenceException on malformed input.
    /// </summary>
    public static void Sanitize(QuoteDesign design)
    {
        design.Edges = (design.Edges ?? new List<EdgeConfig>()).Where(e => e is not null).ToList();
        design.Cutouts = (design.Cutouts ?? new List<Cutout>()).Where(c => c is not null).ToList();
        design.EnabledChargeIds = (design.EnabledChargeIds ?? new List<string>()).Where(id => id is not null).ToList();
        foreach (EdgeConfig edge in design.Edges)
        {
            edge.EdgeId ??= "";
            edge.Condition ??= "";
            edge.ProfileId ??= "";
        }
        foreach (Cutout cutout in design.Cutouts)
        {
            cutout.Id ??= "";
            cutout.TypeId ??= "";
        }
        if (design.Island is { } island)
        {
            island.Edges = (island.Edges ?? new List<EdgeConfig>()).Where(e => e is not null).ToList();
            foreach (EdgeConfig edge in island.Edges)
            {
                edge.EdgeId ??= "";
                edge.Condition ??= "";
                edge.ProfileId ??= "";
            }
        }
        design.Notes ??= "";
        design.MaterialId ??= "";
        design.Placement ??= "";
    }

    /// <summary>Validates catalog edits to the pricing configuration (rates, ids, references).</summary>
    public static DesignCheck CheckPricingConfig(PricingConfig config)
    {
        var check = new DesignCheck();
        config.EdgeProfiles ??= new List<EdgeProfile>();
        config.CutoutTypes ??= new List<CutoutType>();
        config.OptionalCharges ??= new List<OptionalCharge>();

        if (string.IsNullOrWhiteSpace(config.Label)) check.Add("label", "Label is required.");
        if (config.Currency != "USD") check.Add("currency", "Currency must be USD.");
        NonNegative(check, "wastePercent", config.WastePercent);
        if (double.IsFinite(config.WastePercent) && config.WastePercent > MaxWastePercent)
            check.Add("wastePercent", $"Waste percentage must be between 0 and {MaxWastePercent}%.");
        NonNegative(check, "fabricationRatePerSqFt", config.FabricationRatePerSqFt);
        NonNegative(check, "taxRatePercent", config.TaxRatePercent);

        if (config.EdgeProfiles.Count == 0) check.Add("edgeProfiles", "At least one edge profile is required.");
        var edgeIds = new HashSet<string>();
        for (int i = 0; i < config.EdgeProfiles.Count; i++)
        {
            EdgeProfile? p = config.EdgeProfiles[i];
            if (p is null) { check.Add($"edgeProfiles[{i}]", "Edge profile is required."); continue; }
            Identity(check, $"edgeProfiles[{i}]", p.Id, p.Name, edgeIds);
            NonNegative(check, $"edgeProfiles[{i}].ratePerLinearFoot", p.RatePerLinearFoot);
        }
        if (!config.EdgeProfiles.Any(p => p is not null && p.Id == config.DefaultEdgeProfileId))
            check.Add("defaultEdgeProfileId", "Default edge profile must be one of the edge profiles.");

        var cutoutIds = new HashSet<string>();
        string[] appearances = ["sink", "cooktop", "hole"];
        for (int i = 0; i < config.CutoutTypes.Count; i++)
        {
            CutoutType? t = config.CutoutTypes[i];
            if (t is null) { check.Add($"cutoutTypes[{i}]", "Cutout type is required."); continue; }
            Identity(check, $"cutoutTypes[{i}]", t.Id, t.Name, cutoutIds);
            NonNegative(check, $"cutoutTypes[{i}].ratePerUnit", t.RatePerUnit);
            if (!double.IsFinite(t.DefaultWidth) || t.DefaultWidth <= 0 || !double.IsFinite(t.DefaultDepth) || t.DefaultDepth <= 0)
                check.Add($"cutoutTypes[{i}].defaultSize", "Default width and depth must be greater than zero.");
            if (!appearances.Contains(t.Appearance))
                check.Add($"cutoutTypes[{i}].appearance", $"Appearance must be one of: {string.Join(", ", appearances)}.");
        }

        var chargeIds = new HashSet<string>();
        for (int i = 0; i < config.OptionalCharges.Count; i++)
        {
            OptionalCharge? c = config.OptionalCharges[i];
            if (c is null) { check.Add($"optionalCharges[{i}]", "Optional charge is required."); continue; }
            Identity(check, $"optionalCharges[{i}]", c.Id, c.Name, chargeIds);
            NonNegative(check, $"optionalCharges[{i}].rate", c.Rate);
            if (c.Basis != "flat" && c.Basis != "perSqFt")
                check.Add($"optionalCharges[{i}].basis", "Basis must be flat or perSqFt.");
        }
        return check;
    }

    private static void NonNegative(DesignCheck check, string field, double value)
    {
        if (!double.IsFinite(value) || value < 0) check.Add(field, "Must be a number that is zero or more.");
    }

    private static void Identity(DesignCheck check, string path, string? id, string? name, HashSet<string> seen)
    {
        if (string.IsNullOrWhiteSpace(id)) check.Add($"{path}.id", "Id is required.");
        else if (!seen.Add(id)) check.Add($"{path}.id", $"Id \"{id}\" is used more than once.");
        if (string.IsNullOrWhiteSpace(name)) check.Add($"{path}.name", "Name is required.");
    }
}
