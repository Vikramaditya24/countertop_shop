using CounterQuote.Api.Controllers;
using CounterQuote.Api.Data;
using CounterQuote.Api.Domain;

namespace CounterQuote.Api.Tests;

public class EstimatesControllerTests : DbTestBase
{
    private async Task<EstimateResult> Calculate(QuoteDesign design)
    {
        using AppDbContext db = CreateDb();
        return ActionResults.Value(await new EstimatesController(db).Calculate(design));
    }

    [Fact]
    public async Task A_design_is_priced_without_being_saved()
    {
        EstimateResult result = await Calculate(Designs.Kitchen(1));

        Assert.Equal(2420.17, result.Estimate!.Total);
        Assert.Equal(("example-pricing", 1), (result.Pricing.ConfigId, result.Pricing.ConfigVersion));
        Assert.Empty(result.LayoutIssues);
        Assert.Empty(result.CutoutProblems);
        using AppDbContext db = CreateDb();
        Assert.Empty(db.Quotes);
    }

    [Fact]
    public async Task The_estimate_has_the_itemised_lines_the_frontend_shows()
    {
        EstimateResult result = await Calculate(Designs.Kitchen(1));
        Assert.Equal(
            new[] { "material", "waste", "fabrication", "edge:eased", "cutout:sink-undermount", "charge:installation", "charge:template" },
            result.Estimate!.Items.Select(i => i.Id));
        Assert.Equal(new[] { 986.0, 147.9, 476, 0, 175, 306, 150 }, result.Estimate.Items.Select(i => i.Amount));
        Assert.True(result.Estimate.Items.Single(i => i.Id == "edge:eased").Included);
        Assert.Equal(12.25, result.Estimate.ExposedEdgeLinearFeet);
    }

    [Fact]
    public async Task An_invalid_layout_is_reported_instead_of_priced()
    {
        QuoteWrite design = Designs.Kitchen(1);
        design.Layout = Designs.Rectangle(width: 3, depth: 25);
        EstimateResult result = await Calculate(design);
        Assert.Null(result.Estimate);
        Assert.Equal("Width must be at least 12 in.", Assert.Single(result.LayoutIssues).Message);
    }

    [Fact]
    public async Task Unknown_catalog_ids_are_estimate_issues_as_in_the_frontend_engine()
    {
        QuoteWrite design = Designs.Kitchen(1);
        design.MaterialId = "nope";
        EstimateResult result = await Calculate(design);
        Assert.Equal("Unknown material \"nope\". Material cost is not included.", Assert.Single(result.Estimate!.Issues));
        Assert.DoesNotContain(result.Estimate.Items, i => i.Category == "material");
    }

    [Fact]
    public async Task Waste_override_and_island_edges_are_priced()
    {
        QuoteWrite design = Designs.Kitchen(1);
        design.WastePercentOverride = 0;
        design.Placement = Placements.Island;
        foreach (EdgeConfig e in design.Edges) { e.Condition = EdgeConditions.Exposed; e.ProfileId = "bullnose"; }
        EstimateResult result = await Calculate(design);

        Assert.DoesNotContain(result.Estimate!.Items, i => i.Category == "waste");
        Assert.Equal(0, result.Estimate.WastePercent);
        Assert.Equal(20.25, result.Estimate.ExposedEdgeLinearFeet);               // (96 + 25.5) * 2 / 12
        Assert.Equal(283.5, result.Estimate.Items.Single(i => i.Id == "edge:bullnose").Amount); // 20.25 x 14
    }
}
