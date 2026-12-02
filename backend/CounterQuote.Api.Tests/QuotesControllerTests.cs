using CounterQuote.Api.Controllers;
using CounterQuote.Api.Data;
using CounterQuote.Api.Domain;
using CounterQuote.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CounterQuote.Api.Tests;

public class QuotesControllerTests : DbTestBase
{
    // Each call uses its own context, like separate requests would.
    private async Task<ActionResult<Quote>> Create(QuoteWrite body)
    {
        using AppDbContext db = CreateDb();
        return await new QuotesController(db).Create(body);
    }

    private async Task<ActionResult<Quote>> Update(string id, QuoteWrite body)
    {
        using AppDbContext db = CreateDb();
        return await new QuotesController(db).Update(id, body);
    }

    private async Task<ActionResult<Quote>> Current(int jobId)
    {
        using AppDbContext db = CreateDb();
        return await new QuotesController(db).GetCurrentForJob(jobId);
    }

    // ----- creating and reading -----

    [Fact]
    public async Task Create_prices_the_design_on_the_server()
    {
        int jobId = AddJob();
        var result = await Create(Designs.Kitchen(jobId));

        Assert.Equal(201, ActionResults.Status(result));
        Quote quote = ActionResults.Value(result);
        Assert.Equal("quote_1", quote.Id);
        Assert.Equal(jobId, quote.JobId);
        Assert.Equal(17, quote.Estimate.AreaSqFt);
        Assert.Equal(2240.9, quote.Estimate.Subtotal);
        Assert.Equal(179.27, quote.Estimate.Tax);
        Assert.Equal(2420.17, quote.Estimate.Total);
        Assert.Empty(quote.Estimate.Issues);
        Assert.Equal("example-pricing", quote.Pricing.ConfigId);
        Assert.Equal(1, quote.Pricing.ConfigVersion);
        Assert.Equal(quote.CreatedAt, quote.UpdatedAt);
    }

    [Fact]
    public async Task A_saved_design_reads_back_unchanged()
    {
        int jobId = AddJob();
        QuoteWrite design = Designs.Kitchen(jobId);
        design.Layout = new Layout { Shape = Shapes.LShape, Width = 120, Depth = 96, RunDepth = 25.5, LegWidth = 25.5, Mirrored = true };
        design.Edges = Designs.DefaultEdges(Shapes.LShape, "bullnose");
        design.Placement = Placements.Island;
        design.WastePercentOverride = 12.5;
        design.MaterialId = "granite-black";
        design.Cutouts =
        [
            new Cutout { Id = "a", TypeId = "cooktop", X = 90, Y = 12, Width = 30, Depth = 21 },
            new Cutout { Id = "b", TypeId = "faucet-hole", X = 20, Y = 60, Width = 1.5, Depth = 1.5 },
        ];
        design.EnabledChargeIds = ["delivery"];
        design.Notes = "Customer wants the seam by the window.";
        await Create(design);

        Quote loaded = ActionResults.Value(await Current(jobId));
        Assert.Equal(Shapes.LShape, loaded.Layout.Shape);
        Assert.Equal(120, loaded.Layout.Width);
        Assert.Equal(25.5, loaded.Layout.LegWidth);
        Assert.True(loaded.Layout.Mirrored);
        Assert.Null(loaded.Layout.BackDepth);
        Assert.Equal(Placements.Island, loaded.Placement);
        Assert.Equal(12.5, loaded.WastePercentOverride);
        Assert.Equal("granite-black", loaded.MaterialId);
        Assert.Equal(design.Edges.Count, loaded.Edges.Count);
        Assert.All(loaded.Edges, e => Assert.Equal("bullnose", e.ProfileId));
        Assert.Equal(new[] { "a", "b" }, loaded.Cutouts.Select(c => c.Id));
        Assert.Equal(1.5, loaded.Cutouts[1].Width);
        Assert.Equal(new[] { "delivery" }, loaded.EnabledChargeIds);
        Assert.Equal("Customer wants the seam by the window.", loaded.Notes);
        Assert.Equal(12.5, loaded.Estimate.WastePercent);
    }

