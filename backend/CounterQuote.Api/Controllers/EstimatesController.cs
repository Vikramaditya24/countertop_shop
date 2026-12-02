using CounterQuote.Api.Data;
using CounterQuote.Api.Domain;
using CounterQuote.Api.Models;
using Microsoft.AspNetCore.Mvc;

namespace CounterQuote.Api.Controllers;

[ApiController]
[Route("api/estimates")]
public class EstimatesController(AppDbContext db) : ApiControllerBase
{
    /// <summary>
    /// Prices a design with the current catalog without saving anything. Layout problems and
    /// cutout placement problems are reported in the body (200) rather than as errors, because the
    /// editor calls this while the user is still adjusting. Unknown catalog ids appear in
    /// `estimate.issues`, exactly as in the frontend engine. `estimate` is null only when the
    /// layout itself cannot be priced.
    /// </summary>
    [HttpPost]
    public async Task<ActionResult<EstimateResult>> Calculate(QuoteDesign design)
    {
        if (design.Layout is null) return Invalid("layout", "Layout is required.");

        PricingConfig config = await db.LoadPricingConfigAsync();
        List<Material> materials = await db.LoadMaterialsAsync();

        DesignCheck check = DesignValidator.Check(design, config, materials);
        var result = new EstimateResult
        {
            Pricing = new PricingRef { ConfigId = config.Id, ConfigVersion = config.Version },
            LayoutIssues = check.LayoutIssues,
            CutoutProblems = check.CutoutProblems,
            IslandProblem = check.IslandProblem,
        };
        if (check.LayoutValid)
            result.Estimate = PricingEngine.Calculate(design, config, materials);
        return result;
    }
}
