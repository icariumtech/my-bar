---
phase: quick
plan: 260827-n4d
subsystem: recipe-ai-extraction
tags: [ingredient-picker, recipe-extraction, claude-vision, denylist, ui-bugfix]
status: complete

dependency-graph:
  requires:
    - "260826-uw4 (recipe extraction ingredient-level matching — this plan hardens it)"
  provides:
    - "IngredientPicker three-tier seed-text priority (ingredientId > suggestedText > categoryId > empty)"
    - "GENERIC_INGREDIENT_DENYLIST / isGenericIngredientName server-side backstop"
    - "extractRecipeViaVision at output_config.effort: 'medium'"
  affects:
    - "apps/barback/src/components/pickers/IngredientPicker.tsx"
    - "apps/server/src/routes/recipes.ts"

tech-stack:
  added: []
  patterns:
    - "Sync-key ref guard (suggestedSyncKeyRef) to prevent a useEffect branch from re-firing on unrelated re-renders (e.g. TanStack Query background refetches returning a new array reference with identical data) while still reacting to genuine prop changes"

key-files:
  created: []
  modified:
    - apps/barback/src/components/pickers/IngredientPicker.tsx
    - apps/barback/src/components/pickers/IngredientPicker.test.tsx
    - apps/barback/src/components/views/AddEditRecipeView.test.tsx
    - apps/server/src/routes/recipes.ts
    - apps/server/src/routes/recipes.test.ts

decisions:
  - "IngredientPicker's useState initializer and useEffect changed from a two-tier (nothing-committed vs. committed) to a three-tier priority: ingredientId > suggestedText > categoryId > empty — an auto-matched categoryId must never suppress a still-unresolved specific-ingredient suggestedText."
  - "Rule 1 deviation (not in original plan text): added a suggestedSyncKeyRef guard around the new suggestedText branch so it only re-applies when value.categoryId/suggestedText actually change, not on every effect re-run from background categories/ingredients query refetches — the naive always-apply version (as literally specified in the plan's action text) broke IngredientListForm.test.tsx by stomping on text the owner was actively typing to search past a suggestion."
  - "GENERIC_INGREDIENT_DENYLIST placed server-side in mapExtractionToPrefill, checked only in the suggestedIngredientName assignment branch — never before findIngredientMatch — so a denylisted term the owner genuinely stocks still resolves to a real match."
  - "extractRecipeViaVision's output_config.effort bumped from 'low' to 'medium'; bottles.ts's three effort: 'low' call sites left untouched (separate, deliberate cost-conscious choice from Phases 6/8)."

actuals:
  tokens: 2820
  tasks: 3
  commits: 3

metrics:
  duration: ~35min
  completed: 2026-08-27
---

# Quick Task 260827-n4d: Fix IngredientPicker seed-text priority, add generic-ingredient denylist, bump extraction effort Summary

IngredientPicker's display-priority bug fixed (an auto-matched category no longer hides an unresolved specific-ingredient suggestion), a deterministic server-side denylist now backstops Claude's generic-vs-specific classification for common bar-prep terms, and recipe extraction now runs at `output_config.effort: 'medium'`.

## What Was Built

