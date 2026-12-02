# Counter Quote: frontend

A countertop drawing and quoting tool. A salesperson picks a shape (rectangle, L, U), types or drags dimensions, chooses a material, marks which edges are against a wall vs. finished, adds sink/cooktop/faucet cutouts, and sees an itemized estimate update live.

## Run

```bash
npm install
npm run dev      # http://localhost:5173; API proxy default http://localhost:5000
npm test         # unit tests for geometry and pricing (vitest)
npm run build    # typecheck + production build
```

By default the app uses the mock catalog and browser storage for jobs and quotes; it does not make API calls. To use the API-backed catalog, jobs and quotes, set `VITE_BACKEND=http` when starting Vite (the API must be running on port 5000 when launched with `dotnet run --no-launch-profile`). In PowerShell, run `$env:VITE_BACKEND = "http"` and then `npm run dev`; in bash, run `VITE_BACKEND=http npm run dev`. Docker enables API mode automatically and proxies to the API on port 5080. `VITE_JOBS_BACKEND=http` is a legacy option that switches only jobs to the API.

## What was preserved

The starter's jobs list, "new job" form, job page route and `api.ts` HTTP client are kept. Creating a job still posts `{customerName, material}`. The job page now hosts the drawing workspace, and the workspace keeps the backend job in sync (customer name and material name) when you edit them.

## Architecture

```
UI components (components/, pages/)
        |
state: useQuoteEditor (reducer + undo/redo), useAutosave
        |
pure logic: geometry/ (shapes, edges, validation)   pricing/ (calculateEstimate)
        |
services/contracts.ts  <- the only thing UI code depends on
   |- catalog: mock (services/mock/catalogData.ts)  or HTTP (/api/materials, /api/pricing-config)
   |- jobs:    localStorage or HTTP (/api/jobs via api.ts)
   '- quotes:  localStorage (services/local)        or HTTP (/api/quotes)
```

- **One frontend geometry model.** `geometry/layout.ts` derives outline, edges, area, dimension labels and drag handles from the same `Layout` object. The drawing and frontend pricing engine both call it. The backend has a C# port checked against frontend-generated parity fixtures.
- **Pricing is a pure function:** `calculateEstimate(design, {config, materials}) -> Estimate` with structured line items (quantity, unit, rate, amount). No React, no I/O; covered by tests.
- **Services:** `services/index.ts` is the composition point. It selects mock/local or HTTP implementations for the catalog, jobs and quotes. UI components depend on service contracts rather than `localStorage`, mock arrays or `fetch` directly.
- **Persisted `Quote`** (see `domain/types.ts`) is plain JSON: ids, job id, timestamps, layout + dimensions, material id, per-edge config, cutouts, enabled charges, a pricing config id/version reference, and the calculated estimate (line items + totals).
- **The backend now stores quotes too** (design, edges, cutouts, estimate, pricing version) and recalculates the estimate on every save with a C# port of `calculateEstimate`/`validateLayout`. `backend/CounterQuote.Api.Tests/Parity` holds reference outputs generated from this frontend code; if you change pricing or validation rules here, regenerate it (`npx tsx backend/CounterQuote.Api.Tests/Parity/generate.ts`) and update the C# port until the backend tests pass.

## Pricing model and assumptions

The example rates live in **`src/services/mock/catalogData.ts`** and seed the API catalog and pricing configuration on first run. In API mode, the database is the source of truth after seeding; updates go through the API. These are illustrative values, not real or industry-standard prices. Bump the pricing-config version when rates change.

| Line | Calculation |
|---|---|
| Material | gross outline area x material rate (supply only) |
| Waste | gross outline area x waste % x material rate. The % is the quote's own value, defaulting to the config's `wastePercent` (15%) |
| Fabrication | gross outline area x fabrication rate (includes the standard eased edge, seams, cutting) |
| Edge profiles | finished edge length x profile rate. Wall edges are never charged. "Eased" has rate 0, shown as *Included* |
| Cutouts | quantity x per-type rate |
| Services | installation (per sq ft), template and delivery (flat); toggled per quote |
| Tax | subtotal x tax rate |

Nothing is charged twice: the material rate is supply-only, and fabrication/installation are separate lines. Quantities are rounded to 2 decimals before multiplying, so each line reads exactly `quantity x rate = amount`.

Other rules: area is the gross outline (cutouts are not deducted). Every shape's wall edges default to the back (and outer sides for L/U) and can be changed per edge.

## Materials

