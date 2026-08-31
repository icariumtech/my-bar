# Milestones

## v1.1 AI Vision & Deploy (Shipped: 2026-08-31)

**Phases completed:** 4 phases, 15 plans, 27 tasks

**Key accomplishments:**

- Multi-stage Dockerfile + compose.yml packaging the full my-bar monorepo (Fastify server + Patron/Bartender/Barback Vite SPAs) into one node:22-slim image, with a unit-tested GET /health endpoint driving compose's healthcheck.
- Full setup/update/troubleshooting README plus a two-job GitHub Actions workflow (test → build-and-push) that publishes ghcr.io/icariumtech/my-bar:latest on push to main, gated on tests passing and never publishing from pull requests.
- convertAndRotatePhoto normalizes any picked photo (HEIC or not, any EXIF orientation 1/3/6/8) into an upright base64 JPEG via heic2any + piexifjs + canvas rotation, and useRecognizeBottle wraps POST /api/bottles/recognize as an ephemeral (no-cache) TanStack mutation.
- ScanBottleView full-screen photo-review step, AI-prefill/confidence/error-fallback props on AddEditIngredientView, and a Scan Bottle entry-point button in SearchFilterBar — all three proven in isolation via TDD, ready for Plan 06-04 to wire together with real state
- IngredientsTab now owns a full list/scan-preview/add state machine wiring the hidden file input, convertAndRotatePhoto, useRecognizeBottle, ScanBottleView, and AddEditIngredientView's AI-prefill props — closing the phase's vertical slice from tap-to-scan through prefilled-form-save or graceful manual-entry fallback.
- SSRF-safe `POST /api/recipes/extract-from-url` — native fetch + `@mozilla/readability`/`jsdom` HTML-to-text + Claude structured extraction (`messages.create()`/`zodOutputFormat`) returning a per-field-confidence prefill, integration-tested end-to-end with a mocked Anthropic client.
- Added `POST /api/recipes/extract-from-photo` (reusing Plan 07-01's extraction/mapping/prompt functions unchanged, with an image content block) and typed `useExtractRecipeFromUrl()`/`useExtractRecipeFromPhoto()` TanStack mutation hooks for Plan 07-04's UI to call directly.
- Mirrored CategoryPicker's `suggestedText` fix onto the composite `IngredientPicker`, and taught `IngredientListForm` to pass per-row suggestions through plus tint flagged rows amber — both purely additive, read-only-from-props, ready for Plan 07-04 to wire up.
- Wired both extraction entry points (Import from URL popover, Scan Photo camera/library popover) into the existing Add Recipe form, plus a central per-field confidence-flag clear-on-edit mechanism — completing RECIPE-AI-01 through RECIPE-AI-05 and the AI Recipe Creation phase.

---

## v1.0 MVP (Shipped: 2026-08-19)

**Phases completed:** 5 phases, 31 plans, 69 tasks

**Key accomplishments:**

- pnpm monorepo (Fastify + Drizzle/better-sqlite3 + React 19/Vite/antd) proving one live read path — the Barback screen renders a seeded SQLite ingredient row, joined to its category, surviving a server restart, with FK enforcement locked under 4 passing Vitest tests.
- POST /api/ingredients and POST/GET /api/categories under shared-Zod validation, plus the antd AddEditIngredientForm — closing INV-01 by letting the owner add a real bottle (with inline category creation) from their phone and see it persist, in stock by default.
- PATCH /api/ingredients/:id/stock under a narrow stockPatch Zod contract, plus the swipeable IngredientRow — swipe left/right flips the row instantly with a 3000ms deferred commit and a no-network-request Undo, closing INV-03 with the exact gesture and safety model D-08/D-10 specify.
- PATCH /api/ingredients/:id and PATCH/DELETE /api/categories/:id under narrow validated contracts, plus an edit-capable AddEditIngredientForm and a new CategoryManager component — closing INV-02 and D-03 by letting the owner edit any bottle and fully curate the category list from their phone, with an in-use category delete that refuses with an accurate count rather than orphaning ingredients.
- In-memory name/category search with useMemo, antd category filter chips, and the full loading/error/empty/filtered-empty state set — closing INV-04 and INV-05 with zero additional network requests and 48px tap targets throughout.
- Extracted `swipeVisuals.ts` (unit-tested reveal-color/out-of-stock-surface derivation) and redesigned `IngredientRow.tsx`'s swipe state machine so a released swipe holds at a fixed revealed position with Undo inside the colored reveal area, committing only when the grace period elapses.
- Server-side category-based makeable computation (RED/GREEN TDD) with real GET/POST /api/recipes backed by a pushed dev-DB schema
- PATCH/DELETE /api/recipes/:id with an atomic ingredients-replace transaction, plus D-21's category delete-guard extended to count recipe references alongside ingredients
- Full glassware CRUD API (GET/POST/PATCH/DELETE /api/glassware) mirroring the categories delete-guard pattern exactly, gated by recipe-usage counts (D-17/D-22)
- Owner-facing add/rename/delete UI for the curated glassware list, structurally mirroring CategoryManager.tsx, wired into the Barback header
- Searchable recipe list with server-computed makeable badges and confirmed delete, plus the four reusable form sub-components 02-06's RecipeForm will assemble
- Create/edit recipe modal assembling every 02-05 sub-component, a detail view rendering MATCH-02's exact missing-category sentence, and a "Recipes" header entry point in App.tsx completing the full add/edit/view/delete loop
- Fixed UnitDropdown/GlasswareSelector's broken Form.Item value/onChange forwarding (100% recipe-save failure) and wired apiFetch's real server error message through to RecipeForm's Alert, backed by Barback's first RTL/jsdom regression tests.
- Fixed the one outlier against the codebase's own established cross-entity-invalidation pattern: `useToggleStock`/`useUpdateIngredient` now invalidate `['recipes']` in `onSettled`, so the Recipes list/detail's makeable badge updates live after a Barback stock change instead of requiring a manual page reload.
- Extended computeMakeable() from a boolean to a per-line green/yellow/red tri-state with recipe-level worst-of-all-lines rollup, backed by a new nullable `recipeIngredients.ingredientId` FK, and migrated every Barback consumer of the old boolean field atomically in the same plan.
- Rebuilt Barback's top-level navigation from header buttons opening stacked modals to a persistent bottom tab bar (Ingredients/Recipes/Settings) built on antd `Segmented`, with `App.tsx` reduced to a single `activeTab` state and each tab owning its own local add/edit/detail view state.
- Built the phase's first complete full-screen add/edit vertical slice: `CategoryPicker` (antd `AutoComplete`-with-inline-create, replacing the static `Select` + popup pattern) and `AddEditIngredientView` (full-screen replacement for the `AddEditIngredientForm` Modal), wired into `IngredientsTab`.
- Converted Barback's Settings-tab Categories and Glassware sub-pages from Modal-wrapped to full-screen views with a back button (D-24/D-26), with zero change to their existing inline add/rename/delete logic.
- A single antd AutoComplete field that searches both existing categories and existing specific ingredients, surfaces the "must be this specific ingredient" lock checkbox (D-28/D-30), and supports creating a brand-new ingredient inline (name + required category + in-stock switch) without leaving the recipe form (D-29).
- Converted the recipe add/edit form to a genuine full-screen view (AddEditRecipeView, replacing RecipeForm's Modal), wired the combined IngredientPicker into every ingredient-line row, and added a new GlasswarePicker — completing D-27's autocomplete-with-inline-create pattern across all three of its target locations (category, recipe-ingredient, glassware) and closing MATCH-05's remaining UI wiring (the recipe form is the only place `requiresSpecific`/`ingredientId` are actually set).
- Converted RecipeDetailView from a Modal to a full-screen view (D-26) and added the per-line tri-state status dots and yellow-state hint copy that plan 02.1-01 deliberately deferred — closing out both MATCH-05's remaining UI surface and BARBACK-02 as the phase's final plan.
- Tag/description data model (D-33/D-34/D-40) + GET /api/tags + extended recipes API, live DB push, and a new apps/patron workspace serving a real recipe grid at /patron/ with D-42-collapsed makeable badges
- Left-side D-34 icon rail with live D-36 tag submenus and D-37 single-filter-replace logic, composed into a RecipeBrowse container that owns all UI-SPEC loading/error/empty states; App.tsx reduced to a one-line mount
- Barback recipe form gains a description textarea and a grouped, no-inline-create TagPicker (antd Select multi-select) so recipes created/edited from Barback can carry the tag/description data 03-01's API already accepts
- Full-screen RecipeDetail view (placeholder hero, full tags, category-only ingredients, conditional missing-ingredients/description sections) reachable by tapping any RecipeBrowse card, backed by an independent useRecipeDetail(recipeId) query so 03-05's live-sync invalidation reaches it — closes PATR-02/PATR-04 and the phase's guest-facing browse loop
- Socket.IO hub on Fastify broadcasting inventory:changed/recipe:updated after ingredient/recipe writes, and a Patron client that invalidates its TanStack Query cache on those events plus an explicit resync on every connect/reconnect — closes SYNC-01
- New `orders` table + POST/GET /api/orders with server-side makeable re-validation, a Socket.IO `orders:created` broadcast, a new `apps/bartender` Vite/React/antd app with a live-updating Orders queue, and Patron's Order button + "who's this for" prompt — the phase's riskiest cross-app integration proven end-to-end before any further Bartender UI is built.
- Real two-tab Bartender shell (BottomTabBar + RecipesTab) with full tri-state MakeableStatusBadge, a name+tag AND/OR RecipeSearchFilter, and the shared RecipeOrOrderDetail view with a conditional Done button — BART-01/BART-05/BART-06's complete lookup surface.
- Two idempotent PATCH routes (`/api/orders/:id/start`, `/api/orders/:id/done`) close BART-03's new -> in_progress -> done lifecycle, both broadcasting a real `orders:updated` Socket.IO event for the first time, plus a D-60 5-minute inclusive retention window on `GET /api/orders` so a just-completed order briefly stays visible instead of vanishing instantly or accumulating forever.
- Orders tab batching (`batchOrders()` groups identical pending orders by recipe+status), tap-to-open auto-advance to `in_progress`, and a batch-clearing Done button — the phase's final "receive, fulfill, clear" bartender workflow, closing BART-02/03/04's remaining UI surface.
- Patron requests fullscreen and a screen wake-lock once on load and auto-returns to the browse grid after 90 seconds of zero touch/mouse/key activity, via three new hooks (useKioskInactivity, useFullscreen, useWakeLock) unit-tested against fake timers and mocked browser APIs.

---
