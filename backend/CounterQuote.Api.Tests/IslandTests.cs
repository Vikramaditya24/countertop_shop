using CounterQuote.Api.Controllers;
using CounterQuote.Api.Data;
using CounterQuote.Api.Domain;
using CounterQuote.Api.Models;
using Microsoft.AspNetCore.Mvc;

namespace CounterQuote.Api.Tests;

/// <summary>
/// The island is a second countertop piece next to the main counter. These rules tests need no
/// database: they run the validator and pricing engine on the seed catalog (which ParityTests proves
/// equals the frontend's catalog). Frontend/backend numeric agreement is covered by ParityTests.
/// </summary>
public class IslandRulesTests
{
    private static IslandPiece Island(double width = 60, double depth = 36, double x = 10, double y = 80) => new()
    {
        Layout = Designs.Rectangle(width, depth),
        X = x,
        Y = y,
        Edges = Geometry.GetEdgeDefinitions(Shapes.Rectangle)
            .Select(d => new EdgeConfig { EdgeId = d.Id, Condition = EdgeConditions.Exposed, ProfileId = "eased" })
            .ToList(),
    };

    private static QuoteWrite KitchenWithIsland(int jobId)
    {
        QuoteWrite design = Designs.Kitchen(jobId);
        design.Island = Island();
        return design;
    }

    private static (PricingConfig Config, List<Material> Materials) Catalog() =>
        (SeedData.DefaultPricingConfig(), SeedData.DefaultMaterials());

    // ----- validation (pure) -----

    [Fact]
    public void A_well_formed_island_is_valid_and_has_no_problems()
    {
        var (config, materials) = Catalog();
        DesignCheck check = DesignValidator.Check(KitchenWithIsland(1), config, materials);
        Assert.True(check.IsValid);
        Assert.True(check.LayoutValid);
        Assert.Null(check.IslandProblem);
    }

    [Fact]
    public void The_island_must_be_a_valid_rectangle()
    {
        var (config, materials) = Catalog();

        QuoteWrite tooSmall = KitchenWithIsland(1);
        tooSmall.Island!.Layout = Designs.Rectangle(5, 36);
        DesignCheck check = DesignValidator.Check(tooSmall, config, materials);
        Assert.Contains("island.layout.width", check.Errors.Keys);
        Assert.False(check.LayoutValid);

        QuoteWrite notRectangle = KitchenWithIsland(1);
        notRectangle.Island!.Layout = new Layout { Shape = Shapes.LShape, Width = 120, Depth = 96, RunDepth = 25.5, LegWidth = 25.5, Mirrored = false };
        Assert.Contains("island.layout.shape", DesignValidator.Check(notRectangle, config, materials).Errors.Keys);
    }

    [Fact]
    public void The_island_position_and_edges_are_checked()
    {
        var (config, materials) = Catalog();

        QuoteWrite behindWall = KitchenWithIsland(1);
        behindWall.Island!.Y = -10;
        Assert.Contains("island.position", DesignValidator.Check(behindWall, config, materials).Errors.Keys);

        QuoteWrite farAway = KitchenWithIsland(1);
        farAway.Island!.X = 5000;
        Assert.Contains("island.position", DesignValidator.Check(farAway, config, materials).Errors.Keys);

        QuoteWrite badEdges = KitchenWithIsland(1);
        badEdges.Island!.Edges.Add(new EdgeConfig { EdgeId = "leg-end", Condition = EdgeConditions.Exposed, ProfileId = "eased" }); // not a rectangle edge
        badEdges.Island.Edges[0].ProfileId = "mystery";
        DesignCheck check = DesignValidator.Check(badEdges, config, materials);
        Assert.Contains("island.edges[4].edgeId", check.Errors.Keys);
        Assert.Contains("island.edges[0].profileId", check.Errors.Keys);
    }

