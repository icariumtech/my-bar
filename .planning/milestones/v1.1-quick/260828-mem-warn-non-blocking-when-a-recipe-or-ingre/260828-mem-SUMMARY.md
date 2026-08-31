---
phase: quick
plan: 260828-mem
subsystem: apps/barback
tags: [recipe-form, ingredient-form, ux, tanstack-query, antd]
status: complete
dependency-graph:
  requires: []
  provides:
    - "Live, non-blocking duplicate-name warning in AddEditRecipeView"
    - "Live, non-blocking duplicate-name warning in AddEditIngredientView"
  affects:
    - apps/barback/src/components/views/AddEditRecipeView.tsx
    - apps/barback/src/components/views/AddEditIngredientView.tsx
tech-stack:
  added: []
  patterns:
    - "Form.useWatch('name', form) + trim().toLowerCase() comparison against useRecipes()/useIngredients() data, excluding the record's own id in edit mode — rendered as a plain conditional Typography.Text sibling below the Form.Item, never touching rules/validateStatus"
key-files:
  created: []
  modified:
    - apps/barback/src/components/views/AddEditRecipeView.tsx
    - apps/barback/src/components/views/AddEditRecipeView.test.tsx
    - apps/barback/src/components/views/AddEditIngredientView.tsx
    - apps/barback/src/components/views/AddEditIngredientView.test.tsx
decisions:
  - "Warning wording: `A recipe named \"{name}\" already exists` / `An ingredient named \"{name}\" already exists`, rendered via Typography.Text type=\"warning\" — matches the locked CONTEXT.md discretion notes"
  - "Comparison mirrors apps/server/src/routes/bottles.ts's findCategoryMatch/findIngredientMatch trim().toLowerCase() convention, replicated client-side rather than importing server code"
  - "Rule 1 deviation: fixed a race this plan's own AddEditIngredientView change exposed in a pre-existing AddEditRecipeView test (see Deviations below)"
metrics:
  duration: 45min
  completed: 2026-08-28
actuals:
  tokens: 5760
  tasks: 2
  commits: 2
---

# Quick Task 260828-mem: Warn on duplicate recipe/ingredient name Summary

Added a live, non-blocking inline warning below the Name field in both `AddEditRecipeView` and `AddEditIngredientView` that fires when the typed name (trimmed, case-insensitive) matches an existing recipe/ingredient — informational only, Save is never blocked and no `Form.Item` `rules`/`validateStatus` path is touched.

## What Was Built

