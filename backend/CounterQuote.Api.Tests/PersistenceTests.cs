using CounterQuote.Api.Controllers;
using CounterQuote.Api.Data;
using CounterQuote.Api.Domain;
using CounterQuote.Api.Models;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace CounterQuote.Api.Tests;

/// <summary>Quotes and pricing must survive restarts, and the migrations must match the model.</summary>
public class PersistenceTests : IDisposable
{
    private readonly string _folder = Path.Combine(Path.GetTempPath(), "counterquote-tests-" + Guid.NewGuid().ToString("N"));

    public PersistenceTests() => Directory.CreateDirectory(_folder);

    public void Dispose()
    {
        SqliteConnection.ClearAllPools(); // release the file so it can be deleted on every OS
        try { Directory.Delete(_folder, recursive: true); } catch (IOException) { }
    }

    /// <summary>Opens the database file like a fresh process start: migrate, then seed.</summary>
    private AppDbContext Start(bool migrateToLatest = true)
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite($"Data Source={Path.Combine(_folder, "app.db")}").Options);
        if (migrateToLatest)
        {
            db.Database.Migrate();
            SeedData.EnsureSeeded(db);
        }
        return db;
    }

    [Fact]
    public async Task Quotes_and_pricing_changes_survive_a_restart()
    {
        int jobId;
        using (AppDbContext db = Start())
        {
            var job = new Job { CustomerName = "Rivera", Material = "Quartz", CreatedDate = DateTime.UtcNow };
            db.Jobs.Add(job);
            db.SaveChanges();
            jobId = job.Id;

            QuoteWrite design = Designs.Kitchen(jobId);
            design.Notes = "persist me";
            Assert.Equal(201, ActionResults.Status(await new QuotesController(db).Create(design)));

            PricingConfig config = await new PricingConfigController(db).Get();
            config.FabricationRatePerSqFt = 31;
            await new PricingConfigController(db).Update(config);
            await new MaterialsController(db).Create(new Material
            {
                Id = "custom", Name = "Custom", Type = "Quartz", ColorFamily = "blue", Pattern = "solid", Description = "", RatePerSqFt = 70, Swatch = "#112233",
            });
        }

        using (AppDbContext db = Start()) // "restart": new context, migrations and seeding run again
        {
            Quote quote = ActionResults.Value(await new QuotesController(db).GetCurrentForJob(jobId));
            Assert.Equal("persist me", quote.Notes);
            Assert.Equal(2420.17, quote.Estimate.Total);
            Assert.Equal(1, quote.Pricing.ConfigVersion);
            Assert.Equal(DateTimeKind.Utc, quote.CreatedAt.Kind);

            PricingConfig config = await new PricingConfigController(db).Get();
            Assert.Equal(2, config.Version);
            Assert.Equal(31, config.FabricationRatePerSqFt);

            // Seeding only fills empty tables: it must not undo edits or duplicate the catalog.
            List<Material> materials = await new MaterialsController(db).GetAll();
            Assert.Equal(14, materials.Count);
            Assert.Equal("custom", materials.Last().Id);
            Assert.Equal(1, db.PricingConfigs.Count());
        }
    }

    [Fact]
    public async Task Existing_databases_keep_their_jobs_when_the_new_migration_is_applied()
    {
        using (AppDbContext old = Start(migrateToLatest: false))
        {
            old.GetService<IMigrator>().Migrate("20261124232709_Initial");
            old.Database.ExecuteSqlRaw("INSERT INTO Jobs (CustomerName, Material, CreatedDate) VALUES ('Legacy', 'Granite', '2026-01-02 03:04:05')");
        }

        using AppDbContext upgraded = Start();
        Job job = Assert.Single(await new JobsController(upgraded).GetAll());
        Assert.Equal("Legacy", job.CustomerName);
        Assert.Equal(13, upgraded.Materials.Count());

        // The new tables are usable on the upgraded database.
        QuoteWrite design = Designs.Kitchen(job.Id);
        Assert.Equal(201, ActionResults.Status(await new QuotesController(upgraded).Create(design)));
    }

    [Fact]
    public void The_migrations_match_the_model()
    {
        using AppDbContext db = Start();
        // If this fails, the model changed without a migration (or the hand-maintained snapshot drifted):
        // run `dotnet ef migrations add <Name>` from backend/CounterQuote.Api.
        Assert.False(db.Database.HasPendingModelChanges());
    }

    [Fact]
    public void Foreign_keys_are_enforced()
    {
        using AppDbContext db = Start();
        db.Quotes.Add(new QuoteRecord { Id = "orphan", JobId = 12345, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow });
        Assert.Throws<DbUpdateException>(() => db.SaveChanges());
    }
}
