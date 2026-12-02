using System.Text.RegularExpressions;
using CounterQuote.Api.Data;
using CounterQuote.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CounterQuote.Api.Controllers;

/// <summary>The material catalog. Quotes reference materials by id, so a material in use cannot be deleted.</summary>
[ApiController]
[Route("api/materials")]
public class MaterialsController(AppDbContext db) : ApiControllerBase
{
    private static readonly string[] ColorFamilies = ["white", "beige", "grey", "black", "brown", "blue", "green"];
    private static readonly string[] Patterns = ["solid", "speckled", "veined"];

    private static readonly Regex SlugPattern = new("^[a-z0-9][a-z0-9-]{0,63}$");
    private static readonly Regex HexColorPattern = new("^#[0-9A-Fa-f]{6}$");

    [HttpGet]
    public async Task<List<Material>> GetAll() => await db.LoadMaterialsAsync();

    [HttpGet("{id}")]
    public async Task<ActionResult<Material>> Get(string id)
    {
        Material? material = await db.Materials.AsNoTracking().FirstOrDefaultAsync(m => m.Id == id);
        return material is null ? NotFound() : material;
    }

    [HttpPost]
    public async Task<ActionResult<Material>> Create(Material material)
    {
        Normalize(material);
        var errors = Validate(material, requireId: true);
        if (errors.Count > 0) return Invalid(errors);
        if (await db.Materials.AnyAsync(m => m.Id == material.Id))
            return ConflictProblem($"A material with id \"{material.Id}\" already exists.");

        material.SortOrder = (await db.Materials.MaxAsync(m => (int?)m.SortOrder) ?? 0) + 1;
        db.Materials.Add(material);
        await db.SaveChangesAsync();
        return CreatedAtAction(nameof(Get), new { id = material.Id }, material);
    }

    [HttpPut("{id}")]
    public async Task<ActionResult<Material>> Update(string id, Material changes)
    {
        Material? material = await db.Materials.FirstOrDefaultAsync(m => m.Id == id);
        if (material is null) return NotFound();

        if (string.IsNullOrWhiteSpace(changes.Id)) changes.Id = id;
        Normalize(changes);
        var errors = Validate(changes, requireId: false);
        if (changes.Id != id) errors.TryAdd("id", ["The id in the body does not match the URL, and ids cannot be changed."]);
        if (errors.Count > 0) return Invalid(errors);

        material.Name = changes.Name;
        material.Type = changes.Type;
        material.ColorFamily = changes.ColorFamily;
        material.Description = changes.Description;
        material.RatePerSqFt = changes.RatePerSqFt;
        material.Swatch = changes.Swatch;
        material.Pattern = changes.Pattern;
        material.ImageUrl = changes.ImageUrl;
        await db.SaveChangesAsync();
        return material;
    }

    [HttpDelete("{id}")]
    public async Task<ActionResult> Delete(string id)
    {
        Material? material = await db.Materials.FirstOrDefaultAsync(m => m.Id == id);
        if (material is null) return NotFound();
        if (await db.Quotes.AnyAsync(q => q.MaterialId == id))
            return ConflictProblem($"Material \"{id}\" is used by saved quotes and cannot be deleted.");

        db.Materials.Remove(material);
        await db.SaveChangesAsync();
        return NoContent();
    }

    private static void Normalize(Material m)
    {
        m.Id = (m.Id ?? "").Trim();
        m.Name = (m.Name ?? "").Trim();
        m.Type = (m.Type ?? "").Trim();
        m.Description ??= "";
        m.ColorFamily ??= "";
        m.Pattern ??= "";
        m.Swatch ??= "";
        if (string.IsNullOrWhiteSpace(m.ImageUrl)) m.ImageUrl = null;
    }

    private static Dictionary<string, List<string>> Validate(Material m, bool requireId)
    {
        var errors = new Dictionary<string, List<string>>();
        void Add(string field, string message) => errors[field] = [message];

        if (requireId && !SlugPattern.IsMatch(m.Id))
            Add("id", "Id is required: lowercase letters, digits and hyphens, up to 64 characters.");
        if (m.Name.Length == 0) Add("name", "Name is required.");
        if (m.Type.Length == 0) Add("type", "Type is required.");
        if (!double.IsFinite(m.RatePerSqFt) || m.RatePerSqFt < 0) Add("ratePerSqFt", "Rate must be a number that is zero or more.");
        if (!ColorFamilies.Contains(m.ColorFamily)) Add("colorFamily", $"Color family must be one of: {string.Join(", ", ColorFamilies)}.");
        if (!Patterns.Contains(m.Pattern)) Add("pattern", $"Pattern must be one of: {string.Join(", ", Patterns)}.");
        if (!HexColorPattern.IsMatch(m.Swatch)) Add("swatch", "Swatch must be a #RRGGBB colour.");
        return errors;
    }
}
