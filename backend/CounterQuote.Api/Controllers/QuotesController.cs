using CounterQuote.Api.Data;
using CounterQuote.Api.Domain;
using CounterQuote.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CounterQuote.Api.Controllers;

/// <summary>
/// Quotes: the design a salesperson draws, the catalog version that priced it and the resulting
/// estimate. The server is authoritative: every save validates the design and recalculates the
/// estimate with the current catalog (the client's estimate, dates and pricing fields are ignored).
/// </summary>
[ApiController]
public class QuotesController(AppDbContext db) : ApiControllerBase
{
    private const int MaxIdLength = 100;

    // ----- reading -----

    /// <summary>All quotes, most recently updated first. Optionally only one job's.</summary>
    [HttpGet("api/quotes")]
    public async Task<List<Quote>> GetAll([FromQuery] int? jobId = null)
    {
        IQueryable<QuoteRecord> query = db.Quotes.AsNoTracking();
        if (jobId is int id) query = query.Where(q => q.JobId == id);
        List<QuoteRecord> records = await query.OrderByDescending(q => q.UpdatedAt).ThenBy(q => q.Id).ToListAsync();
        return records.Select(Mapping.ToQuote).ToList();
    }

    [HttpGet("api/quotes/{id}")]
    public async Task<ActionResult<Quote>> Get(string id)
    {
        QuoteRecord? record = await db.Quotes.AsNoTracking().FirstOrDefaultAsync(q => q.Id == id);
        return record is null ? NotFound() : Mapping.ToQuote(record);
    }

    /// <summary>All quotes of a job (404 if the job does not exist), most recently updated first.</summary>
    [HttpGet("api/jobs/{jobId:int}/quotes")]
    public async Task<ActionResult<List<Quote>>> GetForJob(int jobId)
    {
        if (!await db.Jobs.AnyAsync(j => j.Id == jobId)) return NotFound();
        return await GetAll(jobId);
    }

    /// <summary>The job's current quote (its most recently updated one), or 404 when it has none yet.</summary>
    [HttpGet("api/jobs/{jobId:int}/quote")]
    public async Task<ActionResult<Quote>> GetCurrentForJob(int jobId)
    {
        QuoteRecord? record = await db.Quotes.AsNoTracking()
            .Where(q => q.JobId == jobId)
            .OrderByDescending(q => q.UpdatedAt)
            .ThenBy(q => q.Id)
            .FirstOrDefaultAsync();
        return record is null ? NotFound() : Mapping.ToQuote(record);
    }

    // ----- writing -----

    /// <summary>
    /// Creates a quote (201). The id is chosen by the client (so a save that timed out can safely be
    /// retried): posting an id that already exists for the same job replaces that quote (200), and
    /// the same id under a different job is a 409.
    /// </summary>
    [HttpPost("api/quotes")]
    public async Task<ActionResult<Quote>> Create(QuoteWrite body)
    {
        body.Id = string.IsNullOrWhiteSpace(body.Id) ? $"quote_{Guid.NewGuid():N}"[..18] : body.Id.Trim();
        if (body.Id.Length > MaxIdLength) return Invalid("id", $"Id can be at most {MaxIdLength} characters.");
        if (!await db.Jobs.AnyAsync(j => j.Id == body.JobId)) return Invalid("jobId", $"Job {body.JobId} does not exist.");

        QuoteRecord? existing = await db.Quotes.FirstOrDefaultAsync(q => q.Id == body.Id);
        if (existing is not null && existing.JobId != body.JobId)
            return ConflictProblem($"Quote \"{body.Id}\" already belongs to a different job.");

        var (record, failure) = await Prepare(existing, body);
        if (failure is not null) return failure;

        bool created = existing is null;
        if (created) db.Quotes.Add(record!);
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException) when (created)
        {
            // Another request created the same id between our check and the insert.
            return ConflictProblem($"Quote \"{body.Id}\" was created concurrently. Retry to update it.");
        }

        Quote quote = Mapping.ToQuote(record!);
        if (created) return CreatedAtAction(nameof(Get), new { id = quote.Id }, quote);
        return quote;
    }

    /// <summary>Replaces a quote's design and recalculates its estimate. The quote cannot be moved to another job.</summary>
    [HttpPut("api/quotes/{id}")]
    public async Task<ActionResult<Quote>> Update(string id, QuoteWrite body)
    {
        QuoteRecord? existing = await db.Quotes.FirstOrDefaultAsync(q => q.Id == id);
        if (existing is null) return NotFound();
        if (!string.IsNullOrWhiteSpace(body.Id) && body.Id.Trim() != id)
            return Invalid("id", "The id in the body does not match the URL, and ids cannot be changed.");
        if (body.JobId != existing.JobId)
            return Invalid("jobId", "A quote cannot be moved to a different job.");
        body.Id = id;

        var (record, failure) = await Prepare(existing, body);
        if (failure is not null) return failure;
        await db.SaveChangesAsync();
        return Mapping.ToQuote(record!);
    }

    /// <summary>
    /// Recalculates a saved quote against the current catalog (after rates changed) and stores the
    /// new estimate and pricing version. The design is not modified.
    /// </summary>
    [HttpPost("api/quotes/{id}/reprice")]
    public async Task<ActionResult<Quote>> Reprice(string id)
    {
        QuoteRecord? existing = await db.Quotes.FirstOrDefaultAsync(q => q.Id == id);
        if (existing is null) return NotFound();

        Quote current = Mapping.ToQuote(existing);
        var (record, failure) = await Prepare(existing, current);
        if (failure is not null) return failure;
        await db.SaveChangesAsync();
        return Mapping.ToQuote(record!);
    }

    [HttpDelete("api/quotes/{id}")]
    public async Task<ActionResult> Delete(string id)
    {
        QuoteRecord? record = await db.Quotes.FirstOrDefaultAsync(q => q.Id == id);
        if (record is null) return NotFound();
        db.Quotes.Remove(record);
        await db.SaveChangesAsync();
        return NoContent();
    }

    // ----- shared -----

    /// <summary>
    /// Validates the design against the current catalog, calculates the estimate and writes both onto
    /// the record (a new one when <paramref name="existing"/> is null). Nothing is saved here. Returns
    /// a failure result (400) instead of the record when the design is invalid.
    /// </summary>
    private async Task<(QuoteRecord? Record, ObjectResult? Failure)> Prepare(QuoteRecord? existing, QuoteWrite body)
    {
        PricingConfig config = await db.LoadPricingConfigAsync();
        List<Material> materials = await db.LoadMaterialsAsync();

        DesignCheck check = DesignValidator.Check(body, config, materials);
        if (!check.IsValid) return (null, Invalid(check));

        Estimate estimate = PricingEngine.Calculate(body, config, materials);
        DateTime now = DateTime.UtcNow;
        QuoteRecord record = existing ?? new QuoteRecord { Id = body.Id, JobId = body.JobId, CreatedAt = now };
        record.UpdatedAt = now;
        Mapping.Apply(record, body, config, estimate);
        return (record, null);
    }
}
