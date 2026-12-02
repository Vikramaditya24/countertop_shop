namespace CounterQuote.Api.Domain;

/// <summary>A countertop piece: the main counter or the island.</summary>
public record Piece(string Id, string Label, Layout Layout, Point Origin, List<EdgeConfig> Edges, bool FinishedByDefault);

public static class IslandProblems
{
    public const string Overlap = "overlap";
}

/// <summary>
/// Countertop pieces (main counter + optional island), ported from frontend/src/geometry/pieces.ts.
/// Only what the server needs: pricing walks the pieces, and validation checks cutouts per piece and
/// whether the island overlaps the counter. Island placement is a UI concern and is not ported.
/// </summary>
public static class Pieces
{
    private const double Eps = 1e-6;

    public static string PieceOf(Cutout cutout) => cutout.Piece ?? PieceIds.Main;

    public static List<Cutout> CutoutsOnPiece(IEnumerable<Cutout> cutouts, string piece) =>
        cutouts.Where(c => PieceOf(c) == piece).ToList();

    /// <summary>The counter, then the island if there is one. Island edges default to finished; the counter follows its wall defaults.</summary>
    public static List<Piece> GetPieces(QuoteDesign design)
    {
        var pieces = new List<Piece> { new(PieceIds.Main, "Counter", design.Layout, new Point(0, 0), design.Edges, false) };
        if (design.Island is { } island)
            pieces.Add(new Piece(PieceIds.Island, "Island", island.Layout, new Point(island.X, island.Y), island.Edges, true));
        return pieces;
    }

    private static double N(double? v) => v ?? double.NaN;

    /// <summary>Splits a (rectilinear) layout into non-overlapping rectangles, in its own coordinates.</summary>
    public static List<Rect> GetLayoutRects(Layout layout)
    {
        double w = N(layout.Width), d = N(layout.Depth);
        switch (layout.Shape)
        {
            case Shapes.Rectangle:
                return [new Rect(0, 0, w, d)];
            case Shapes.LShape:
            {
                double run = N(layout.RunDepth), leg = N(layout.LegWidth);
                Rect[] rects = [new Rect(0, 0, w, run), new Rect(0, run, leg, d)];
                return layout.Mirrored == true
                    ? rects.Select(r => new Rect(w - r.X1, r.Y0, w - r.X0, r.Y1)).ToList()
                    : rects.ToList();
            }
            case Shapes.UShape:
            {
                double back = N(layout.BackDepth), l = N(layout.LeftLegWidth), r = N(layout.RightLegWidth);
                return [new Rect(0, 0, w, back), new Rect(0, back, l, d), new Rect(w - r, back, w, d)];
            }
            default:
                throw new ArgumentException($"Unknown shape \"{layout.Shape}\".", nameof(layout));
        }
    }

    public static List<Rect> GetPieceRects(Piece piece) =>
        GetLayoutRects(piece.Layout)
            .Select(r => new Rect(r.X0 + piece.Origin.X, r.Y0 + piece.Origin.Y, r.X1 + piece.Origin.X, r.Y1 + piece.Origin.Y))
            .ToList();

    private static bool OverlapsArea(Rect a, Rect b) =>
        a.X0 < b.X1 - Eps && a.X1 > b.X0 + Eps && a.Y0 < b.Y1 - Eps && a.Y1 > b.Y0 + Eps;

    /// <summary>Straight-line gap between two rectangles (0 when touching).</summary>
    public static double RectGap(Rect a, Rect b)
    {
        double dx = Math.Max(0, Math.Max(a.X0 - b.X1, b.X0 - a.X1));
        double dy = Math.Max(0, Math.Max(a.Y0 - b.Y1, b.Y0 - a.Y1));
        return Math.Sqrt(dx * dx + dy * dy);
    }

    private static (bool Overlap, double Gap) Between(List<Rect> counter, List<Rect> island)
    {
        bool overlap = false;
        double gap = double.PositiveInfinity;
        foreach (Rect a in counter)
            foreach (Rect b in island)
            {
                if (OverlapsArea(a, b)) overlap = true;
                gap = Math.Min(gap, RectGap(a, b));
            }
        return (overlap, gap);
    }

    /// <summary>True when the island covers part of the main counter. Both layouts must be valid.</summary>
    public static bool IslandOverlapsCounter(QuoteDesign design)
    {
        List<Piece> pieces = GetPieces(design);
        return pieces.Count > 1 && Between(GetPieceRects(pieces[0]), GetPieceRects(pieces[1])).Overlap;
    }

    /// <summary>Shortest distance (inches) between the island and the counter, or null with no island.</summary>
    public static double? IslandClearance(QuoteDesign design)
    {
        List<Piece> pieces = GetPieces(design);
        return pieces.Count > 1 ? Between(GetPieceRects(pieces[0]), GetPieceRects(pieces[1])).Gap : null;
    }
}
