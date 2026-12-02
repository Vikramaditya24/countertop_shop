using System.Text.Json.Serialization;
using CounterQuote.Api.Data;
using CounterQuote.Api.Models;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

string dataFolder = Path.GetFullPath(builder.Configuration["DataFolder"] ?? "data", builder.Environment.ContentRootPath);
Directory.CreateDirectory(dataFolder);
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlite($"Data Source={Path.Combine(dataFolder, "app.db")}"));

builder.Services
    .AddControllers(options =>
    {
        // Designs legitimately contain empty strings (e.g. blank notes). Required-ness is checked
        // explicitly by DesignValidator instead of by implicit non-nullable annotations.
        options.SuppressImplicitRequiredAttributeForNonNullableReferenceTypes = true;
    })
    .AddJsonOptions(options =>
    {
        // Omit nulls so optional fields (wastePercentOverride, imageUrl, ...) are absent, like the TypeScript types.
        options.JsonSerializerOptions.DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull;
    });
builder.Services.AddProblemDetails();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    db.Database.Migrate();
    SeedData.EnsureSeeded(db);

    if (!db.Jobs.Any())
    {
        db.Jobs.AddRange(
            new Job { CustomerName = "Sample: Kitchen", Material = "Granite", CreatedDate = DateTime.UtcNow },
            new Job { CustomerName = "Sample: Bathroom", Material = "Quartz", CreatedDate = DateTime.UtcNow });
        db.SaveChanges();
    }
}

// Unhandled exceptions become a JSON problem response instead of an HTML error page.
app.UseExceptionHandler();
app.UseSwagger();
app.UseSwaggerUI();
app.MapControllers();
app.Run();
