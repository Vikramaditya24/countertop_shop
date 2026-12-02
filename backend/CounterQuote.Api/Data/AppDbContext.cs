using CounterQuote.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace CounterQuote.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<Job> Jobs => Set<Job>();
    public DbSet<Material> Materials => Set<Material>();
    public DbSet<PricingConfigRecord> PricingConfigs => Set<PricingConfigRecord>();
    public DbSet<QuoteRecord> Quotes => Set<QuoteRecord>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        // SQLite doesn't store the time zone, so mark dates as UTC when reading.
        modelBuilder.Entity<Job>().Property(j => j.CreatedDate).HasConversion(AsUtc.Converter);

        modelBuilder.Entity<PricingConfigRecord>().Property(c => c.UpdatedAt).HasConversion(AsUtc.Converter);

        modelBuilder.Entity<QuoteRecord>(quote =>
        {
            quote.Property(q => q.CreatedAt).HasConversion(AsUtc.Converter);
            quote.Property(q => q.UpdatedAt).HasConversion(AsUtc.Converter);
            // Deleting a job deletes its quotes. Jobs have no quote collection, so the API shape of Job is unchanged.
            quote.HasOne<Job>().WithMany().HasForeignKey(q => q.JobId).OnDelete(DeleteBehavior.Cascade);
        });
    }
}

internal static class AsUtc
{
    public static readonly Microsoft.EntityFrameworkCore.Storage.ValueConversion.ValueConverter<DateTime, DateTime> Converter =
        new(v => v, v => DateTime.SpecifyKind(v, DateTimeKind.Utc));
}