    [Fact]
    public async Task The_estimate_is_saved_with_the_quote_not_recalculated_on_read()
    {
        int jobId = AddJob();
        await Create(Designs.Kitchen(jobId));

        using (AppDbContext db = CreateDb())
        {
            QuoteRecord record = db.Quotes.Single();
            Assert.Equal(2420.17, record.Total);
            Assert.Equal(Shapes.Rectangle, record.Shape);
            Assert.Equal("quartz", record.MaterialId);
        }
        Assert.Equal(2420.17, ActionResults.Value(await Current(jobId)).Estimate.Total);
    }

    [Fact]
    public async Task The_current_quote_of_a_job_is_the_most_recently_updated_one()
    {
        int jobId = AddJob();
        await Create(Designs.Kitchen(jobId, "first"));
        await Create(Designs.Kitchen(jobId, "second"));
        await Update("first", Designs.Kitchen(jobId, "first"));

        Assert.Equal("first", ActionResults.Value(await Current(jobId)).Id);
        using AppDbContext db = CreateDb();
        var controller = new QuotesController(db);
        Assert.Equal(new[] { "first", "second" }, ActionResults.Value(await controller.GetForJob(jobId)).Select(q => q.Id));
        Assert.Equal(2, (await controller.GetAll()).Count);
        Assert.Empty(await controller.GetAll(jobId: jobId + 100));
    }

    [Fact]
    public async Task Missing_quotes_and_jobs_are_404()
    {
        int jobId = AddJob();
        using AppDbContext db = CreateDb();
        var controller = new QuotesController(db);
        Assert.Equal(404, ActionResults.Status(await controller.Get("nope")));
        Assert.Equal(404, ActionResults.Status(await controller.GetCurrentForJob(jobId)));
        Assert.Equal(404, ActionResults.Status(await controller.GetForJob(jobId + 100)));
        Assert.Equal(404, ActionResults.Status(await controller.Update("nope", Designs.Kitchen(jobId, "nope"))));
        Assert.Equal(404, ActionResults.Status(await controller.Delete("nope")));
        Assert.Equal(404, ActionResults.Status(await controller.Reprice("nope")));
    }

    [Fact]
    public async Task Create_without_an_id_generates_one()
    {
        int jobId = AddJob();
        QuoteWrite body = Designs.Kitchen(jobId, id: "");
        Quote quote = ActionResults.Value(await Create(body));
        Assert.StartsWith("quote_", quote.Id);
        Assert.True(quote.Id.Length > 6);
    }

    // ----- updating -----

    [Fact]
    public async Task Update_recalculates_and_keeps_the_creation_date()
    {
        int jobId = AddJob();
        Quote created = ActionResults.Value(await Create(Designs.Kitchen(jobId)));

        QuoteWrite changed = Designs.Kitchen(jobId);
        changed.Layout = Designs.Rectangle(120, 30);
        changed.MaterialId = "marble";
        changed.Cutouts = [];
        var result = await Update("quote_1", changed);

        Assert.Equal(200, ActionResults.Status(result));
        Quote updated = ActionResults.Value(result);
        Assert.Equal(25, updated.Estimate.AreaSqFt);
        Assert.NotEqual(created.Estimate.Total, updated.Estimate.Total);
        Assert.Equal(created.CreatedAt, updated.CreatedAt);
        Assert.True(updated.UpdatedAt >= created.UpdatedAt);

        using AppDbContext db = CreateDb();
        Assert.Equal(1, db.Quotes.Count());
    }

    [Fact]
    public async Task Posting_an_existing_id_again_replaces_the_quote_so_a_retried_save_cannot_get_stuck()
    {
        int jobId = AddJob();
        await Create(Designs.Kitchen(jobId));

        QuoteWrite retry = Designs.Kitchen(jobId);
        retry.Notes = "second attempt";
        var result = await Create(retry);

        Assert.Equal(200, ActionResults.Status(result));
        Assert.Equal("second attempt", ActionResults.Value(await Current(jobId)).Notes);
        using AppDbContext db = CreateDb();
        Assert.Equal(1, db.Quotes.Count());
    }

    [Fact]
    public async Task A_quote_id_cannot_be_taken_over_by_another_job()
    {
        int a = AddJob("A"), b = AddJob("B");
        await Create(Designs.Kitchen(a));
        Assert.Equal(409, ActionResults.Status(await Create(Designs.Kitchen(b))));
        Assert.Equal(400, ActionResults.Status(await Update("quote_1", Designs.Kitchen(b))));
        Assert.Equal(a, ActionResults.Value(await Current(a)).JobId);
    }