Each material has a `type` (Quartz, Granite, ...), a `colorFamily` (white, beige, grey, black, brown, ...), a price, a swatch colour and a placeholder `pattern` (solid / speckled / veined). Set an optional `imageUrl` on a material to show a real slab photo instead of the placeholder. Example data lives in `services/mock/catalogData.ts`; API mode reads the persisted catalog. Search/filter logic is in `domain/materialFilter.ts` (search matches name, type and colour; chips filter by colour family). The original material ids/names are retained for existing jobs and quotes.

## Island (a second countertop piece)

A quote has a main counter (rectangle, L or U) and, optionally, a separate freestanding **island**. The island is not a new shape type: it reuses the rectangle geometry and sits in the same room, placed by its back-left corner (`island.x`, `island.y`) relative to the counter's back-left corner. It has its own dimensions, its own per-edge Wall/Finished + profile settings (every island edge starts finished), and its own cutouts.

- **Add / remove:** the Island section adds one in open space (the middle of a U's opening, the open corner of an L, or in front of a straight run). Removing it also removes the cutouts on it.
- **Move / resize:** drag the island in the drawing (or use arrow keys when focused), or type its position and size. The island may not overlap the counter (typed values, drags and handle-resizes are rejected). A walkway warning appears when the gap to the counter is under 36 in. If a counter shape change would cover the island, it is moved to free space.
- **Cutouts:** "Add to counter / Add to island" chooses where new cutouts go, and each cutout has an **On** selector to move it between pieces (e.g. put the sink or cooktop on the island). Cutout positions are relative to the piece they are on.
- **Pricing:** areas of both pieces add up for material, waste, fabrication and any per-sq-ft services; each piece's finished edges are charged by profile (edge detail lists which piece/edge); cutouts are priced the same on either piece. The estimate shows the area split.
- **Data:** `QuoteDesign.island` (`{layout, x, y, edges}`) and `Cutout.piece` (`'main' | 'island'`, absent = main). Both are optional, so older saved quotes load unchanged. Only one island is supported and it is always a rectangle.

## Waste allowance

Waste is a quote-level, editable **estimated allowance** for cut-offs and breakage, not actual slab yield or nesting. The quote stores `wastePercentOverride` only when it differs from the config default; clearing it (Reset) goes back to the config value, so later changes to the default apply to quotes that haven't overridden it. Allowed range is 0 to 50%. The applied % is also recorded on the saved estimate (`estimate.wastePercent`).

The backend validates both the configured default and any quote override against the same 0–50% range.

## Dimension and cutout rules

Dimensions are inches. Minimum leg/run depth is 12 in; a U-shape must keep at least a 12 in opening; L/U legs must leave room for the notch. Invalid input is rejected with a message and the drawing/estimate keep the last valid values. Cutouts must stay 1 in inside the outline and 0.5 in apart. If a later dimension change strands a cutout, it is flagged in red and called out above the estimate rather than silently moved.

## Interaction

Click an edge (or use the Edges list) to set Wall/Finished and its profile. Drag round handles to resize; click a dimension label to jump to its field; drag cutouts or nudge with arrow keys (Shift = 1 in, Delete removes). Ctrl/Cmd+Z / Shift+Z undo/redo, Ctrl/Cmd+S saves. Edits autosave; Reset is undoable.

## Known limitations

- Seams, slab yield/nesting, backsplashes, inside-corner radii and sink-specific templates are not modelled.
- L-shape can be mirrored; other orientations/corner configurations are not supported. One rectangular island only; no room walls or doors are modelled, so the island is placed relative to the counter.
- Automatic cutout placement centres the first cutout on a piece, so a second large cutout may not fit until the first is moved.
- In local mode, jobs and quotes are browser-local and per-device; clearing browser storage removes them. API mode stores them in SQLite.
- There is no in-app catalog or pricing editor. API endpoints support catalog and pricing-config updates.
- Existing quote designs are loaded with the current catalog/config, and the workspace estimate reflects those active rates. The backend recalculates on save; saved pricing metadata records the config version used at save time.
- Print layout uses browser print pagination. The print view includes the drawing, estimate, customer/job identity and non-empty notes; printer/browser differences may affect exact page breaks.
- No automated UI/E2E tests; geometry and pricing have unit tests.

## Printing

Use the **Print** button in the quote workspace. The print view includes the counter drawing, itemized estimate, customer name, job number and any non-empty quote notes. It hides the editing controls and uses a contained SVG drawing plus break-avoidance rules for estimate rows and totals. Page breaks are handled by the browser's print engine, so review the print preview for the selected paper size and orientation.
