# Counter Quote: frontend

A countertop drawing and quoting tool. A salesperson picks a shape (rectangle, L, U), types or drags dimensions, chooses a material, marks which edges are against a wall vs. finished, adds sink/cooktop/faucet cutouts, and sees an itemized estimate update live.

## Run

```bash
npm install
npm run dev      # http://localhost:5173, proxies /api to the backend (default http://localhost:5080)
npm test         # unit tests for geometry and pricing (vitest)
npm run build    # typecheck + production build
```

By default the app runs fully locally (jobs and quotes in browser storage), with no network calls. To use the backend for the catalog, jobs and quotes (persisted in SQLite, estimates calculated and validated on the server), run with `VITE_BACKEND=http npm run dev` (needs the API on port 5080; see `../backend/README.md`). `VITE_JOBS_BACKEND=http` switches only jobs, as before.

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

- **One geometry model.** `geometry/layout.ts` derives outline, edges, area, dimension labels and drag handles from the same `Layout` object. The drawing and the pricing engine both call it, so the drawing and the price cannot disagree.
- **Pricing is a pure function:** `calculateEstimate(design, {config, materials}) -> Estimate` with structured line items (quantity, unit, rate, amount). No React, no I/O; covered by tests.
- **Services:** `services/index.ts` is the single composition point. To move quotes or the catalog to the backend, implement `QuoteService` / `CatalogService` over HTTP and swap one line. Nothing in the UI touches `localStorage`, mock arrays or `fetch` directly.
- **Persisted `Quote`** (see `domain/types.ts`) is plain JSON: ids, job id, timestamps, layout + dimensions, material id, per-edge config, cutouts, enabled charges, a pricing config id/version reference, and the calculated estimate (line items + totals).
- **The backend now stores quotes too** (design, edges, cutouts, estimate, pricing version) and recalculates the estimate on every save with a C# port of `calculateEstimate`/`validateLayout`. `backend/CounterQuote.Api.Tests/Parity` holds reference outputs generated from this frontend code; if you change pricing or validation rules here, regenerate it (`npx tsx backend/CounterQuote.Api.Tests/Parity/generate.ts`) and update the C# port until the backend tests pass.

## Pricing model and assumptions

All rates live in **`src/services/mock/catalogData.ts`** (one file). They are invented example values, not real or industry-standard prices. Bump `version` when you change them.

| Line | Calculation |
|---|---|
| Material | net area x material rate (supply only) |
| Waste | net area x waste % x material rate. The % is the quote's own value, defaulting to the config's `wastePercent` (15%) |
| Fabrication | net area x fabrication rate (includes the standard eased edge, seams, cutting) |
| Edge profiles | finished edge length x profile rate. Wall edges are never charged. "Eased" has rate 0, shown as *Included* |
| Cutouts | quantity x per-type rate |
| Services | installation (per sq ft), template and delivery (flat); toggled per quote |
| Tax | subtotal x tax rate |

Nothing is charged twice: the material rate is supply-only, and fabrication/installation are separate lines. Quantities are rounded to 2 decimals before multiplying, so each line reads exactly `quantity x rate = amount`.

Other rules: area is the gross outline (cutouts are not deducted). Every shape's wall edges default to the back (and outer sides for L/U) and can be changed per edge.

## Materials

Each material has a `type` (Quartz, Granite, ...), a `colorFamily` (white, beige, grey, black, brown, ...), a price, a swatch colour and a placeholder `pattern` (solid / speckled / veined). Set an optional `imageUrl` on a material to show a real slab photo instead of the placeholder. Data lives in `services/mock/catalogData.ts`; search/filter logic is in `domain/materialFilter.ts` (search matches name, type and colour; chips filter by colour family). The original five material ids/names are kept so existing jobs and saved quotes still resolve.

## Island preset

An island is not a new shape: it is any existing layout (usually a rectangle) with `placement: 'island'` on the quote. Choosing **Island** makes every perimeter edge finished by default (no wall edges) and, if the rectangle is still the stock 96 x 25.5, swaps it to a typical 84 x 40; custom sizes are kept. Switching back restores wall defaults. The preset resets edge choices (undoable); afterwards every edge can still be set to Wall/Finished with its own profile, and cutouts and pricing work as usual. Quotes saved before this existed load as "against walls".

## Waste allowance

Waste is a quote-level, editable **estimated allowance** for cut-offs and breakage, not actual slab yield or nesting. The quote stores `wastePercentOverride` only when it differs from the config default; clearing it (Reset) goes back to the config value, so later changes to the default apply to quotes that haven't overridden it. Allowed range is 0 to 50%. The applied % is also recorded on the saved estimate (`estimate.wastePercent`).

## Dimension and cutout rules

Dimensions are inches. Minimum leg/run depth is 12 in; a U-shape must keep at least a 12 in opening; L/U legs must leave room for the notch. Invalid input is rejected with a message and the drawing/estimate keep the last valid values. Cutouts must stay 1 in inside the outline and 0.5 in apart. If a later dimension change strands a cutout, it is flagged in red and called out above the estimate rather than silently moved.

## Interaction

Click an edge (or use the Edges list) to set Wall/Finished and its profile. Drag round handles to resize; click a dimension label to jump to its field; drag cutouts or nudge with arrow keys (Shift = 1 in, Delete removes). Ctrl/Cmd+Z / Shift+Z undo/redo, Ctrl/Cmd+S saves. Edits autosave; Reset is undoable.

## Known limitations

- Seams, slab yield/nesting, backsplashes, inside-corner radii and sink-specific templates are not modelled.
- L-shape can be mirrored; other orientations/corner configurations (e.g. island shapes) are not supported.
- Quotes are stored in the browser only (per-device) until a backend quote API exists. A cleared browser loses them; the job record remains.
- Pricing rates are edited in code, not in the UI.
- No automated UI/E2E tests; geometry and pricing have unit tests.
