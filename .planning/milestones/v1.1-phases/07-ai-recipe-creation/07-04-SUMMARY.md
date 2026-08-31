---
phase: 07-ai-recipe-creation
plan: 04
subsystem: ui
tags: [react, antd, form, recipe-extraction, confidence-flagging, tanstack-query]

requires:
  - phase: 07-ai-recipe-creation (plan 02)
    provides: "useExtractRecipeFromUrl()/useExtractRecipeFromPhoto() TanStack mutation hooks, RecipeExtractionResponse shared type"
  - phase: 07-ai-recipe-creation (plan 03)
    provides: "IngredientPicker suggestedText prop, IngredientListForm ingredientSuggestions/lowConfidenceFields props + amber row tint"
provides:
  - "AddEditRecipeView: Import from URL popover (URL input + Fetch), Scan Photo popover (Take Photo/Choose from Library), shared applyExtractionResult/applyExtractionFailure prefill/error pipeline"
  - "Central Form onFieldsChange low-confidence-flag clearing, driving amber left-border styling on Recipe Name/Method/Garnish and pass-through tinting on IngredientListForm rows"
affects: []

actuals:
  tokens: 9015
  tasks: 3
  commits: 6

tech-stack:
  added: []
  patterns:
    - "Shared applyExtractionResult(data)/applyExtractionFailure() helpers called identically from the URL-fetch handler and the photo-select handler, so both entry points share one prefill/error/flag code path (no duplicated logic between Task 1 and Task 2)"
    - "Bidirectional path-prefix matching for central low-confidence-flag clearing: a changed field's dot-joined path clears any flag that is equal to it, a descendant of it (parent field changed -> child flag clears, e.g. whole `ingredients` array set via setFieldsValue clears `ingredients.0`), OR an ancestor of it (child field edited -> parent flag clears, e.g. editing `method.0` clears the parent `method` flag) — both directions are needed because Form.List children register full paths distinct from a flagged parent-level path"
    - "data.prefill cast through `unknown` (not directly to Partial<RecipeInput>) since recipeExtractionPrefill's per-ingredient categoryId is optional (D-03's unmatched-category case) while RecipeInput's is required — TS's structural-overlap check rejects the direct cast, `unknown` is the correct escape hatch for a deliberately-incomplete prefill"

key-files:
  created: []
  modified:
    - apps/barback/src/components/views/AddEditRecipeView.tsx
    - apps/barback/src/components/views/AddEditRecipeView.test.tsx
    - apps/barback/src/components/RecipesTab.test.tsx

key-decisions:
  - "Alert uses antd v6's `title` prop (not the plan's literal `message=`) to match this codebase's existing save-failure Alert convention at the same call site — `message` is deprecated in antd v6 in favor of `title` (both render identically; `title ?? message` internally), so this is a no-op stylistic alignment, not a behavior change."
  - "The plan's literal onFieldsChange snippet (ancestor-only flag clearing) doesn't satisfy its own stated 'editing any method step clears it' behavior, since Form.List children register as ['method', 0] rather than ['method'] — added the missing descendant-to-ancestor matching direction (see tech-stack.patterns above) as a Rule 1 bug fix."
  - "[Rule 1 - bug] RecipesTab.test.tsx now transitively imports imageConversion.ts (via AddEditRecipeView's new convertAndRotatePhoto import for Scan Photo), which imports heic2any. heic2any's module top-level calls `new Worker(...)` at import time, which jsdom has no global for — added the same `vi.mock('heic2any', ...)` stub IngredientsTab.test.tsx already uses, since RecipesTab.test.tsx has no fixture that exercises a photo and never needs heic2any's real implementation."
  - "Rebuilt packages/shared's dist/ in this worktree before starting (pre-existing stale-build issue noted by Plan 07-03's summary, not caused by this plan) — dist/recipeExtraction.{js,d.ts} were missing, which silently masked type errors under vitest's esbuild transform (import type erasure) while still being reachable to a real `tsc --noEmit` run."

requirements-completed: [RECIPE-AI-01, RECIPE-AI-02, RECIPE-AI-03, RECIPE-AI-04, RECIPE-AI-05]

