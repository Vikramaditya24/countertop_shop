namespace CounterQuote.Api.Domain;

public readonly record struct Point(double X, double Y);

public record EdgeDefinition(string Id, string Label, bool WallByDefault);

/// <summary>An edge of the outline. Length is in inches.</summary>
public record EdgeGeometry(string Id, string Label, bool WallByDefault, double Length);

/// <summary>
/// Layout geometry, ported from frontend/src/geometry/layout.ts. Pricing and
/// validation both derive their numbers from here, so what is validated is what
/// is priced. Coordinates: origin is the back-left corner, x grows right, y grows
/// toward the front.
/// </summary>
public static class Geometry
{
    public const double SqInPerSqFt = 144;

    private static readonly Dictionary<string, EdgeDefinition[]> EdgeDefinitions = new()
    {
        [Shapes.Rectangle] =
        [
            new("back", "Back", true),
            new("right", "Right", false),
            new("front", "Front", false),
            new("left", "Left", false),
        ],
        // Edge i runs from outline point i to point i+1.
        [Shapes.LShape] =
        [
            new("back", "Back", true),
            new("run-end", "Run end", false),
            new("run-front", "Run front", false),
            new("leg-inner", "Leg inner side", false),
            new("leg-end", "Leg end", false),
            new("outer-side", "Outer side", true),
        ],
        [Shapes.UShape] =
        [
            new("back", "Back", true),
            new("right-outer", "Right outer side", true),
            new("right-end", "Right leg end", false),
            new("right-inner", "Right leg inner side", false),
            new("inner-back", "Inner back", false),
            new("left-inner", "Left leg inner side", false),
            new("left-end", "Left leg end", false),
            new("left-outer", "Left outer side", true),
        ],
    };

    public static EdgeDefinition[] GetEdgeDefinitions(string shape) =>
        EdgeDefinitions.TryGetValue(shape, out var defs)
            ? defs
            : throw new ArgumentException($"Unknown shape \"{shape}\".", nameof(shape));

    /// <summary>Outline points, listed so that edge i runs from point i to point i+1.</summary>
    public static Point[] GetOutline(Layout layout)
    {
        double w = Dim(layout.Width), d = Dim(layout.Depth);
        switch (layout.Shape)
        {
            case Shapes.Rectangle:
                return [new(0, 0), new(w, 0), new(w, d), new(0, d)];
            case Shapes.LShape:
            {
                double run = Dim(layout.RunDepth), leg = Dim(layout.LegWidth);
                Point[] points = [new(0, 0), new(w, 0), new(w, run), new(leg, run), new(leg, d), new(0, d)];
                return layout.Mirrored == true ? points.Select(q => new Point(w - q.X, q.Y)).ToArray() : points;
            }
            case Shapes.UShape:
            {
                double back = Dim(layout.BackDepth), l = Dim(layout.LeftLegWidth), r = Dim(layout.RightLegWidth);
                return [new(0, 0), new(w, 0), new(w, d), new(w - r, d), new(w - r, back), new(l, back), new(l, d), new(0, d)];
            }
            default:
                throw new ArgumentException($"Unknown shape \"{layout.Shape}\".", nameof(layout));
        }
    }

    /// <summary>Missing dimensions become NaN so nothing downstream silently treats them as 0.</summary>
    private static double Dim(double? v) => v ?? double.NaN;

    /// <summary>Absolute polygon area in square inches (shoelace formula).</summary>
    public static double PolygonArea(IReadOnlyList<Point> points)
    {
        double sum = 0;
        for (int i = 0; i < points.Count; i++)
        {
            Point a = points[i];
            Point b = points[(i + 1) % points.Count];
            sum += a.X * b.Y - b.X * a.Y;
        }
        return Math.Abs(sum / 2);
    }

    /// <summary>Gross countertop area in square inches. Cutouts are not deducted.</summary>
    public static double GetAreaSqIn(Layout layout) => PolygonArea(GetOutline(layout));

    public static double GetAreaSqFt(Layout layout) => GetAreaSqIn(layout) / SqInPerSqFt;

    public static List<EdgeGeometry> GetEdges(Layout layout)
    {
        Point[] outline = GetOutline(layout);
        EdgeDefinition[] definitions = GetEdgeDefinitions(layout.Shape);
        var edges = new List<EdgeGeometry>(definitions.Length);
        for (int i = 0; i < definitions.Length; i++)
        {
            Point a = outline[i];
            Point b = outline[(i + 1) % outline.Length];
            double dx = b.X - a.X, dy = b.Y - a.Y;
            // Layout edges are axis-aligned; this is exact there and equals Math.hypot elsewhere.
            double length = dx == 0 ? Math.Abs(dy) : dy == 0 ? Math.Abs(dx) : Math.Sqrt(dx * dx + dy * dy);
            edges.Add(new EdgeGeometry(definitions[i].Id, definitions[i].Label, definitions[i].WallByDefault, length));
        }
        return edges;
    }

    public static double? GetDimension(Layout layout, string key) => key switch
    {
        "width" => layout.Width,
        "depth" => layout.Depth,
        "runDepth" => layout.RunDepth,
        "legWidth" => layout.LegWidth,
        "backDepth" => layout.BackDepth,
        "leftLegWidth" => layout.LeftLegWidth,
        "rightLegWidth" => layout.RightLegWidth,
        _ => null,
    };
}