**Task 1 — `AddEditRecipeView.tsx`:**
- Added `useRecipes()` call (dedupes against `RecipeList.tsx`'s cache key in most navigation flows).
- `Form.useWatch('name', form)` drives a live `duplicateRecipeName` derivation: trims the watched value, finds the first other recipe (`id !== recipe?.id`) whose own `name.trim().toLowerCase()` matches.
- Renders `<Typography.Text type="warning">` immediately after the Name `Form.Item`, before the Ingredients `Form.Item` — a plain sibling render, not part of the form's validation tree.
- Test file: added `fixtureOtherRecipe` ("Old Fashioned"), a `GET /api/recipes` branch in the shared `stubFetch`, and 4 new tests (warning-appears, self-exclusion in edit mode, case/whitespace-insensitive match, no-match).
- Critical follow-on (per plan): the file has 10 separate inline local `fetchMock` closures (not using the shared `stubFetch` helper) across pre-existing tests exercising in-flight/failure scenarios. Since `AddEditRecipeView` now calls `useRecipes()` unconditionally on mount, every one of these 10 closures needed a new `GET /api/recipes` branch (returning `[]`) added, or they would reject with "Unhandled fetch in test" the instant the component mounts. Verified via `grep -c "vi.fn((url: string, init?: RequestInit)"` = 11 matches (1 in `stubFetch` + 10 standalone) before editing, and `grep -c "url === '/api/recipes' && method === 'GET'"` = 11 matches after.

**Task 2 — `AddEditIngredientView.tsx`:**
- Added `useIngredients()` call (dedupes against `IngredientList.tsx`'s cache key).
- Same `Form.useWatch('name', form)` + trim/lowercase/self-exclusion pattern as Task 1, producing `duplicateIngredientName`.
- Renders the warning immediately after the Name `Form.Item`, before the Category `Form.Item` — `Typography` was already imported in this file (used for the "Your own notes" secondary text), no new import needed there.
- Test file: added a `GET /api/ingredients` branch to `stubFetch` (previously only POST/PATCH/DELETE existed) and 4 new tests mirroring Task 1's coverage.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed a cache-invalidation race exposed by Task 2's own change, breaking a pre-existing AddEditRecipeView test**
- **Found during:** Running the full `apps/barback` test suite after Task 2 (per this plan's constraint to always run the full suite, not just the touched files).
- **Issue:** `AddEditIngredientView.tsx`'s new unconditional `useIngredients()` call makes it an active TanStack Query observer for `['ingredients']` while it's mounted as the full-screen "+ Add new ingredient" sub-view (triggered from a recipe row in `AddEditRecipeView`). Previously, during that same window, there was no active `['ingredients']` observer at all (the recipe Form — and its `IngredientPicker` — is unmounted while the full-screen sub-view is showing). `useCreateIngredient`'s `onSettled` calls `queryClient.invalidateQueries({ queryKey: ['ingredients'] })`; with Task 2's new observer present, this now triggers a real background refetch mid-submit, racing against `AddEditRecipeView`'s `onSaved` handler, which optimistically appends the newly created ingredient via `queryClient.setQueryData(['ingredients'], ...)`. In the test environment, `AddEditRecipeView.test.tsx`'s mocked `GET /api/ingredients` always returned a static fixture list that did not include ingredients created via the mocked `POST /api/ingredients` in the same test run — so the race's background refetch overwrote the optimistic append with the stale static list, and the pre-existing test "saving the full-screen form auto-resolves the triggering row to the newly created ingredient" started failing consistently (reproduced identically in both isolated and full-suite runs).
- **Fix:** Updated `AddEditRecipeView.test.tsx`'s shared `stubFetch` to track ingredients created via its `POST /api/ingredients` branch in a local `createdIngredientsFromPost` array, and have the `GET /api/ingredients` branch return `[fixtureIngredient, ...createdIngredientsFromPost]` — mirroring real server behavior (a real backend's GET would naturally include a just-POSTed row). This is not a production bug: a real server always returns the newly created ingredient on the next GET, so the race is harmless outside the test's previously-static mock.
- **Files modified:** `apps/barback/src/components/views/AddEditRecipeView.test.tsx`
- **Commit:** aa45a76 (bundled with Task 2's commit, documented separately here since the fix was necessitated by Task 2's `AddEditIngredientView.tsx` change)

## Verification

- `pnpm --filter @my-bar/barback exec vitest run src/components/views/AddEditRecipeView.test.tsx` — 42/42 passed (38 pre-existing + 4 new).
- `pnpm --filter @my-bar/barback exec vitest run src/components/views/AddEditIngredientView.test.tsx` — 31/31 passed (27 pre-existing + 4 new).
- `pnpm --filter @my-bar/barback test` (full suite, run twice to rule out flake) — 260/260 passed both times, across all 27 test files.
- `pnpm --filter @my-bar/barback build` — clean `tsc --noEmit` + `vite build`, both after Task 1 and after Task 2.

## Known Stubs

None — both views' warnings are fully wired to live query data with no placeholder/mock paths left in production code.

## Self-Check: PASSED

- `apps/barback/src/components/views/AddEditRecipeView.tsx` — FOUND
- `apps/barback/src/components/views/AddEditRecipeView.test.tsx` — FOUND
- `apps/barback/src/components/views/AddEditIngredientView.tsx` — FOUND
- `apps/barback/src/components/views/AddEditIngredientView.test.tsx` — FOUND
- Commit `3711899` (Task 1) — FOUND in `git log --oneline --all`
- Commit `aa45a76` (Task 2 + Rule 1 fix) — FOUND in `git log --oneline --all`