    [Fact]
    public async Task A_quote_needs_an_existing_job()
    {
        var result = await Create(Designs.Kitchen(jobId: 999));
        Assert.Equal(400, ActionResults.Status(result));
        Assert.Contains("jobId", ActionResults.Errors(result).Keys);
    }

    // ----- validation -----

    [Fact]
    public async Task An_out_of_range_layout_is_rejected_and_nothing_is_saved()
    {
        int jobId = AddJob();
        QuoteWrite design = Designs.Kitchen(jobId);
        design.Layout = Designs.Rectangle(width: 5, depth: 200);

        var result = await Create(design);

        Assert.Equal(400, ActionResults.Status(result));
        IDictionary<string, string[]> errors = ActionResults.Errors(result);
        Assert.Equal("Width must be at least 12 in.", Assert.Single(errors["layout.width"]));
        Assert.Equal("Depth can be at most 120 in.", Assert.Single(errors["layout.depth"]));
        using AppDbContext db = CreateDb();
        Assert.Empty(db.Quotes);
    }

    [Fact]
    public async Task A_layout_missing_its_dimensions_is_rejected()
    {
        int jobId = AddJob();
        QuoteWrite design = Designs.Kitchen(jobId);
        design.Layout = new Layout { Shape = Shapes.UShape, Width = 144 };
        var result = await Create(design);
        Assert.Equal(400, ActionResults.Status(result));
        Assert.Contains("layout.depth", ActionResults.Errors(result).Keys);

        design.Layout = new Layout { Shape = "hexagon" };
        Assert.Contains("layout.shape", ActionResults.Errors(await Create(design)).Keys);

        design.Layout = null!;
        Assert.Contains("layout", ActionResults.Errors(await Create(design)).Keys);
    }

    [Fact]
    public async Task Unknown_catalog_references_are_rejected()
    {
        int jobId = AddJob();
        QuoteWrite design = Designs.Kitchen(jobId);
        design.MaterialId = "unobtanium";
        design.Edges[1].ProfileId = "mystery";
        design.Cutouts[0].TypeId = "jacuzzi";
        design.EnabledChargeIds = ["installation", "free-money"];

        IDictionary<string, string[]> errors = ActionResults.Errors(await Create(design));

        Assert.Contains("materialId", errors.Keys);
        Assert.Contains("edges[1].profileId", errors.Keys);
        Assert.Contains("cutouts[0].typeId", errors.Keys);
        Assert.Contains("enabledChargeIds", errors.Keys);
    }

    [Fact]
    public async Task Edges_must_belong_to_the_shape_and_appear_once()
    {
        int jobId = AddJob();
        QuoteWrite design = Designs.Kitchen(jobId);
        design.Edges.Add(new EdgeConfig { EdgeId = "leg-end", Condition = "exposed", ProfileId = "eased" });
        design.Edges.Add(new EdgeConfig { EdgeId = "front", Condition = "sideways", ProfileId = "eased" });

        IDictionary<string, string[]> errors = ActionResults.Errors(await Create(design));

        Assert.Contains("edges[4].edgeId", errors.Keys);   // l-shape edge on a rectangle
        Assert.Contains("edges[5].edgeId", errors.Keys);   // duplicate
        Assert.Contains("edges[5].condition", errors.Keys);
    }

    [Fact]
    public async Task Cutout_shape_and_ids_are_checked()
    {
        int jobId = AddJob();
        QuoteWrite design = Designs.Kitchen(jobId);
        design.Cutouts.Add(new Cutout { Id = "s", TypeId = "cooktop", X = 10, Y = 10, Width = 30, Depth = 21 });
        design.Cutouts.Add(new Cutout { Id = "z", TypeId = "cooktop", X = 10, Y = 10, Width = 0, Depth = -2 });

        IDictionary<string, string[]> errors = ActionResults.Errors(await Create(design));

        Assert.Contains("cutouts[1].id", errors.Keys);
        Assert.Contains("cutouts[2].size", errors.Keys);
    }

    [Fact]
    public async Task Invalid_scalars_are_rejected()
    {
        int jobId = AddJob();
        QuoteWrite design = Designs.Kitchen(jobId);
        design.Placement = "floating";
        design.WastePercentOverride = -5;
        design.Notes = new string('x', DesignValidator.MaxNotesLength + 1);

        IDictionary<string, string[]> errors = ActionResults.Errors(await Create(design));

        Assert.Contains("placement", errors.Keys);
        Assert.Contains("wastePercentOverride", errors.Keys);
        Assert.Contains("notes", errors.Keys);
    }

