---
phase: quick
plan: 260826-uw4
subsystem: ai-recipe-creation
tags: [zod, fastify, react, antd, recipe-extraction, structured-outputs]

requires:
  - phase: 07-ai-recipe-creation
    provides: Claude structured-extraction pipeline (recipeExtraction schema, buildRecipeExtractionPrompt, mapExtractionToPrefill, IngredientListForm/AddEditRecipeView wiring)
  - phase: quick-260826-ord
    provides: the "Not in inventory" badge and full-screen Add Ingredient flow this plan extends into a second, independent trigger branch
provides:
  - Per-line specific-ingredient-name signal (ingredientName) in Claude's raw extraction output, distinct from the category guess
  - Server-side exact-match ingredient resolution (findIngredientMatch, mirroring findCategoryMatch) wired into mapExtractionToPrefill and all three extraction routes
  - "Not in inventory" badge now fires independently from a category miss OR a specific-ingredient miss
  - Full-row amber low-confidence tint replaced with a small "Low confidence" Tag
affects: [ai-recipe-creation, barback-recipe-form, recipe-extraction-routes]

actuals:
  tokens: 9735
  tasks: 5
  commits: 6

tech-stack:
  added: []
  patterns:
    - "Two independently-computed boolean branches (categoryUnmatched/ingredientUnmatched) feeding one shared badge Tag, rather than one combined condition — keeps each branch separately testable"
    - "A matched specific-ingredient's own categoryId/categoryName take priority over the separate category-guess match when building a prefill row"

key-files:
  created: []
  modified:
    - packages/shared/src/recipeExtraction.ts
    - apps/server/src/routes/bottles.ts
    - apps/server/src/routes/bottles.test.ts
    - apps/server/src/routes/recipes.ts
    - apps/server/src/routes/recipes.test.ts
    - apps/barback/src/components/IngredientListForm.tsx
    - apps/barback/src/components/IngredientListForm.test.tsx
    - apps/barback/src/components/views/AddEditRecipeView.tsx
    - apps/barback/src/components/views/AddEditRecipeView.test.tsx

key-decisions:
  - "ingredientName matching searches ALL existing ingredients (not scoped to the line's matched category), via a new findIngredientMatch in bottles.ts mirroring findCategoryMatch's exact-match-only semantics"
  - "A matched ingredient's own categoryId/categoryName override the separate category-guess match when building the prefill row, since the specific-ingredient match is more authoritative"
  - "requiresSpecific is only ever set to true (never emitted false) on an extraction match, so IngredientPicker's existing ?? false fallback governs unmatched rows unchanged"
  - "IngredientPicker's pre-seeded search text prefers suggestedIngredientName over suggestedCategoryName when nothing is committed yet; onRequestCreateIngredient's category-suggestion argument stays suggestedCategoryName specifically"
  - "Low confidence indicator uses antd's gold Tag (visually distinct from the Not in inventory badge's blue), replacing the full-row amber backgroundColor tint entirely from source"

requirements-completed: [RECIPE-AI-02, RECIPE-AI-03, RECIPE-AI-04]

coverage:
  - id: D1
    description: "recipeExtractionIngredient/extractedRecipeIngredient schema carries a per-line specific-ingredient-name signal end to end"
    requirement: "RECIPE-AI-02"
    verification:
      - kind: unit
        ref: "pnpm --filter @my-bar/shared build (tsc typecheck)"
        status: pass
    human_judgment: false
  - id: D2
    description: "findIngredientMatch resolves a specific-product guess against real inventory, exact/case-insensitive/trimmed only"
    requirement: "RECIPE-AI-03"
    verification:
      - kind: unit
        ref: "apps/server/src/routes/bottles.test.ts#describe('findIngredientMatch')"
        status: pass
    human_judgment: false
  - id: D3
    description: "mapExtractionToPrefill resolves ingredientId/requiresSpecific/suggestedIngredientName for matched, unmatched, and generic lines across all three extraction routes"
    requirement: "RECIPE-AI-04"
    verification:
      - kind: integration
        ref: "apps/server/src/routes/recipes.test.ts#describe('POST /api/recipes/extract-from-url') new ingredientName tests"
        status: pass
    human_judgment: false
  - id: D4
    description: "\"Not in inventory\" badge fires from a category miss OR an ingredient-name miss independently, and clears correctly on resolution"
    requirement: "RECIPE-AI-04"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/IngredientListForm.test.tsx#describe('ingredientSuggestions / lowConfidenceFields')"
        status: pass
      - kind: integration
        ref: "apps/barback/src/components/views/AddEditRecipeView.test.tsx#'flags an unmatched specific ingredient name as \"Not in inventory\" even when its category matched'"
        status: pass
    human_judgment: false
  - id: D5
    description: "Full-row amber low-confidence tint replaced with a small, visually-distinct \"Low confidence\" Tag; both signals coexist independently"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/IngredientListForm.test.tsx (Low confidence Tag tests + backgroundColor-removal test)"
        status: pass
    human_judgment: false
  - id: D6
    description: "Manual re-run of the '21st Century' extraction against real inventory to confirm Simple Syrup/Lemon Juice show no badge and Lillet Blanc shows 'Not in inventory'"
    verification: []
    human_judgment: true
    rationale: "Plan's <verification> item 4 is explicitly deferred/non-blocking manual verification requiring a live Claude API call against the owner's real inventory data — cannot be automated in this environment"