    [Fact]
    public void An_island_that_covers_the_counter_is_a_warning_not_an_error()
    {
        var (config, materials) = Catalog();
        QuoteWrite design = KitchenWithIsland(1);
        design.Island!.X = 20;
        design.Island.Y = 10; // on top of the 96 x 25.5 counter
        DesignCheck check = DesignValidator.Check(design, config, materials);
        Assert.True(check.IsValid); // the editor still saves it, so the backend does too
        Assert.Equal(IslandProblems.Overlap, check.IslandProblem);
    }

    [Fact]
    public void Cutouts_are_checked_on_the_piece_they_sit_on()
    {
        var (config, materials) = Catalog();
        QuoteWrite design = KitchenWithIsland(1);
        // (30, 18) is fine on the 60 x 36 island but would be outside the 25.5 in deep counter.
        design.Cutouts = [new Cutout { Id = "a", Piece = PieceIds.Island, TypeId = "cooktop", X = 30, Y = 18, Width = 30, Depth = 21 }];
        Assert.Empty(DesignValidator.Check(design, config, materials).CutoutProblems);

        design.Cutouts[0].Piece = null; // now it is on the counter
        Assert.Contains(DesignValidator.Check(design, config, materials).CutoutProblems, p => p.Id == "a" && p.Problem == CutoutProblems.Outside);
    }

    [Fact]
    public void A_cutout_cannot_be_on_an_island_that_does_not_exist_or_on_an_unknown_piece()
    {
        var (config, materials) = Catalog();
        QuoteWrite noIsland = Designs.Kitchen(1);
        noIsland.Cutouts = [new Cutout { Id = "a", Piece = PieceIds.Island, TypeId = "cooktop", X = 30, Y = 18, Width = 30, Depth = 21 }];
        Assert.Contains("cutouts[0].piece", DesignValidator.Check(noIsland, config, materials).Errors.Keys);

        QuoteWrite unknown = KitchenWithIsland(1);
        unknown.Cutouts = [new Cutout { Id = "a", Piece = "balcony", TypeId = "cooktop", X = 30, Y = 18, Width = 30, Depth = 21 }];
        Assert.Contains("cutouts[0].piece", DesignValidator.Check(unknown, config, materials).Errors.Keys);
    }

    [Fact]
    public void Explicit_json_nulls_in_the_island_do_not_crash_validation()
    {
        var (config, materials) = Catalog();
        QuoteWrite design = KitchenWithIsland(1);
        design.Island!.Edges = null!;
        DesignCheck check = DesignValidator.Check(design, config, materials);
        Assert.True(check.IsValid);
    }

    // ----- pricing -----

    [Fact]
    public void The_island_adds_area_edges_and_cutouts_to_the_estimate()
    {
        var (config, materials) = Catalog();
        QuoteWrite withoutIsland = Designs.Kitchen(1);
        QuoteWrite withIsland = KitchenWithIsland(1);
        withIsland.Cutouts.Add(new Cutout { Id = "c", Piece = PieceIds.Island, TypeId = "cooktop", X = 30, Y = 18, Width = 30, Depth = 21 });

        Estimate before = PricingEngine.Calculate(withoutIsland, config, materials);
        Estimate after = PricingEngine.Calculate(withIsland, config, materials);

        Assert.Equal(2, after.Pieces.Count);
        Assert.Equal(15, after.Pieces[1].AreaSqFt); // 60 x 36 in
        Assert.Equal(before.AreaSqFt + 15, after.AreaSqFt);
        Assert.Equal(before.ExposedEdgeLinearFeet + 16, after.ExposedEdgeLinearFeet); // all four island edges are finished
        Assert.Contains(after.Items, i => i.Id == "cutout:cooktop" && i.Quantity == 1);
        Assert.True(after.Total > before.Total);
        Assert.Single(before.Pieces);
    }

}

/// <summary>Saving, reading back and the estimates endpoint, against a real (SQLite) database with the migrations applied.</summary>
public class IslandSavingTests : DbTestBase
{
    private static QuoteWrite KitchenWithIsland(int jobId)
    {
        QuoteWrite design = Designs.Kitchen(jobId);
        design.Island = new IslandPiece
        {
            Layout = Designs.Rectangle(60, 36),
            X = 10,
            Y = 80,
            Edges = Geometry.GetEdgeDefinitions(Shapes.Rectangle)
                .Select(d => new EdgeConfig { EdgeId = d.Id, Condition = EdgeConditions.Exposed, ProfileId = "eased" })
                .ToList(),
        };
        return design;
    }

