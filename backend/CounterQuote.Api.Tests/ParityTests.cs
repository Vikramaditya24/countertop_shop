using System.Text.Json;
using CounterQuote.Api.Data;
using CounterQuote.Api.Domain;
using CounterQuote.Api.Models;
using Xunit.Sdk;

namespace CounterQuote.Api.Tests;

/// <summary>
/// The backend must give exactly the numbers the frontend gives. parity.json holds reference
/// outputs produced by the frontend's own pricing and geometry code (regenerate with
/// Parity/generate.ts when the frontend rules or example catalog change); these tests run the
/// C# ports on the same inputs and require identical results.
/// </summary>
public class ParityTests
{
    private static readonly ParityFile Parity = Load();

    private static ParityFile Load()
    {
        string path = Path.Combine(AppContext.BaseDirectory, "Parity", "parity.json");
        return JsonSerializer.Deserialize<ParityFile>(File.ReadAllText(path), StoredJson.Options)
            ?? throw new InvalidOperationException("parity.json is empty.");
    }

    private static string Json<T>(T value) => StoredJson.Write(value);

    private static void Same(string name, object expected, object actual)
    {
        try { Assert.Equal(Json(expected), Json(actual)); }
        catch (XunitException ex) { throw new XunitException($"Parity case \"{name}\" differs:{Environment.NewLine}{ex.Message}"); }
    }

    [Fact]
    public void The_fixture_covers_what_it_claims_to()
    {
        Assert.True(Parity.EstimateCases.Count >= 100);
        Assert.NotEmpty(Parity.LayoutValidation);
        Assert.NotEmpty(Parity.CutoutCases);
        Assert.Contains(Parity.EstimateCases, c => c.Estimate.Issues.Count > 0);
        Assert.Contains(Parity.CutoutCases.SelectMany(c => c.Problems), p => p.Problem == CutoutProblems.Outside);
        Assert.Contains(Parity.CutoutCases.SelectMany(c => c.Problems), p => p.Problem == CutoutProblems.Overlap);
        // Islands: priced with edges omitted, cutouts on both pieces, and overlap/clear geometry both ways.
        Assert.Contains(Parity.EstimateCases, c => c.Design.Island is { Edges.Count: 0 });
        Assert.Contains(Parity.EstimateCases, c => c.Design.Island is not null && c.Design.Cutouts.Any(k => k.Piece == PieceIds.Island));
        Assert.Contains(Parity.EstimateCases, c => c.Estimate.Pieces.Count == 2);
        Assert.Contains(Parity.IslandCases, c => c.Overlap);
        Assert.Contains(Parity.IslandCases, c => !c.Overlap);
    }

    [Fact]
    public void Estimates_match_the_frontend_exactly()
    {
        foreach (EstimateCase c in Parity.EstimateCases)
        {
            Estimate actual = PricingEngine.Calculate(c.Design, Parity.Config, Parity.Materials);
            Same(c.Name, c.Estimate, actual);
        }
    }

    [Fact]
    public void Layout_validation_matches_the_frontend()
    {
        for (int i = 0; i < Parity.LayoutValidation.Count; i++)
        {
            LayoutCase c = Parity.LayoutValidation[i];
            Same($"layout {i} ({c.Layout.Shape})", c.Issues, GeometryValidation.ValidateLayout(c.Layout));
        }
    }

    [Fact]
    public void Cutout_problems_match_the_frontend()
    {
        for (int set = 0; set < Parity.CutoutCases.Count; set++)
        {
            CutoutCase c = Parity.CutoutCases[set];
            foreach (CutoutProblemCase expected in c.Problems)
            {
                Cutout cutout = c.Cutouts.Single(k => k.Id == expected.Id);
                string? actual = GeometryValidation.GetCutoutProblem(cutout, c.Layout, c.Cutouts);
                Assert.True(expected.Problem == actual, $"Layout set {set}, cutout {expected.Id}: frontend says {expected.Problem ?? "ok"}, backend says {actual ?? "ok"}.");
            }
        }
    }

    [Fact]
    public void Island_overlap_and_clearance_match_the_frontend()
    {
        for (int i = 0; i < Parity.IslandCases.Count; i++)
        {
            IslandCase c = Parity.IslandCases[i];
            var design = new QuoteDesign { Layout = c.Layout, Island = c.Island };
            Assert.True(c.Overlap == Pieces.IslandOverlapsCounter(design),
                $"Island case {i} ({c.Layout.Shape}): frontend overlap={c.Overlap}, backend says {!c.Overlap}.");
            double actual = Pieces.IslandClearance(design)!.Value;
            Assert.True(Math.Abs(c.Clearance - actual) < 1e-9,
                $"Island case {i} ({c.Layout.Shape}): frontend clearance {c.Clearance}, backend {actual}.");
        }
    }

    [Fact]
    public void Seed_data_is_the_frontend_example_catalog()
    {
        Same("materials", Parity.Materials, SeedData.DefaultMaterials());
        Same("pricing config", Parity.Config, SeedData.DefaultPricingConfig());
    }

    private class ParityFile
    {
        public List<Material> Materials { get; set; } = [];
        public PricingConfig Config { get; set; } = new();
        public List<EstimateCase> EstimateCases { get; set; } = [];
        public List<LayoutCase> LayoutValidation { get; set; } = [];
        public List<CutoutCase> CutoutCases { get; set; } = [];
        public List<IslandCase> IslandCases { get; set; } = [];
    }

    private class IslandCase
    {
        public Layout Layout { get; set; } = new();
        public IslandPiece Island { get; set; } = new();
        public bool Overlap { get; set; }
        public double Clearance { get; set; }
    }

    private class EstimateCase
    {
        public string Name { get; set; } = "";
        public QuoteDesign Design { get; set; } = new();
        public Estimate Estimate { get; set; } = new();
    }

    private class LayoutCase
    {
        public Layout Layout { get; set; } = new();
        public List<LayoutIssue> Issues { get; set; } = [];
    }

    private class CutoutCase
    {
        public Layout Layout { get; set; } = new();
        public List<Cutout> Cutouts { get; set; } = [];
        public List<CutoutProblemCase> Problems { get; set; } = [];
    }

    private class CutoutProblemCase
    {
        public string Id { get; set; } = "";
        public string? Problem { get; set; }
    }
}