coverage:
  - id: D1
    description: "Manual recipe entry is completely unchanged — the full pre-existing AddEditRecipeView.test.tsx suite (9 tests) still passes unmodified"
    requirement: "RECIPE-AI-01"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditRecipeView.test.tsx (pre-existing 9-test suite, unmodified assertions)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Import from URL is a Popover-triggered action on the Add Recipe form (never a Modal); a successful mocked extraction prefills name/ingredients/method and the Fetch button is a no-op on an empty/whitespace URL"
    requirement: "RECIPE-AI-02"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditRecipeView.test.tsx#submitting a successful URL extraction prefills the form and closes the popover"
        status: pass
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditRecipeView.test.tsx#the Fetch button is a no-op when the URL input is empty/whitespace-only"
        status: pass
      - kind: static-check
        ref: 'grep -c "role=\"dialog\"" apps/barback/src/components/views/AddEditRecipeView.tsx == 0'
        status: pass
    human_judgment: false
  - id: D3
    description: "Scan Photo offers Take Photo / Choose from Library via two always-mounted hidden inputs (exactly one capture=environment, never toggled dynamically); a selected photo runs through convertAndRotatePhoto then the photo-extraction mutation and prefills identically to the URL path"
    requirement: "RECIPE-AI-03"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditRecipeView.test.tsx#selecting a photo via the hidden camera input runs it through extraction and prefills the form"
        status: pass
      - kind: static-check
        ref: 'grep -c "capture=\"environment\"" apps/barback/src/components/views/AddEditRecipeView.tsx == 1'
        status: pass
    human_judgment: false
  - id: D4
    description: "Extracted data always prefills the form for review — nothing is ever auto-saved; Save Recipe still submits through the existing, unmodified useCreateRecipe/useUpdateRecipe path; per-field low-confidence flags (amber left border on Recipe Name/Method/Garnish, row tint on IngredientListForm rows) clear the moment the owner edits that field, via one central Form onFieldsChange handler"
    requirement: "RECIPE-AI-04"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditRecipeView.test.tsx#per-field confidence flagging (D-06) (5 tests: name/method/garnish clear-on-edit, ingredients.N row-tint pass-through, multi-flag isolation)"
        status: pass
    human_judgment: false
  - id: D5
    description: "A failed extraction (URL or photo) shows a dismissible 'Couldn't extract recipe' alert with the exact D-07 body copy and leaves the form exactly as it was — no progress lost"
    requirement: "RECIPE-AI-05"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditRecipeView.test.tsx#a failed URL extraction shows a dismissible \"Couldn't extract recipe\" alert without clearing owner-typed fields"
        status: pass
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditRecipeView.test.tsx#a failed mocked photo extraction shows the same \"Couldn't extract recipe\" alert as the URL path"
        status: pass
    human_judgment: false

duration: 45min
completed: 2026-08-26
status: complete
---

# Phase 07 Plan 04: AI Recipe Creation Frontend Wiring Summary

**Wired both extraction entry points (Import from URL popover, Scan Photo camera/library popover) into the existing Add Recipe form, plus a central per-field confidence-flag clear-on-edit mechanism — completing RECIPE-AI-01 through RECIPE-AI-05 and the AI Recipe Creation phase.**

## Performance

- **Duration:** ~45 min
- **Tasks:** 3 (each TDD RED -> GREEN)
- **Files modified:** 3 (0 created)

## Accomplishments

