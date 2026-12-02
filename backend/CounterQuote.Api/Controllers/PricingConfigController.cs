using CounterQuote.Api.Data;
using CounterQuote.Api.Domain;
using CounterQuote.Api.Models;
using Microsoft.AspNetCore.Mvc;

namespace CounterQuote.Api.Controllers;

/// <summary>
/// The active pricing configuration: rates, waste %, tax, edge profiles, cutout types and optional
/// charges. Updating it bumps `version`. Saved quotes keep the estimate they were priced with (and
/// the version that priced them) until they are saved or repriced again.
/// </summary>
[ApiController]
[Route("api/pricing-config")]
public class PricingConfigController(AppDbContext db) : ApiControllerBase
{
    [HttpGet]
    public async Task<PricingConfig> Get() => await db.LoadPricingConfigAsync();

    /// <summary>
    /// Replaces the configuration. The body must carry the `version` it was loaded at, so two people
    /// editing rates cannot silently overwrite each other (409 when stale). The id cannot change.
    /// </summary>
    [HttpPut]
    public async Task<ActionResult<PricingConfig>> Update(PricingConfig changes)
    {
        PricingConfigRecord record = await db.LoadPricingRecordAsync(track: true);

        DesignCheck check = DesignValidator.CheckPricingConfig(changes);
        if (!check.IsValid) return Invalid(check);
        if (!string.IsNullOrWhiteSpace(changes.Id) && changes.Id != record.Id)
            return Invalid("id", "The pricing configuration id cannot be changed.");
        if (changes.Version != record.Version)
            return ConflictProblem($"The pricing configuration is at version {record.Version} but the update was based on version {changes.Version}. Reload and try again.");

        Mapping.Apply(record, changes);
        record.Version += 1;
        record.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync();
        return Mapping.ToConfig(record);
    }
}