**Task 1 — IngredientPicker seed-text priority fix.** `IngredientPicker.tsx`'s lazy `useState` initializer and its sync `useEffect` both moved from a two-tier check ("nothing committed" vs. "something committed") to a three-tier priority: `ingredientId` set (show the committed ingredient's own name) > `suggestedText` present (show it, regardless of whether `categoryId` is also set) > `categoryId` set with no suggestion (show the category's name) > empty. This fixes the confirmed root cause from real-usage testing: `mapExtractionToPrefill` can set `categoryId` from a successful *category* match independently of whether the *specific-ingredient* guess separately matched, so a row could have a real `categoryId` (picker showing e.g. "Liqueur") while its `suggestedIngredientName` ("Lillet Blanc") sat unshown, even though nothing specific had actually been selected.

During verification, running the full `apps/barback` suite (not just the plan's named test files) surfaced a real regression the plan's literal action text would have introduced: applying the new `suggestedText` branch unconditionally on every effect run broke `IngredientListForm.test.tsx`'s existing tests, because the effect re-runs whenever `categories`/`ingredients` (TanStack Query results) get a new array reference from a background refetch — even with identical data — and would snap the search text back to `suggestedText` mid-keystroke while the owner was actively typing to search past the suggestion. Fixed with a `suggestedSyncKeyRef` guard that only re-applies `suggestedText` when `value.categoryId`/`suggestedText` themselves genuinely change (see Deviations).

**Task 2 — server-side generic-ingredient denylist.** Added `GENERIC_INGREDIENT_DENYLIST` (a `Set` of 16 lowercase terms: simple syrup, lemon/lime/orange juice variants, ice, soda/club soda, tonic water/tonic, egg white/whites/yolk/yolks) and `isGenericIngredientName()` (trim + lowercase exact match, mirroring `findCategoryMatch`/`findIngredientMatch`'s own convention) in `recipes.ts`. `mapExtractionToPrefill`'s `suggestedIngredientName` assignment now also requires `!isGenericIngredientName(ingredientNameGuess)` — a denylisted, unmatched guess falls through to setting neither `ingredientId` nor `suggestedIngredientName`, exactly like a line with no `ingredientName` at all. The gate sits strictly after `findIngredientMatch`, so a denylisted term the owner genuinely stocks (e.g. an ingredient literally named "Simple Syrup") still resolves to a real match with `requiresSpecific: true`.

**Task 3 — effort bump.** `extractRecipeViaVision`'s `client.messages.create` call now runs with `output_config.effort: 'medium'` (was `'low'`) for more consistent Claude specific-vs-generic classification. `bottles.ts`'s three `effort: 'low'` call sites (bottle recognition, web verification, web-only lookup) are unmodified — confirmed via `git diff --stat` showing zero changes to that file.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Guarded the new `suggestedText` effect branch against spurious re-renders**
- **Found during:** Task 1, running the full `apps/barback` test suite (beyond the plan's named `IngredientPicker`/`AddEditRecipeView` verify command) to check for regressions.
- **Issue:** The plan's literal action text specifies an unconditional `else if (suggestedText !== undefined) { setSearch(suggestedText) }` branch in the `useEffect`. Because the effect's dependency array includes `categories`/`ingredients` (TanStack Query results, which get a new array reference on every background refetch even when the data is unchanged), this branch re-fired on every such refetch — resetting the search box back to `suggestedText` while the owner was mid-keystroke typing to search for something else. This broke two pre-existing tests in `IngredientListForm.test.tsx` (`'keeps the "Not in inventory" badge visible...'` and `'clears the "Not in inventory" badge once the row resolves...'`), which type into a picker seeded with a `suggestedIngredientName` and expect the typed text to stick.
- **Fix:** Added a `suggestedSyncKeyRef` (`useRef<string | null>`) that records the last `${categoryId} ${suggestedText}` pair the branch actually synced from. The branch now only calls `setSearch(suggestedText)` when this key differs from the last-applied one — i.e. on a genuine external change to `value.categoryId` or `suggestedText`, not on every effect re-run. This preserves the original design invariant (documented in the pre-existing doc comment) that `search` stays fully owner-controlled while nothing meaningfully external has changed.
- **Files modified:** `apps/barback/src/components/pickers/IngredientPicker.tsx` (same file already in Task 1's scope; no new files touched).
- **Commit:** 0c452d7

None - Tasks 2 and 3 executed exactly as written.

### Auth Gates

None encountered.

## Known Stubs

None.

## Verification

1. `pnpm --filter @my-bar/barback test -- IngredientPicker AddEditRecipeView` — pass (54/54).
2. Full `apps/barback` suite (`vitest run`, all 27 files) — pass (248/248), confirming the `suggestedSyncKeyRef` fix resolved the `IngredientListForm.test.tsx` regression with no other fallout.
3. `pnpm --filter @my-bar/server test -- recipes.test.ts` — pass (57/57, including the two new denylist tests and the new effort-assertion test).
4. `pnpm --filter @my-bar/server build` — clean.
5. Full `apps/server` suite (excluding the pre-existing, environment-only `staticBundleFreshness.test.ts` failure already logged in `.planning/phases/07-ai-recipe-creation/deferred-items.md` — no built frontend `dist/` directories exist in this worktree, unrelated to this plan's file scope) — pass (231/231).
6. Manual (deferred, non-blocking, per plan's own verification step 4): re-run the "21st Century" extraction against real inventory to confirm Lillet Blanc/White Creme de Cacao show their own names in the picker while flagged "Not in inventory", and Simple Syrup/Lemon Juice never show the badge.

## Self-Check: PASSED

- FOUND: apps/barback/src/components/pickers/IngredientPicker.tsx
- FOUND: apps/barback/src/components/pickers/IngredientPicker.test.tsx
- FOUND: apps/barback/src/components/views/AddEditRecipeView.test.tsx
- FOUND: apps/server/src/routes/recipes.ts
- FOUND: apps/server/src/routes/recipes.test.ts
- FOUND commit 0c452d7 (Task 1)
- FOUND commit 8b58957 (Task 2)
- FOUND commit 85f34f4 (Task 3)