- **Task 1 — Import from URL:** an antd `Popover` (never a Modal, D-02) wrapping a `Recipe URL` input + Fetch button, calling `useExtractRecipeFromUrl().mutateAsync()`. Success prefills the form via `form.setFieldsValue(data.prefill)` and closes the popover; failure shows a dismissible "Couldn't extract recipe" `Alert` with the exact D-07 copy, leaving the form untouched. Import from URL/Scan Photo/Save Recipe all disable while a request is in flight.
- **Task 2 — Scan Photo:** two always-mounted hidden `<input type="file">` elements (exactly one `capture="environment"`, mirroring `IngredientsTab.tsx`'s Android-safe two-input precedent) behind a Take Photo / Choose from Library choice `Popover`. A selected file runs through the existing `convertAndRotatePhoto()` utility then `useExtractRecipeFromPhoto()`, reusing Task 1's `applyExtractionResult`/`applyExtractionFailure` helpers verbatim — zero duplicated prefill/error logic between the two entry points.
- **Task 3 — Per-field confidence flagging:** a single `Form onFieldsChange` handler clears a `lowConfidenceFields` entry the instant the owner edits that field (or a parent/child of it — see key-decisions for the bidirectional-matching bug fix). Drives an amber `2px solid #fbbf24` left border on Recipe Name/Method/Garnish `Form.Item`s, and passes `ingredientSuggestions`/`lowConfidenceFields` through to `IngredientListForm` (Plan 07-03) for per-row amber tinting.
- Confirmed all 5 `RECIPE-AI-*` requirements are satisfied end-to-end: manual entry unchanged, URL import, photo import, always-review-before-save, graceful degradation on extraction failure.

## Task Commits

Each task was committed as an RED -> GREEN pair (`type: tdd` plan):

1. **Task 1: Import from URL** — RED `a756e4f` (`test(07-04): add failing tests for Import from URL`), GREEN `08164a6` (`feat(07-04): Import from URL — button, popover, prefill, error handling`)
2. **Task 2: Scan Photo** — RED `b44e12a` (`test(07-04): add failing tests for Scan Photo`), GREEN `51d00fc` (`feat(07-04): Scan Photo — camera/library capture, shared extraction prefill`)
3. **Task 3: Per-field confidence flagging** — RED `e0366e3` (`test(07-04): add failing tests for per-field confidence flagging (D-06)`), GREEN `842ea2b` (`feat(07-04): per-field confidence flagging — display and central clear-on-edit`)

## Files Created/Modified

- `apps/barback/src/components/views/AddEditRecipeView.tsx` — Import from URL popover, Scan Photo popover + hidden inputs, `applyExtractionResult`/`applyExtractionFailure` shared helpers, central `onFieldsChange` low-confidence-flag clearing, per-field amber borders, `IngredientListForm` prop wiring.
- `apps/barback/src/components/views/AddEditRecipeView.test.tsx` — extended `stubFetch` with `/api/recipes/extract-from-url` and `/api/recipes/extract-from-photo` mocks (plus an `urlExtractionResponse` override for arbitrary `lowConfidenceFields` combinations), heic2any/canvas/Image stubs (mirroring `IngredientsTab.test.tsx`), and 14 new tests across the three tasks.
- `apps/barback/src/components/RecipesTab.test.tsx` — added the same `vi.mock('heic2any', ...)` stub `IngredientsTab.test.tsx` already uses (Rule 1 fix — see Deviations).

## Decisions Made

- **Alert `title` vs `message`:** used antd v6's `title` prop (matching this codebase's existing save-failure `Alert` at the same call site) rather than the plan's literal `message=` — both render identically (`title ?? message` internally, `message` is deprecated), so this is alignment with an established local convention, not a behavior change.
- **Cast through `unknown`:** `form.setFieldsValue(data.prefill as unknown as Partial<RecipeInput>)` — a direct cast to `Partial<RecipeInput>` fails `tsc` (`TS2352: ... may be a mistake because neither type sufficiently overlaps`) since `recipeExtractionPrefill`'s per-ingredient `categoryId` is optional while `RecipeInput`'s is required. The plan's inline comment already documents *why* the cast is deliberate; the `unknown` intermediate is the mechanical fix TS itself suggests for a legitimately non-overlapping cast.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] onFieldsChange's ancestor-only flag clearing didn't satisfy the plan's own "editing any method step clears it" behavior**
- **Found during:** Task 3, writing the RED test for Method flag clearing
- **Issue:** The plan's literal `onFieldsChange` snippet clears a flag `F` only when a changed path `P` satisfies `F === P || F.startsWith(P + '.')` (i.e., `F` is `P` or a descendant of it). This correctly clears `ingredients.0` when the whole `ingredients` array changes via `form.setFieldsValue` (a Task 1/2 extraction success), but a `Form.List` child registers as a full path like `['method', 0]` — distinct from the parent-level flag `'method'`. Editing method step 0 changes path `method.0`, which is neither equal to nor an ancestor of flag `method`, so the flag would never clear — directly contradicting the plan's stated behavior #2 ("editing any method step clears it").
- **Fix:** Added the missing reverse direction — `P.startsWith(F + '.')` — so a flag also clears when the changed path is a *descendant* of the flag (child edited, parent flag clears). Both directions are now checked.
- **Files modified:** `apps/barback/src/components/views/AddEditRecipeView.tsx`
- **Commit:** `842ea2b`