    [Fact]
    public async Task The_estimates_endpoint_prices_the_island_and_flags_an_overlap()
    {
        using AppDbContext db = CreateDb();
        QuoteWrite design = KitchenWithIsland(1);
        var clear = ActionResults.Value(await new EstimatesController(db).Calculate(design));
        Assert.Equal(2, clear.Estimate!.Pieces.Count);
        Assert.Null(clear.IslandProblem);

        design.Island!.X = 20;
        design.Island.Y = 10;
        var overlapping = ActionResults.Value(await new EstimatesController(db).Calculate(design));
        Assert.Equal(IslandProblems.Overlap, overlapping.IslandProblem);
        Assert.NotNull(overlapping.Estimate); // still priced, like cutout problems
    }

    // ----- saving -----

    [Fact]
    public async Task An_island_and_its_cutouts_are_saved_priced_and_read_back()
    {
        int jobId = AddJob();
        QuoteWrite design = KitchenWithIsland(jobId);
        design.Island!.Edges[2].ProfileId = "ogee"; // front
        design.Cutouts.Add(new Cutout { Id = "c", Piece = PieceIds.Island, TypeId = "cooktop", X = 30, Y = 18, Width = 30, Depth = 21 });

        using (AppDbContext db = CreateDb())
        {
            var created = await new QuotesController(db).Create(design);
            Assert.Equal(201, ActionResults.Status(created));
            Assert.Equal(2, ActionResults.Value(created).Estimate.Pieces.Count);
        }

        using AppDbContext read = CreateDb();
        Quote loaded = ActionResults.Value(await new QuotesController(read).GetCurrentForJob(jobId));
        Assert.NotNull(loaded.Island);
        Assert.Equal(60, loaded.Island!.Layout.Width);
        Assert.Equal(36, loaded.Island.Layout.Depth);
        Assert.Equal(10, loaded.Island.X);
        Assert.Equal(80, loaded.Island.Y);
        Assert.Equal("ogee", loaded.Island.Edges.Single(e => e.EdgeId == "front").ProfileId);
        Assert.Equal(PieceIds.Island, loaded.Cutouts.Single(c => c.Id == "c").Piece);
        Assert.Equal(2, loaded.Estimate.Pieces.Count);
        Assert.Contains(loaded.Estimate.Items, i => i.Id == "edge:ogee");
    }

    [Fact]
    public async Task Removing_the_island_on_update_clears_it()
    {
        int jobId = AddJob();
        using (AppDbContext db = CreateDb())
            await new QuotesController(db).Create(KitchenWithIsland(jobId));

        QuoteWrite withoutIsland = Designs.Kitchen(jobId);
        using (AppDbContext db = CreateDb())
            Assert.Equal(200, ActionResults.Status(await new QuotesController(db).Update("quote_1", withoutIsland)));

        using AppDbContext read = CreateDb();
        Quote loaded = ActionResults.Value(await new QuotesController(read).GetCurrentForJob(jobId));
        Assert.Null(loaded.Island);
        Assert.Single(loaded.Estimate.Pieces);
        Assert.Equal(2420.17, loaded.Estimate.Total); // the island-free default kitchen again
    }

    [Fact]
    public async Task An_invalid_island_is_rejected_and_nothing_is_saved()
    {
        int jobId = AddJob();
        QuoteWrite design = KitchenWithIsland(jobId);
        design.Island!.Layout = Designs.Rectangle(5, 36);

        using (AppDbContext db = CreateDb())
        {
            var result = await new QuotesController(db).Create(design);
            Assert.Equal(400, ActionResults.Status(result));
            Assert.Contains("island.layout.width", ActionResults.Errors(result).Keys);
        }
        using AppDbContext read = CreateDb();
        Assert.Equal(404, ActionResults.Status(await new QuotesController(read).GetCurrentForJob(jobId)));
    }
}
