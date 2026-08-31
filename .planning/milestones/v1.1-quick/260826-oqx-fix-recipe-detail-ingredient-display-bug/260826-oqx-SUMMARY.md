---
phase: quick
plan: 260826-oqx
subsystem: ui
tags: [react, patron, barback, recipe-display]

# Dependency graph
requires:
  - phase: 02-recipes-makeable-engine
    provides: "GET /api/recipes/:id loadRecipe response returning both categoryName and ingredientName per line"
provides:
  - "Patron RecipeDetail and RecipeCard show the specific ingredient name for a locked recipe-ingredient line, matching Bartender's existing behavior"
  - "Barback RecipeDetailView's per-line ingredient text shows the specific ingredient name for a locked line, matching its own yellow-substitution caption's existing behavior"
affects: [patron, barback]

# Actuals (#2632)
actuals:
  tokens: 3167
  tasks: 2
  commits: 4

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Locked-ingredient-line display rule: `requiresSpecific && ingredientName ? ingredientName : categoryName`, applied consistently across every recipe-ingredient render site in the app"

key-files:
  created:
    - apps/patron/src/components/RecipeCard.test.tsx
  modified:
    - apps/patron/src/components/RecipeDetail.tsx
    - apps/patron/src/components/RecipeCard.tsx
    - apps/patron/src/components/RecipeDetail.test.tsx
    - apps/barback/src/components/views/RecipeDetailView.tsx
    - apps/barback/src/components/views/RecipeDetailView.test.tsx

key-decisions:
  - "No backend/schema changes — the API (loadRecipe) already returned both categoryName and ingredientName per line; this was purely a frontend read-site fix"
  - "apps/bartender's three ingredient-line render sites were confirmed already correct (`ing.ingredientName ?? ing.categoryName`) and left unchanged, per the plan's scope note"

patterns-established:
  - "Locked-ingredient-line display rule (requiresSpecific && ingredientName ? ingredientName : categoryName) now applied uniformly across Patron RecipeDetail/RecipeCard and Barback RecipeDetailView, matching the pattern already used by Bartender's three render sites and Barback's own yellow-substitution caption"

requirements-completed: [MATCH-05, PATR-02, BARBACK-02]

coverage:
  - id: D1
    description: "Patron RecipeDetail's Ingredients list shows the specific ingredient name for a locked line (requiresSpecific=true, non-null ingredientName), falling back to categoryName otherwise"
    requirement: "PATR-02"
    verification:
      - kind: unit
        ref: "apps/patron/src/components/RecipeDetail.test.tsx#renders the specific ingredientName for a locked ingredient line (requiresSpecific=true)"
        status: pass
      - kind: unit
        ref: "apps/patron/src/components/RecipeDetail.test.tsx#renders the categoryName for a substitutable line (requiresSpecific=false) even with a non-null ingredientName"
        status: pass
      - kind: unit
        ref: 'apps/patron/src/components/RecipeDetail.test.tsx#renders the categoryName (never "undefined") for a locked line with a null ingredientName'
        status: pass
    human_judgment: false
  - id: D2
    description: "Patron RecipeCard's comma-joined ingredient summary applies the identical locked-vs-category rule per line"
    requirement: "PATR-02"
    verification:
      - kind: unit
        ref: "apps/patron/src/components/RecipeCard.test.tsx#renders comma-joined categoryNames for plain-category lines (requiresSpecific=false)"
        status: pass
      - kind: unit
        ref: "apps/patron/src/components/RecipeCard.test.tsx#renders a mixed joined string: the specific name for a locked line, categoryName for a plain-category line"
        status: pass
    human_judgment: false
  - id: D3
    description: "Barback RecipeDetailView's per-line quantity/unit-prefixed ingredient text applies the same locked-vs-category rule"
    requirement: "BARBACK-02"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/views/RecipeDetailView.test.tsx#shows the specific ingredient name for the locked line and category names for plain-category lines"
        status: pass
      - kind: unit
        ref: 'apps/barback/src/components/views/RecipeDetailView.test.tsx#falls back to the category name when requiresSpecific=false, even with a non-null ingredientName'
        status: pass
      - kind: unit
        ref: 'apps/barback/src/components/views/RecipeDetailView.test.tsx#falls back to the category name (never "undefined") when ingredientName is null, even with requiresSpecific=true'
        status: pass
    human_judgment: false

