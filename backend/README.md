# CounterQuote API

ASP.NET Core 8 + EF Core (SQLite). The database lives in `DataFolder` (default `../../data/app.db`) and is migrated and seeded on startup.

```bash
cd CounterQuote.Api
dotnet run --no-launch-profile   # http://localhost:5000/swagger
```

In a second terminal, from the `backend` directory, run `dotnet test` to execute `CounterQuote.sln`.

## What the server owns

- **Persistence** of jobs, quotes (design + estimate + the pricing version that priced them), materials and the pricing configuration. All survive restarts.
- **Estimates.** Every quote save validates the design and recalculates the estimate with the current catalog. The client's `estimate`, `pricing`, `createdAt` and `updatedAt` are ignored.
- **Validation.** Layout limits and cutout rules are ports of `frontend/src/geometry/validation.ts` (same limits, same messages), plus structural and catalog-reference checks.

`Domain/` is pure (no I/O): `Geometry`, `GeometryValidation`, `PricingEngine` are ports of the frontend's `layout.ts`, `validation.ts`, `calculateEstimate.ts`; `DesignValidation` adds the persistence-time checks. JSON is camelCase with nulls omitted, matching `frontend/src/domain/types.ts`, so `Quote`, `PricingConfig`, `Material` and `Estimate` travel unchanged.

## Endpoints

| Method & path | Purpose |
|---|---|
| `GET/POST /api/jobs`, `GET/PUT/DELETE /api/jobs/{id}` | Jobs (unchanged shape). Deleting a job deletes its quotes. |
| `GET /api/quotes[?jobId=]` | List quotes, most recently updated first |
| `GET /api/quotes/{id}` | One quote (404 if missing) |
| `GET /api/jobs/{jobId}/quote` | The job's current (most recently updated) quote, 404 if none yet |
| `GET /api/jobs/{jobId}/quotes` | All quotes of a job |
| `POST /api/quotes` | Create (201). Client-chosen `id`; the same id for the same job replaces it (200) so a retried save cannot get stuck; another job's id is 409 |
| `PUT /api/quotes/{id}` | Replace the design, recalculate. Cannot move a quote to another job |
| `POST /api/quotes/{id}/reprice` | Recalculate a saved quote against the current catalog |
| `DELETE /api/quotes/{id}` | Delete |
| `POST /api/estimates` | Price a design without saving. Returns `{pricing, estimate, layoutIssues, cutoutProblems}`; `estimate` is null only if the layout is invalid |
| `GET/POST /api/materials`, `GET/PUT/DELETE /api/materials/{id}` | Material catalog. A material used by a saved quote cannot be deleted (409) |
| `GET/PUT /api/pricing-config` | Rates, waste %, tax, edge profiles, cutout types, optional charges. `PUT` must carry the `version` it loaded (409 if stale) and bumps it |

Errors: 400 with ASP.NET `ValidationProblemDetails` (`errors` keyed by field, e.g. `layout.width`, `edges[1].profileId`), 404, 409 as `ProblemDetails`.

## Pricing

Identical to the frontend (see `frontend/README.md`): material, waste (quote override or config default), fabrication, exposed-edge profiles (wall edges never charged, 0-rate shown as included), cutouts, optional charges, tax. Area is the gross outline (cutouts are not deducted); quantities are rounded to 2 decimals before multiplying; amounts to cents; JavaScript `Math.round` semantics are reproduced. `ParityTests` runs the C# code on 159 estimates, 20 layouts and ~340 cutouts generated from the frontend code (`Tests/Parity/parity.json`). Regenerate when frontend rules or example rates change:

```bash
npx tsx backend/CounterQuote.Api.Tests/Parity/generate.ts   # from the repo root
```

## Island (second countertop piece)

A quote can have an optional `island`: `{ layout (a rectangle), x, y, edges }`, where `x`/`y` place its back-left corner relative to the main counter's back-left corner. Each cutout has an optional `piece` (`"main"`, `"island"`, or absent = main) and its coordinates are relative to that piece. The engine (`Domain/PricingEngine.cs`, `Domain/Pieces.cs`) adds the pieces' areas for material, waste, fabrication and per-sq-ft services, charges each piece's finished edges by profile (island edges default to finished when omitted), and returns per-piece areas in `estimate.pieces`. An island that overlaps the counter is a warning (`islandProblem: "overlap"` from `POST /api/estimates`), not a save error, like misplaced cutouts. The old `placement` field is legacy and ignored by pricing.

## Validation on save

Rejected (400): invalid or incomplete layout; an invalid island (must be a valid rectangle, positioned within 600 in of the counter and not behind its back wall; its edges are checked like the counter's); a cutout whose `piece` is unknown or is `island` on a quote with no island; unknown placement (legacy field); a waste default or quote override outside the 0–50% range; unknown material, edge profile, cutout type or optional charge; edge ids not on the shape, duplicated, or with a bad condition; duplicate cutout ids or non-positive sizes; oversized lists/notes.
Not rejected: cutouts that fall outside the outline or sit too close together. The editor shows those as warnings and still saves, so the server does too; they are returned by `POST /api/estimates` as `cutoutProblems`.

## Database

Migrations: `Initial` (Jobs), `AddQuotesAndCatalog` (Materials, PricingConfigs, Quotes with a cascading FK to Jobs), then `AddQuoteIsland` (nullable `IslandJson` on Quotes). Layout, island, edges, cutouts, enabled charges and the estimate are stored as JSON text on the quote row because they are only read and written as a whole; job, material, shape, placement (legacy), notes, pricing version and total are real columns. The catalog is seeded once from the frontend's example data (`Data/SeedData.cs`, checked against the frontend by a test) and is edited through the API afterwards.

New migration: `dotnet ef migrations add <Name>` from `CounterQuote.Api` (tool manifest is in `.config`).
