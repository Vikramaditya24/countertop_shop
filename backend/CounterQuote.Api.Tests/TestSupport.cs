using CounterQuote.Api.Data;
using CounterQuote.Api.Domain;
using CounterQuote.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace CounterQuote.Api.Tests;

/// <summary>An in-memory SQLite database with the real migrations applied and the catalog seeded.</summary>
public abstract class DbTestBase : IDisposable
{
    private readonly SqliteConnection _connection = new("Data Source=:memory:");

    protected DbTestBase()
    {
        _connection.Open();
        using (SqliteCommand pragma = _connection.CreateCommand())
        {
            // EF turns this on for connections it opens itself; be explicit for the shared test connection.
            pragma.CommandText = "PRAGMA foreign_keys = ON";
            pragma.ExecuteNonQuery();
        }
        using AppDbContext db = CreateDb();
        db.Database.Migrate();
        SeedData.EnsureSeeded(db);
    }

    public void Dispose() => _connection.Dispose();

    protected AppDbContext CreateDb() => new(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options);

    protected int AddJob(string name = "Rivera")
    {
        using AppDbContext db = CreateDb();
        var job = new Job { CustomerName = name, Material = "Quartz", CreatedDate = DateTime.UtcNow };
        db.Jobs.Add(job);
        db.SaveChanges();
        return job.Id;
    }
}

public static class ActionResults
{
    /// <summary>The value of a successful action result (200 or 201).</summary>
    public static T Value<T>(ActionResult<T> result) =>
        result.Value ?? (T)((ObjectResult)result.Result!).Value!;

    public static int Status<T>(ActionResult<T> result) =>
        result.Result is IStatusCodeActionResult s ? s.StatusCode ?? 200 : 200;

    public static int Status(IActionResult result) =>
        result is IStatusCodeActionResult s ? s.StatusCode ?? 200 : 200;

    /// <summary>The field -> messages dictionary of a 400 validation response.</summary>
    public static IDictionary<string, string[]> Errors<T>(ActionResult<T> result)
    {
        var details = Assert.IsType<ValidationProblemDetails>(((ObjectResult)result.Result!).Value);
        return details.Errors;
    }
}

public static class Designs
{
    public static Layout Rectangle(double width = 96, double depth = 25.5) =>
        new() { Shape = Shapes.Rectangle, Width = width, Depth = depth };

    public static List<EdgeConfig> DefaultEdges(string shape = Shapes.Rectangle, string profileId = "eased") =>
        Geometry.GetEdgeDefinitions(shape)
            .Select(d => new EdgeConfig { EdgeId = d.Id, Condition = d.WallByDefault ? EdgeConditions.Wall : EdgeConditions.Exposed, ProfileId = profileId })
            .ToList();

    /// <summary>The frontend's default kitchen: 96 x 25.5 in quartz with an undermount sink. Total is 2420.17 (see parity.json).</summary>
    public static QuoteWrite Kitchen(int jobId, string id = "quote_1") => new()
    {
        Id = id,
        JobId = jobId,
        Layout = Rectangle(),
        Placement = Placements.AgainstWalls,
        MaterialId = "quartz",
        Edges = DefaultEdges(),
        Cutouts = [new Cutout { Id = "s", TypeId = "sink-undermount", X = 48, Y = 12.75, Width = 30, Depth = 18 }],
        EnabledChargeIds = ["installation", "template"],
        Notes = "",
    };
}
