using CounterQuote.Api.Controllers;
using CounterQuote.Api.Data;
using CounterQuote.Api.Domain;
using CounterQuote.Api.Models;
using Microsoft.AspNetCore.Mvc;

namespace CounterQuote.Api.Tests;

public class CatalogControllerTests : DbTestBase
{
    private static Material NewMaterial(string id = "quartz-ivory") => new()
    {
        Id = id, Name = "Quartz Ivory", Type = "Quartz", ColorFamily = "white", Pattern = "speckled",
        Description = "Engineered, ivory", RatePerSqFt = 60, Swatch = "#F2EBDD",
    };

    // ----- materials -----

    [Fact]
    public async Task The_seeded_catalog_is_served_in_the_frontends_order()
    {
        using AppDbContext db = CreateDb();
        List<Material> materials = await new MaterialsController(db).GetAll();
        Assert.Equal(13, materials.Count);
        Assert.Equal(new[] { "quartz", "granite", "marble", "quartzite", "porcelain" }, materials.Take(5).Select(m => m.Id));
        Assert.Equal(58, materials[0].RatePerSqFt);
    }

    [Fact]
    public async Task A_material_can_be_created_updated_and_read_back()
    {
        using (AppDbContext db = CreateDb())
        {
            var created = await new MaterialsController(db).Create(NewMaterial());
            Assert.Equal(201, ActionResults.Status(created));
        }
        using (AppDbContext db = CreateDb())
        {
            Material changed = NewMaterial();
            changed.RatePerSqFt = 66.5;
            changed.ImageUrl = "https://example.com/slab.jpg";
            Assert.Equal(66.5, ActionResults.Value(await new MaterialsController(db).Update("quartz-ivory", changed)).RatePerSqFt);
        }
        using (AppDbContext db = CreateDb())
        {
            var controller = new MaterialsController(db);
            Material loaded = ActionResults.Value(await controller.Get("quartz-ivory"));
            Assert.Equal(66.5, loaded.RatePerSqFt);
            Assert.Equal("https://example.com/slab.jpg", loaded.ImageUrl);
            Assert.Equal("quartz-ivory", (await controller.GetAll()).Last().Id); // new materials go to the end
        }
    }

    [Fact]
    public async Task Material_input_is_validated()
    {
        using AppDbContext db = CreateDb();
        var controller = new MaterialsController(db);

        Assert.Equal(409, ActionResults.Status(await controller.Create(NewMaterial("quartz"))));

        Material bad = NewMaterial("Bad Id!");
        bad.Name = " ";
        bad.RatePerSqFt = -1;
        bad.ColorFamily = "purple";
        bad.Pattern = "plaid";
        bad.Swatch = "red";
        var result = await controller.Create(bad);
        Assert.Equal(400, ActionResults.Status(result));
        Assert.True(ActionResults.Errors(result).Keys.OrderBy(k => k).SequenceEqual(new[] { "colorFamily", "id", "name", "pattern", "ratePerSqFt", "swatch" }));

        Assert.Equal(404, ActionResults.Status(await controller.Update("missing", NewMaterial("missing"))));
        Assert.Equal(400, ActionResults.Status(await controller.Update("quartz", NewMaterial("granite"))));
    }

    [Fact]
    public async Task A_material_used_by_a_quote_cannot_be_deleted_but_an_unused_one_can()
    {
        int jobId = AddJob();
        using (AppDbContext db = CreateDb())
            await new QuotesController(db).Create(Designs.Kitchen(jobId)); // uses "quartz"

        using AppDbContext check = CreateDb();
        var controller = new MaterialsController(check);
        Assert.Equal(409, ActionResults.Status(await controller.Delete("quartz")));
        Assert.Equal(204, ActionResults.Status(await controller.Delete("marble")));
        Assert.Equal(404, ActionResults.Status(await controller.Delete("marble")));
        Assert.Equal(12, (await controller.GetAll()).Count);
    }

    [Fact]
    public async Task A_new_material_can_be_quoted()
    {
        int jobId = AddJob();
        using (AppDbContext db = CreateDb())
            await new MaterialsController(db).Create(NewMaterial());

        QuoteWrite design = Designs.Kitchen(jobId);
        design.MaterialId = "quartz-ivory";
        using AppDbContext quoteDb = CreateDb();
        Quote quote = ActionResults.Value(await new QuotesController(quoteDb).Create(design));
        Assert.Equal(60, quote.Estimate.Items.First(i => i.Category == "material").Rate);
    }

    // ----- pricing configuration -----