duration: 6min
completed: 2026-08-26
status: complete
---

# Quick Task 260826-oqx: Fix Recipe Detail Ingredient Display Bug Summary

**Patron's RecipeDetail/RecipeCard and Barback's RecipeDetailView now show the specific ingredient name (e.g. "Buffalo Trace Bourbon") for a locked recipe-ingredient line instead of always collapsing it to the category name (e.g. "Whiskey") — a pure frontend fix consuming fields the API already returned.**

## Performance

- **Duration:** 6 min
- **Started:** 2026-08-26T22:56:13Z
- **Completed:** 2026-08-26T23:01:57Z
- **Tasks:** 2
- **Files modified:** 6 (5 modified, 1 created)

## Accomplishments
- Patron's RecipeDetail Ingredients list and RecipeCard's comma-joined summary both substitute the specific `ingredientName` for a line where `requiresSpecific === true && ingredientName != null`, falling back to `categoryName` otherwise
- Barback's RecipeDetailView Ingredients list applies the identical rule to its `${quantity} ${unit} ${name}` per-line text, now matching its own already-correct yellow-substitution caption
- Confirmed `apps/bartender`'s three ingredient-line render sites were already correct and needed no change (scope note honored exactly)
- Added TDD test coverage (RED then GREEN, per task) for locked-shown, unlocked-falls-back, and null-name-falls-back cases in all three affected components

## Task Commits

Each task followed a RED → GREEN TDD cycle, committed atomically:

1. **Task 1: Fix Patron ingredient-name display (RecipeDetail + RecipeCard)**
   - `9d27dbd` (test) - add failing tests for locked-ingredient-name display in Patron
   - `0992af4` (feat) - show specific ingredient name for locked lines in Patron
2. **Task 2: Fix Barback RecipeDetailView ingredient-name display**
   - `1d77384` (test) - add failing tests for locked-ingredient-name display in Barback
   - `283b467` (feat) - show specific ingredient name for locked lines in Barback

**Plan metadata:** committed separately per `<final_commit>` protocol.

## Files Created/Modified
- `apps/patron/src/components/RecipeDetail.tsx` - Ingredients `<li>` now applies the locked-vs-category ternary; comment updated
- `apps/patron/src/components/RecipeCard.tsx` - comma-joined ingredient summary applies the same ternary per line before joining
- `apps/patron/src/components/RecipeDetail.test.tsx` - 3 new tests (locked-shown, unlocked-fallback, null-name-fallback)
- `apps/patron/src/components/RecipeCard.test.tsx` - new file, 2 tests (plain-category join, mixed locked/plain-category join)
- `apps/barback/src/components/views/RecipeDetailView.tsx` - `List.Item` name portion applies the same ternary
- `apps/barback/src/components/views/RecipeDetailView.test.tsx` - 3 new tests (locked-shown, unlocked-fallback, null-name-fallback)

## Decisions Made
- No backend/schema changes made — `loadRecipe` in `apps/server/src/routes/recipes.ts` already returns both `categoryName` and `ingredientName` per line; this was purely a frontend consumption fix.
- `apps/bartender`'s three ingredient-line render sites (`RecipesTab.tsx`, `OrdersTab.tsx`, `RecipeOrOrderDetail.tsx`) already read `ing.ingredientName ?? ing.categoryName` and were confirmed correct — intentionally left unchanged.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- No blockers. Both `apps/patron` and `apps/barback` full test suites pass (72/72 and 234/234 respectively) with no regressions, and both `tsc --noEmit` + `vite build` are clean.
- Manual verification (deferred, non-blocking per the plan): open a recipe with a locked specific-ingredient line on the Patron detail screen, the Patron browse card, and the Barback detail screen to visually confirm the specific bottle name now renders.

---
*Phase: quick*
*Completed: 2026-08-26*

## Self-Check: PASSED

All 7 claimed files found on disk (6 source/test files + this SUMMARY.md). All 4 task commits (9d27dbd, 0992af4, 1d77384, 283b467) verified present in `git log`.
