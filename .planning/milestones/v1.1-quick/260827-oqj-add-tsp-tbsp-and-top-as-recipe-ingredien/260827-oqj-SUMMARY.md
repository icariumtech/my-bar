---
phase: quick
plan: 260827-oqj
subsystem: recipes
tags: [zod, recipe-extraction, antd, ai-extraction, forms]

# Dependency graph
requires:
  - phase: 07 (AI Recipe Creation)
    provides: recipeExtractionIngredient/extractedRecipeIngredient schemas, buildRecipeExtractionPrompt, mapExtractionToPrefill, UnitDropdown manual-entry component
provides:
  - tsp, tbsp, top as valid recipe ingredient units across recipe.ts's recipeIngredientInput, recipeExtraction.ts's two unit enum copies, and UnitDropdown.tsx
  - Extraction prompt guidance documenting tsp/tbsp as exact units and "top" as always pairing with quantity "1"
affects: [recipe-form, recipe-extraction, ai-recipe-creation]

# Actuals (#2632)
actuals:
  tokens: 2700
  tasks: 2
  commits: 2

tech-stack:
  added: []
  patterns: []

key-files:
  created: []
  modified:
    - packages/shared/src/recipe.ts
    - packages/shared/src/recipeExtraction.ts
    - apps/barback/src/components/UnitDropdown.tsx
    - apps/barback/src/components/views/AddEditRecipeView.test.tsx
    - apps/server/src/routes/recipes.ts
    - apps/server/src/routes/recipes.test.ts

key-decisions:
  - "Kept recipeExtraction.ts's two hard-coded unit enum literals in sync by hand (no shared constant introduced) — matches the plan's explicit instruction to avoid over-engineering for three coordinated literal edits."
  - "No code change needed for 'top'+quantity-'1' round-tripping — mapExtractionToPrefill already passes ing.quantity/ing.unit through verbatim (presence-based matching, never parsed), so this was purely a prompt-guidance + enum-widening change."

patterns-established: []

requirements-completed: [RECIPE-AI-01, RECIPE-AI-02, RECIPE-AI-04]

coverage:
  - id: D1
    description: "tsp/tbsp/top added to recipe.ts's recipeIngredientInput.unit enum, both recipeExtraction.ts enum copies, and UnitDropdown.tsx's UNIT_OPTIONS — all four kept in sync"
    requirement: "RECIPE-AI-01"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditRecipeView.test.tsx#submits tsp as its real value, and tbsp/top are present as selectable UnitDropdown options"
        status: pass
      - kind: integration
        ref: "apps/server/src/routes/recipes.test.ts#treats a \"tsp\" ingredient line as exact, not inexact — lowConfidenceFields omits ingredients.0.unit"
        status: pass
    human_judgment: false
  - id: D2
    description: "Claude extraction prompt lists all 9 units, documents tsp/tbsp as exact (no unitIsInexactMapping), and documents top as always pairing with quantity \"1\""
    requirement: "RECIPE-AI-02"
    verification:
      - kind: unit
        ref: "apps/server/src/routes/recipes.test.ts#lists tsp, tbsp, top as allowed units and ties \"top\" to quantity \"1\""
        status: pass
      - kind: integration
        ref: "apps/server/src/routes/recipes.test.ts#round-trips a \"top\" ingredient line through mapExtractionToPrefill with quantity \"1\" preserved"
        status: pass
    human_judgment: false
  - id: D3
    description: "A genuinely different source unit (e.g. \"1/4 cup\") still maps to the closest allowed unit with unitIsInexactMapping true — unchanged pre-existing behavior, not modified by this plan"
    verification: []
    human_judgment: false

duration: 6min
completed: 2026-08-27
status: complete
---

# Quick Task 260827-oqj: Add tsp/tbsp/top as Recipe Ingredient Units Summary

**Added `tsp`, `tbsp`, `top` as first-class recipe ingredient units end-to-end — Zod schema (recipe.ts + both recipeExtraction.ts enum copies), Barback's UnitDropdown, and Claude's recipe-extraction prompt, with `top` always guided to pair with quantity `"1"`.**

## Performance