**2. [Rule 1 - Bug] Direct `as Partial<RecipeInput>` cast fails `tsc --noEmit`**
- **Found during:** Task 1, running `tsc -p tsconfig.json --noEmit` after the GREEN implementation
- **Issue:** `recipeExtractionPrefill`'s ingredient shape and `RecipeInput`'s ingredient shape don't structurally overlap enough for TS to allow a direct cast (missing `requiresSpecific`, etc.) — `TS2352`.
- **Fix:** Cast through `unknown` first (`data.prefill as unknown as Partial<RecipeInput>`), which is the standard TS escape hatch for a deliberately non-overlapping, intentional cast — matches what the plan's own inline comment already explains is a deliberate design choice (D-03's unmatched-category case), just needed the mechanically-correct cast syntax.
- **Files modified:** `apps/barback/src/components/views/AddEditRecipeView.tsx`
- **Commit:** `08164a6`

**3. [Rule 1 - Bug] RecipesTab.test.tsx crashes after AddEditRecipeView gains a transitive heic2any import**
- **Found during:** Task 2, running the full `pnpm --filter @my-bar/barback test` regression suite after the Scan Photo GREEN implementation
- **Issue:** `AddEditRecipeView.tsx` now imports `convertAndRotatePhoto` from `imageConversion.ts`, which imports `heic2any`. `heic2any`'s module top-level unconditionally calls `new Worker(...)` at import time (not just call time) — jsdom has no `Worker` global, so `RecipesTab.test.tsx` (which renders `RecipesTab` -> `AddEditRecipeView` but has no existing heic2any mock) crashed with `ReferenceError: Worker is not defined`.
- **Fix:** Added the identical `vi.mock('heic2any', () => ({ default: vi.fn() }))` stub `IngredientsTab.test.tsx` already uses for the same reason. `RecipesTab.test.tsx` has no fixture that exercises a photo, so the real implementation is never needed.
- **Files modified:** `apps/barback/src/components/RecipesTab.test.tsx`
- **Commit:** `51d00fc`

### Test-assertion adjustments (not code deviations)