    [Fact]
    public async Task The_seeded_pricing_config_is_served()
    {
        using AppDbContext db = CreateDb();
        PricingConfig config = await new PricingConfigController(db).Get();
        Assert.Equal("example-pricing", config.Id);
        Assert.Equal(1, config.Version);
        Assert.Equal(15, config.WastePercent);
        Assert.Equal(new[] { "eased", "bullnose", "bevel", "ogee" }, config.EdgeProfiles.Select(p => p.Id));
        Assert.Equal(3, config.OptionalCharges.Count);
    }

    [Fact]
    public async Task Updating_the_pricing_config_persists_everything_and_bumps_the_version()
    {
        PricingConfig config;
        using (AppDbContext db = CreateDb()) config = await new PricingConfigController(db).Get();
        config.WastePercent = 20;
        config.TaxRatePercent = 7.25;
        config.EdgeProfiles.Add(new EdgeProfile { Id = "dupont", Name = "Dupont", Description = "Rounded", RatePerLinearFoot = 18 });
        config.CutoutTypes.Single(t => t.Id == "cooktop").RatePerUnit = 140;
        config.OptionalCharges.RemoveAll(c => c.Id == "delivery");
        config.OptionalCharges.Add(new OptionalCharge { Id = "sealing", Name = "Sealing", Description = "", Basis = "perSqFt", Rate = 3, DefaultEnabled = false });

        using (AppDbContext db = CreateDb())
        {
            PricingConfig saved = ActionResults.Value(await new PricingConfigController(db).Update(config));
            Assert.Equal(2, saved.Version);
        }

        using AppDbContext readDb = CreateDb();
        PricingConfig loaded = await new PricingConfigController(readDb).Get();
        Assert.Equal(2, loaded.Version);
        Assert.Equal(20, loaded.WastePercent);
        Assert.Equal(7.25, loaded.TaxRatePercent);
        Assert.Contains(loaded.EdgeProfiles, p => p.Id == "dupont" && p.RatePerLinearFoot == 18);
        Assert.Equal(140, loaded.CutoutTypes.Single(t => t.Id == "cooktop").RatePerUnit);
        Assert.DoesNotContain(loaded.OptionalCharges, c => c.Id == "delivery");
        Assert.Contains(loaded.OptionalCharges, c => c.Id == "sealing" && c.Basis == "perSqFt");
    }

    [Fact]
    public async Task An_update_based_on_a_stale_version_is_rejected()
    {
        PricingConfig config;
        using (AppDbContext db = CreateDb()) config = await new PricingConfigController(db).Get();

        using (AppDbContext db = CreateDb())
            Assert.Equal(200, ActionResults.Status(await new PricingConfigController(db).Update(config)));

        config.WastePercent = 99; // still version 1 but the server is at 2
        using AppDbContext stale = CreateDb();
        Assert.Equal(409, ActionResults.Status(await new PricingConfigController(stale).Update(config)));
        using AppDbContext after = CreateDb();
        Assert.Equal(15, (await new PricingConfigController(after).Get()).WastePercent);
    }

    [Fact]
    public async Task Invalid_pricing_config_is_rejected()
    {
        PricingConfig config;
        using (AppDbContext db = CreateDb()) config = await new PricingConfigController(db).Get();
        config.WastePercent = -1;
        config.TaxRatePercent = double.NaN;
        config.DefaultEdgeProfileId = "nope";
        config.EdgeProfiles.Add(new EdgeProfile { Id = "eased", Name = "Dup", RatePerLinearFoot = 1 });
        config.CutoutTypes[0].DefaultWidth = 0;
        config.OptionalCharges[0].Basis = "monthly";

        using AppDbContext db2 = CreateDb();
        var result = await new PricingConfigController(db2).Update(config);

        Assert.Equal(400, ActionResults.Status(result));
        IDictionary<string, string[]> errors = ActionResults.Errors(result);
        Assert.Contains("wastePercent", errors.Keys);
        Assert.Contains("taxRatePercent", errors.Keys);
        Assert.Contains("defaultEdgeProfileId", errors.Keys);
        Assert.Contains("edgeProfiles[4].id", errors.Keys);
        Assert.Contains("cutoutTypes[0].defaultSize", errors.Keys);
        Assert.Contains("optionalCharges[0].basis", errors.Keys);
        using AppDbContext after = CreateDb();
        Assert.Equal(1, (await new PricingConfigController(after).Get()).Version);
    }

    [Fact]
    public async Task The_pricing_config_id_cannot_change()
    {
        PricingConfig config;
        using (AppDbContext db = CreateDb()) config = await new PricingConfigController(db).Get();
        config.Id = "another";
        using AppDbContext db2 = CreateDb();
        Assert.Equal(400, ActionResults.Status(await new PricingConfigController(db2).Update(config)));
    }
}
