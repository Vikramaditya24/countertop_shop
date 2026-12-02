using System.Globalization;

namespace CounterQuote.Api.Domain;

/// <summary>A problem with one or more layout dimensions. Fields use the camelCase dimension keys.</summary>
public record LayoutIssue(string[] Fields, string Message);

public static class CutoutProblems
{
    public const string Outside = "outside";
    public const string Overlap = "overlap";
}

public readonly record struct Rect(double X0, double Y0, double X1, double Y1);

/// <summary>
/// Layout and cutout validation, ported from frontend/src/geometry/validation.ts
/// (same limits, same messages). Pure functions, no I/O.
/// </summary>
public static class GeometryValidation
{
    // Practical working limits, not fabrication rules (same as the frontend).
    public const double MinSegment = 12;
    public const double MinOpening = 12;
    public const double MaxOverall = 300;
    public const double RectMinWidth = 12;
    public const double RectMinDepth = 6;
    public const double RectMaxDepth = 120;
    public const double MinOverallDepth = 24;

    public const double CutoutEdgeClearance = 1;
    public const double CutoutGap = 0.5;
    private const double Eps = 1e-6;

    /// <summary>Mirrors JS `${+n.toFixed(2)}`: at most two decimals, no trailing zeros.</summary>
    private static string Fmt(double n)
    {
        double r = Math.Round(n, 2, MidpointRounding.AwayFromZero);
        if (r == 0) r = 0; // avoid "-0"
        return r.ToString("0.##", CultureInfo.InvariantCulture);
    }

    private static void CheckRange(Layout layout, string key, string label, double min, double max, List<LayoutIssue> issues, params string[] related)
    {
        double? value = Geometry.GetDimension(layout, key);
        if (value is null || !double.IsFinite(value.Value))
        {
            issues.Add(new([key], $"{label} must be a number."));
            return;
        }
        string[] fields = [key, .. related];
        if (max < min)
            issues.Add(new(fields, $"{label} has no valid range with the other dimensions. Reduce them first."));
        else if (value < min)
            issues.Add(new(fields, $"{label} must be at least {Fmt(min)} in."));
        else if (value > max)
            issues.Add(new(fields, $"{label} can be at most {Fmt(max)} in."));
    }

    private static double N(double? v) => v ?? double.NaN;

    public static List<LayoutIssue> ValidateLayout(Layout layout)
    {
        var issues = new List<LayoutIssue>();
        switch (layout.Shape)
        {
            case Shapes.Rectangle:
                CheckRange(layout, "width", "Width", RectMinWidth, MaxOverall, issues);
                CheckRange(layout, "depth", "Depth", RectMinDepth, RectMaxDepth, issues);
                break;
            case Shapes.LShape:
                CheckRange(layout, "width", "Overall width", MinSegment * 2, MaxOverall, issues);
                CheckRange(layout, "depth", "Overall depth", MinOverallDepth, MaxOverall, issues);
                CheckRange(layout, "runDepth", "Run depth", MinSegment, N(layout.Depth) - MinSegment, issues, "depth");
                CheckRange(layout, "legWidth", "Leg width", MinSegment, N(layout.Width) - MinSegment, issues, "width");
                break;
            case Shapes.UShape:
            {
                CheckRange(layout, "width", "Overall width", MinSegment * 2 + MinOpening, MaxOverall, issues);
                CheckRange(layout, "depth", "Overall depth", MinOverallDepth, MaxOverall, issues);
                CheckRange(layout, "backDepth", "Back run depth", MinSegment, N(layout.Depth) - MinSegment, issues, "depth");
                double LegMax(double? other) => N(layout.Width) - MinOpening - N(other);
                CheckRange(layout, "leftLegWidth", "Left leg width", MinSegment, LegMax(layout.RightLegWidth), issues, "width", "rightLegWidth");
                CheckRange(layout, "rightLegWidth", "Right leg width", MinSegment, LegMax(layout.LeftLegWidth), issues, "width", "leftLegWidth");
                break;
            }
            default:
                issues.Add(new(["shape"], $"Shape must be one of: {string.Join(", ", Shapes.All)}."));
                break;
        }
        var seen = new HashSet<string>();
        return issues.Where(i => seen.Add(i.Message)).ToList();
    }