- Two "Import from URL" acceptance-test assertions were adjusted after discovering antd v6 rendering behavior not anticipated by the plan's literal test wording:
  1. Icon-labeled buttons (`<Button icon={<LinkOutlined />}>Import from URL</Button>`) compute an accessible name of `"link Import from URL"` (the icon's own `aria-label` contributes to the button's accname), not the bare label text — matching the existing codebase precedent (`fillBaseRecipe`'s `/Add Ingredient/` regex). Adjusted new tests to use regex matchers (`/Import from URL/`, `/Scan Photo/`) instead of exact strings.
  2. antd's `Popover` freezes its popup content's last-rendered DOM while closed (no `destroyOnHidden`) rather than unmounting or hiding it via a jsdom-visible CSS state — so "popover closed" and "urlValue cleared" needed to be asserted via the trigger button's `ant-popover-open` class and a reopen-then-read pattern, respectively, rather than `not.toBeInTheDocument()`/`not.toBeVisible()`.
- Alert's dismiss button's accessible name is the antd-generated `"close"` (lowercase, from the icon's own aria-label), not `"Close"` — adjusted the test's query string to match.
- The plan's Task 1 "disables ... while extraction is in flight" test originally asserted the (not-yet-existing) Scan Photo button was also disabled — moved that specific assertion to Task 2's own parallel test once the Scan Photo button existed, since Task 1 alone can't exercise a button Task 2 introduces.

None of these required any production-code behavior change beyond the three Rule 1 fixes above — they are purely test-authoring corrections against real antd v6/jsdom behavior discovered while running the RED cycle.

## Known Stubs

None — all three tasks are complete, real implementations wired to the real `useExtractRecipeFromUrl`/`useExtractRecipeFromPhoto` hooks and the real `IngredientListForm` props from Plan 07-03. No mock data, no placeholder UI shipped.

## Threat Flags

None — this plan is pure client-side UI wiring (Popover/state/form handlers) consuming already-existing, already-reviewed server endpoints (Plan 07-01/07-02) and already-reviewed component props (Plan 07-03). No new network endpoints, no new trust-boundary crossings, no new data persistence introduced here.

## Documentation Note (not a code deviation)

`.planning/REQUIREMENTS.md` does not currently list `RECIPE-AI-01` through `RECIPE-AI-05` as checkable items (its "AI Recipe Creation" section appears to predate the phase's D-01..D-09 replan documented in `07-CONTEXT.md`/`STATE.md`'s Roadmap Evolution log, which replaced the original standalone-MCP-server concept with this in-app extraction flow). Per this plan's explicit scope (parallel worktree executor; STATE.md/ROADMAP.md updates owned by the orchestrator), REQUIREMENTS.md was left untouched — flagging here so the phase-completion/transition step can reconcile the requirement IDs this plan's frontmatter and this SUMMARY both use.

## Issues Encountered

- **Pre-existing worktree build gap (not a regression):** `packages/shared/dist/` was entirely absent in this worktree at the start of execution (same issue Plan 07-03's summary documented for its own worktree) — rebuilt via `pnpm --filter @my-bar/shared build` before writing any test, which is what surfaced the stale `recipeExtraction.{js,d.ts}` files as missing rather than merely outdated. Not caused by this plan; fixed as a precondition for being able to run `tsc --noEmit` and vitest meaningfully.

## User Setup Required

None — reuses the existing `ANTHROPIC_API_KEY` server-side env var and the extraction endpoints/hooks Plans 07-01/07-02 already wired.

## Next Phase Readiness

- Phase 07 (AI Recipe Creation) is functionally complete end-to-end from the Barback UI: manual entry (unchanged), URL import, photo import, always-review-before-save, and graceful degradation on any extraction failure.
- Manual-only verifications remain open per `07-VALIDATION.md`: real iPad Safari camera-capture UX, and visual amber-flag legibility on an actual device — both explicitly out of this plan's automated scope, tracked for end-of-phase UAT.
- `.planning/REQUIREMENTS.md`'s RECIPE-AI-01..05 entries need reconciliation (see Documentation Note above) before/during phase transition.

---
*Phase: 07-ai-recipe-creation*
*Completed: 2026-08-26*

## Self-Check: PASSED

- FOUND: apps/barback/src/components/views/AddEditRecipeView.tsx
- FOUND: apps/barback/src/components/views/AddEditRecipeView.test.tsx
- FOUND: apps/barback/src/components/RecipesTab.test.tsx
- FOUND commit a756e4f (test(07-04): add failing tests for Import from URL)
- FOUND commit 08164a6 (feat(07-04): Import from URL — button, popover, prefill, error handling)
- FOUND commit b44e12a (test(07-04): add failing tests for Scan Photo)
- FOUND commit 51d00fc (feat(07-04): Scan Photo — camera/library capture, shared extraction prefill)
- FOUND commit e0366e3 (test(07-04): add failing tests for per-field confidence flagging (D-06))
- FOUND commit 842ea2b (feat(07-04): per-field confidence flagging — display and central clear-on-edit)

## Verification Notes

- `pnpm --filter @my-bar/barback test AddEditRecipeView.test.tsx` — 23/23 pass (9 pre-existing + 14 new across 3 tasks).
- `pnpm --filter @my-bar/barback test` (full suite) — 221/221 pass, 0 failed test files.
- `cd apps/barback && npx tsc -p tsconfig.json --noEmit` — clean, no errors.
- `pnpm --filter @my-bar/barback build` — clean production build (includes `tsc --noEmit` + `vite build`).
- `grep -c 'role="dialog"' apps/barback/src/components/views/AddEditRecipeView.tsx` — `0` (URL entry is a Popover, never a Modal, D-02).
- `grep -c 'capture="environment"' apps/barback/src/components/views/AddEditRecipeView.tsx` — `1` (exactly one camera-capture input, never toggled dynamically).
