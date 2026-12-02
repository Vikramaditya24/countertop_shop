using CounterQuote.Api.Domain;
using CounterQuote.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace CounterQuote.Api.Data;

/// <summary>Reads the catalog (materials and the active pricing configuration) in the shapes the pricing engine uses.</summary>
public static class CatalogQueries
{
    public static Task<List<Material>> LoadMaterialsAsync(this AppDbContext db, CancellationToken ct = default) =>
        db.Materials.AsNoTracking().OrderBy(m => m.SortOrder).ThenBy(m => m.Id).ToListAsync(ct);

    public static async Task<PricingConfigRecord> LoadPricingRecordAsync(this AppDbContext db, bool track = false, CancellationToken ct = default)
    {
        IQueryable<PricingConfigRecord> query = track ? db.PricingConfigs : db.PricingConfigs.AsNoTracking();
        return await query.OrderBy(c => c.Id).FirstOrDefaultAsync(ct)
            ?? throw new InvalidOperationException("No pricing configuration exists. The database has not been seeded.");
    }

    public static async Task<PricingConfig> LoadPricingConfigAsync(this AppDbContext db, CancellationToken ct = default) =>
        Mapping.ToConfig(await db.LoadPricingRecordAsync(false, ct));
}