    [Fact]
    public async Task Cutouts_placed_badly_are_warnings_so_they_do_not_block_saving_just_like_the_editor()
    {
        int jobId = AddJob();
        QuoteWrite design = Designs.Kitchen(jobId);
        design.Cutouts = [new Cutout { Id = "off", TypeId = "sink-dropin", X = 500, Y = 12, Width = 25, Depth = 22 }];

        Assert.Equal(201, ActionResults.Status(await Create(design)));

        using AppDbContext db = CreateDb();
        EstimateResult preview = ActionResults.Value(await new EstimatesController(db).Calculate(design));
        CutoutProblemItem problem = Assert.Single(preview.CutoutProblems);
        Assert.Equal(("off", CutoutProblems.Outside), (problem.Id, problem.Problem));
    }

    [Fact]
    public async Task Explicit_json_nulls_do_not_crash_the_server()
    {
        int jobId = AddJob();
        QuoteWrite design = Designs.Kitchen(jobId);
        design.Edges = null!;
        design.Cutouts = [null!, new Cutout { Id = "s", TypeId = null!, X = 48, Y = 12, Width = 30, Depth = 18 }];
        design.EnabledChargeIds = null!;
        design.Notes = null!;

        var result = await Create(design);

        Assert.Equal(400, ActionResults.Status(result));     // the null typeId is an unknown cutout type, not a 500
        Assert.Contains("cutouts[0].typeId", ActionResults.Errors(result).Keys);
    }

    [Fact]
    public async Task Omitted_edges_use_the_shape_defaults_and_save()
    {
        int jobId = AddJob();
        QuoteWrite design = Designs.Kitchen(jobId);
        design.Edges = [];
        Quote quote = ActionResults.Value(await Create(design));
        Assert.Equal(12.25, quote.Estimate.ExposedEdgeLinearFeet); // right + front + left, back is against the wall
    }

    // ----- deleting -----

    [Fact]
    public async Task Deleting_a_quote_removes_it()
    {
        int jobId = AddJob();
        await Create(Designs.Kitchen(jobId));
        using (AppDbContext db = CreateDb())
            Assert.Equal(204, ActionResults.Status(await new QuotesController(db).Delete("quote_1")));
        Assert.Equal(404, ActionResults.Status(await Current(jobId)));
    }

    [Fact]
    public async Task Deleting_a_job_deletes_its_quotes_and_leaves_other_jobs_alone()
    {
        int a = AddJob("A"), b = AddJob("B");
        await Create(Designs.Kitchen(a, "qa"));
        await Create(Designs.Kitchen(b, "qb"));

        using (AppDbContext db = CreateDb())
            Assert.Equal(204, ActionResults.Status(await new JobsController(db).Delete(a)));

        using AppDbContext check = CreateDb();
        Assert.Equal("qb", check.Quotes.Single().Id);
        Assert.Equal(404, ActionResults.Status(await new JobsController(check).Delete(a)));
    }

    // ----- repricing -----

    [Fact]
    public async Task Repricing_applies_the_current_rates_and_records_the_new_version()
    {
        int jobId = AddJob();
        await Create(Designs.Kitchen(jobId));

        PricingConfig config;
        using (AppDbContext db = CreateDb())
            config = await db.LoadPricingConfigAsync();
        config.TaxRatePercent = 10;
        config.FabricationRatePerSqFt = 30;
        using (AppDbContext db = CreateDb())
            Assert.Equal(200, ActionResults.Status(await new PricingConfigController(db).Update(config)));

        // Saving does not silently reprice other quotes...
        Quote untouched = ActionResults.Value(await Current(jobId));
        Assert.Equal(2420.17, untouched.Estimate.Total);
        Assert.Equal(1, untouched.Pricing.ConfigVersion);

        // ...repricing does.
        using AppDbContext reprice = CreateDb();
        Quote repriced = ActionResults.Value(await new QuotesController(reprice).Reprice("quote_1"));
        Assert.Equal(2, repriced.Pricing.ConfigVersion);
        Assert.Equal(10, repriced.Estimate.TaxRatePercent);
        Assert.Equal(2274.9, repriced.Estimate.Subtotal);   // fabrication 17 x 30 = 510 instead of 476
        Assert.Equal(2502.39, repriced.Estimate.Total);
    }
}