- **Duration:** 6 min
- **Started:** 2026-08-27T17:54:06-05:00 (plan commit)
- **Completed:** 2026-08-27T17:57:58-05:00 (Task 2 commit)
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments
- `tsp`, `tbsp`, `top` are now valid units in `recipe.ts`'s `recipeIngredientInput.unit`, both `recipeExtraction.ts` enum copies (`recipeExtractionIngredient.unit`, `extractedRecipeIngredient.unit`), and `UnitDropdown.tsx`'s `UNIT_OPTIONS` — all four kept in sync
- A manually-entered recipe ingredient line can now use `tsp` and save successfully end-to-end (proven by a new test selecting `tsp` in the dropdown and asserting the submitted POST body); `tbsp`/`top` confirmed present and clickable in the same dropdown
- Claude's extraction prompt now lists all 9 allowed units, documents `tsp`/`tbsp` as exact first-class units that no longer trigger `unitIsInexactMapping`, and instructs `top` lines to always carry quantity exactly `"1"`
- Confirmed (via existing `mapExtractionToPrefill` logic, unchanged) that `quantity`/`unit` pass through verbatim from extraction to prefill — no numeric parsing anywhere, so `top`+`"1"` round-trips correctly with zero mapping-layer code changes

## Task Commits

Each task was committed atomically:

1. **Task 1: End-to-end — tsp/tbsp/top accepted by schema and selectable in the manual recipe form** - `7659d85` (feat)
2. **Task 2: Extraction prompt guidance for tsp/tbsp/top, and mapping tests** - `770acff` (feat)

**Plan metadata:** (this commit, docs: complete plan)

## Files Created/Modified
- `packages/shared/src/recipe.ts` - Extended `recipeIngredientInput.unit` enum to include tsp, tbsp, top
- `packages/shared/src/recipeExtraction.ts` - Extended both `recipeExtractionIngredient.unit` and `extractedRecipeIngredient.unit` enum copies to match
- `apps/barback/src/components/UnitDropdown.tsx` - Extended `UNIT_OPTIONS` to offer tsp, tbsp, top
- `apps/barback/src/components/views/AddEditRecipeView.test.tsx` - New test: tsp selects/submits end-to-end, tbsp/top present as options
- `apps/server/src/routes/recipes.ts` - `buildRecipeExtractionPrompt`'s allowed-unit clause extended to 9 units; tsp/tbsp documented as exact; top documented as always pairing with quantity "1"
- `apps/server/src/routes/recipes.test.ts` - New prompt-content test; new tsp-exact-unit extraction test; new top+quantity-1 round-trip extraction test

## Decisions Made
- Kept `recipeExtraction.ts`'s two hard-coded unit enum literals in sync by hand rather than introducing a shared constant — matches the plan's explicit "no over-engineering for three coordinated literal edits" instruction.
- No mapping-layer code change was needed for `top`'s quantity-"1" round-trip: `mapExtractionToPrefill` already passes `ing.quantity`/`ing.unit` through verbatim (quantity is a free-text Zod string, never parsed numerically, and `computeMakeable` never reads quantity/unit — presence-based matching only). This plan was purely additive: three new enum literals in three enum copies, one dropdown option array, and prompt-text guidance.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- `apps/barback`'s test run initially failed with `Failed to resolve import "@my-bar/shared"` because `packages/shared`'s compiled `dist/` hadn't picked up the new enum values yet. Rebuilt `@my-bar/shared` (`pnpm --filter @my-bar/shared build`) before re-running tests — not a plan deviation, just a required build step in this monorepo's workspace-linking setup.
- `apps/server`'s full test suite (`pnpm --filter @my-bar/server test`) shows 2 pre-existing failures in `staticBundleFreshness.test.ts` (asserts `apps/bartender/dist`/`apps/barback/dist`/`apps/patron/dist` mtimes are fresher than certain source files) — these fail identically on the pre-change commit (verified via `git stash`) because this fresh worktree has no built frontend `dist/` bundles at all. Unrelated to this plan's scope; `apps/server/src/routes/recipes.test.ts` itself passes 60/60 and the full suite is otherwise 234/236 green.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- `tsp`, `tbsp`, `top` are fully wired end-to-end (manual entry + AI extraction) with no outstanding follow-up work.
- `RecipeDetailView.tsx` (Barback) and `RecipeOrOrderDetail.tsx` (Bartender) were intentionally left unmodified per the plan — both already render `${quantity} ${unit} ${name}`, so a `top` line displays as "1 top Prosecco" with no special-casing needed.
- No blockers or concerns.

---
*Phase: quick*
*Completed: 2026-08-27*

## Self-Check: PASSED

All 6 modified source/test files and the SUMMARY.md itself confirmed present on disk. Both task commits (`7659d85`, `770acff`) confirmed present in git log.