    public static bool IsLayoutValid(Layout layout) => ValidateLayout(layout).Count == 0;

    // ---------- Cutouts ----------

    public static Rect CutoutRect(Cutout c) =>
        new(c.X - c.Width / 2, c.Y - c.Depth / 2, c.X + c.Width / 2, c.Y + c.Depth / 2);

    private static bool OnSegment(Point pt, Point a, Point b)
    {
        double cross = (pt.Y - a.Y) * (b.X - a.X) - (pt.X - a.X) * (b.Y - a.Y);
        if (Math.Abs(cross) > Eps) return false;
        return pt.X >= Math.Min(a.X, b.X) - Eps && pt.X <= Math.Max(a.X, b.X) + Eps
            && pt.Y >= Math.Min(a.Y, b.Y) - Eps && pt.Y <= Math.Max(a.Y, b.Y) + Eps;
    }

    /// <summary>Ray casting; points on the boundary count as inside.</summary>
    public static bool PointInPolygon(Point pt, IReadOnlyList<Point> polygon)
    {
        for (int i = 0; i < polygon.Count; i++)
            if (OnSegment(pt, polygon[i], polygon[(i + 1) % polygon.Count])) return true;

        bool inside = false;
        for (int i = 0, j = polygon.Count - 1; i < polygon.Count; j = i++)
        {
            Point a = polygon[i], b = polygon[j];
            if ((a.Y > pt.Y) != (b.Y > pt.Y) && pt.X < (b.X - a.X) * (pt.Y - a.Y) / (b.Y - a.Y) + a.X)
                inside = !inside;
        }
        return inside;
    }

    /// <summary>True when an axis-aligned rect lies fully inside a rectilinear polygon.</summary>
    public static bool RectInsidePolygon(Rect rect, IReadOnlyList<Point> polygon)
    {
        double xm = (rect.X0 + rect.X1) / 2, ym = (rect.Y0 + rect.Y1) / 2;
        Point[] samples =
        [
            new(rect.X0, rect.Y0), new(rect.X1, rect.Y0), new(rect.X1, rect.Y1), new(rect.X0, rect.Y1),
            new(xm, rect.Y0), new(rect.X1, ym), new(xm, rect.Y1), new(rect.X0, ym), new(xm, ym),
        ];
        if (!samples.All(s => PointInPolygon(s, polygon))) return false;
        // A notch corner poking into the rect means the rect crosses empty space.
        return !polygon.Any(v => v.X > rect.X0 + Eps && v.X < rect.X1 - Eps && v.Y > rect.Y0 + Eps && v.Y < rect.Y1 - Eps);
    }

    private static bool RectsOverlap(Rect a, Rect b, double gap) =>
        a.X0 < b.X1 + gap && a.X1 > b.X0 - gap && a.Y0 < b.Y1 + gap && a.Y1 > b.Y0 - gap;

    /// <summary>"outside" (not inside the outline with a 1 in clearance), "overlap" (closer than 0.5 in to another cutout) or null.</summary>
    public static string? GetCutoutProblem(Cutout cutout, Layout layout, IReadOnlyList<Cutout> others)
    {
        Rect rect = CutoutRect(cutout);
        var inflated = new Rect(
            rect.X0 - CutoutEdgeClearance, rect.Y0 - CutoutEdgeClearance,
            rect.X1 + CutoutEdgeClearance, rect.Y1 + CutoutEdgeClearance);
        if (!RectInsidePolygon(inflated, Geometry.GetOutline(layout))) return CutoutProblems.Outside;
        if (others.Any(o => o.Id != cutout.Id && RectsOverlap(rect, CutoutRect(o), CutoutGap))) return CutoutProblems.Overlap;
        return null;
    }
}