duration: 13min
completed: 2026-08-26
status: complete
---

# Quick Task 260826-uw4: Recipe extraction ingredient-level matching + indicator fixes Summary

**Extraction pipeline now matches a per-line specific-product guess (e.g. "Lillet Blanc") against real inventory independently of category matching, and the amber low-confidence row tint is replaced with a small "Low confidence" Tag**

## Performance

- **Duration:** 13 min
- **Started:** 2026-08-26T22:27:45-05:00
- **Completed:** 2026-08-26T22:40:26-05:00
- **Tasks:** 5
- **Files modified:** 9

## Accomplishments
- `recipeExtractionIngredient` gains `ingredientName` (Claude's raw specific-product guess, absent for generic/pantry lines) and `extractedRecipeIngredient` gains `ingredientId`/`requiresSpecific`/`suggestedIngredientName` mirroring the existing category-guess fields
- New `findIngredientMatch` (bottles.ts) mirrors `findCategoryMatch`'s exact, case-insensitive, trimmed matching semantics — no fuzzy/substring matching
- `buildRecipeExtractionPrompt` now explicitly instructs Claude to set `ingredientName` only for specific/branded lines, leaving it absent for generic pantry/category-level items
- `mapExtractionToPrefill` resolves a matched specific ingredient's own category as authoritative, sets `ingredientId`/`requiresSpecific: true` on a match, and `suggestedIngredientName` on a genuine miss — wired into all three extraction routes (`/extract-from-url`, `/extract-from-photo`, `/extract-from-text`)
- `IngredientListForm`'s "Not in inventory" badge now fires from either an unresolved category guess OR an unresolved specific-ingredient guess, independently — a specific bottle can be flagged missing even when its category resolved fine
- The full-row amber low-confidence tint is fully removed from source, replaced by a small `gold` "Low confidence" Tag that coexists independently with the "Not in inventory" badge

## Task Commits

Each task was committed atomically:

1. **Task 1: Shared schema — carry a per-line specific-ingredient-name signal** - `e18c482` (feat)
2. **Task 2: Server — ingredient-name matching utility + extraction prompt update** - `8a6a744` (feat)
3. **Task 3: Server — wire ingredient-name matching into mapExtractionToPrefill and all three extraction routes** - `b99a888` (feat)
4. **Task 4: Frontend — "Not in inventory" badge fires from a category miss OR an ingredient-name miss** - `f0ab437` (feat)
5. **Task 5: Frontend — replace the amber row tint with a small "Low confidence" indicator** - `337f168` (feat)
6. **[Rule 1] Fix stale amber-tint assertion in AddEditRecipeView.test.tsx** - `8657a13` (fix)

**Plan metadata:** (this commit, docs: complete plan)

## Files Created/Modified
- `packages/shared/src/recipeExtraction.ts` - `ingredientName` (raw guess) and `ingredientId`/`requiresSpecific`/`suggestedIngredientName` (mapped result) schema fields
- `apps/server/src/routes/bottles.ts` - `findIngredientMatch`, generic exact-match utility mirroring `findCategoryMatch`
- `apps/server/src/routes/bottles.test.ts` - `findIngredientMatch` unit tests
- `apps/server/src/routes/recipes.ts` - prompt update, `mapExtractionToPrefill`'s ingredient-match resolution, all three routes' `existingIngredients` query
- `apps/server/src/routes/recipes.test.ts` - `buildRecipeExtractionPrompt` test + 3 new `mapExtractionToPrefill` integration tests (matched/unmatched/generic)
- `apps/barback/src/components/IngredientListForm.tsx` - `categoryUnmatched`/`ingredientUnmatched` split, `pickerSuggestedText` preference, "Low confidence" Tag replacing the amber tint
- `apps/barback/src/components/IngredientListForm.test.tsx` - new badge-independence tests, Tag-based low-confidence assertions replacing backgroundColor assertions
- `apps/barback/src/components/views/AddEditRecipeView.tsx` - threads `suggestedIngredientName` through `ingredientSuggestions`
- `apps/barback/src/components/views/AddEditRecipeView.test.tsx` - new "category matched but ingredient unmatched" integration test; fixed one pre-existing test's stale backgroundColor assertion (Rule 1)

## Decisions Made
- Ingredient-name matching scoped to ALL existing ingredients (not just the line's matched category) — same conservative "wrong match is worse than no match" rationale as category matching
- A matched specific ingredient's own `categoryId`/`categoryName` take priority over the separate category-guess match when building the prefill row (more authoritative signal)
- `ingredientUnmatched` deliberately does NOT check `categoryId` — a specific bottle can be genuinely missing even when its category resolved, which is the exact bug this plan fixes
- "Low confidence" Tag uses antd's `gold` color (visually distinct from the "Not in inventory" badge's `blue`), matching existing plain-Tag conventions in this codebase

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed stale amber-tint assertion outside Task 5's file list**
- **Found during:** Post-Task-5 full `apps/barback` suite run (per this execution's constraint to run full test suites, not just touched files)
- **Issue:** `AddEditRecipeView.test.tsx`'s pre-existing "passes an 'ingredients.N' flag through to IngredientListForm, tinting that row" test still asserted the old `backgroundColor: 'rgba(251, 191, 36, 0.1)'` style, which Task 5 removed from source — this test file was not in Task 5's file list but broke as a direct, mechanical consequence of Task 5's change.
- **Fix:** Updated the test to assert the "Low confidence" Tag's presence instead of the removed inline style, and renamed the test description accordingly.
- **Files modified:** `apps/barback/src/components/views/AddEditRecipeView.test.tsx`
- **Verification:** Full `apps/barback` suite passes (247/247)
- **Committed in:** `8657a13`

---

**Total deviations:** 1 auto-fixed (1 bug fix)
**Impact on plan:** Necessary consequence of Task 5's intentional style removal reaching a test file outside its own declared scope. No scope creep — fix was a one-line assertion swap.

## Issues Encountered
- `apps/server`'s full test suite has 2 pre-existing, unrelated failures in `staticBundleFreshness.test.ts` (`newestAssetMtime()` returns `0` because `apps/{patron,bartender,barback}/dist` do not exist in this worktree — none of the frontend apps have ever been built here). Already documented in `.planning/phases/07-ai-recipe-creation/deferred-items.md` from an earlier plan; confirmed again here as out of scope (none of this plan's files touch bartender source or build output) — 228/230 tests pass, both failures are the same known pre-existing issue.
- Two of the new `IngredientListForm.test.tsx` badge-independence tests initially failed because the picker's pre-seeded search text (now preferring `suggestedIngredientName`) filtered out the category/ingredient option the test needed to click — fixed by retyping the search box to the target name before selecting, matching this suite's existing "hides the badge once resolved" test's own `getAllByTitle`-then-click-last pattern for disambiguating the combobox's own display-value title from the dropdown option's title.

## Next Phase Readiness
- No blockers. All three extraction routes (`/extract-from-url`, `/extract-from-photo`, `/extract-from-text`) now carry ingredient-level matching consistently.
- The plan's `<verification>` item 4 (manual re-run of the "21st Century" recipe against real inventory via a live Claude call) remains deferred/non-blocking per the plan's own text — recommended as a follow-up manual smoke test before the owner relies on this for a real import.

---
*Phase: quick*
*Completed: 2026-08-26*

## Self-Check: PASSED

- FOUND: apps/barback/src/components/IngredientListForm.tsx
- FOUND: apps/server/src/routes/bottles.ts
- FOUND: packages/shared/src/recipeExtraction.ts
- FOUND: commit e18c482 (Task 1)
- FOUND: commit 8a6a744 (Task 2)
- FOUND: commit b99a888 (Task 3)
- FOUND: commit f0ab437 (Task 4)
- FOUND: commit 337f168 (Task 5)
- FOUND: commit 8657a13 (Rule 1 fix)
