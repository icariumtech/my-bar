---
phase: quick
plan: 260826-ord
subsystem: ui
tags: [react, antd, barback, recipe-creation, ingredients]

# Dependency graph
requires:
  - phase: 07-ai-recipe-creation
    provides: "extractedRecipeIngredient shape (suggestedCategoryName, optional categoryId) and the AddEditRecipeView extraction-prefill flow this badge/flow extends"
  - phase: 08-ai-bottle-web-lookup-verification
    provides: "AddEditIngredientView's full-featured ingredient form (name/category/ABV/volume/tasting notes/notes/photo) and its Tag-badge convention, reused here unmodified"
provides:
  - "A distinct 'Not in inventory' Tag badge on a recipe ingredient row whose AI-extracted category has no DB match yet, independent of the amber low-confidence tint"
  - "A full-screen Add Ingredient flow reachable from any recipe ingredient row, replacing the old cramped inline mini-form"
  - "Auto-fill-on-return: saving the full-screen form resolves the triggering row to the new ingredient with no further owner action"
affects: [barback]

# Actuals (#2632)
actuals:
  tokens: 4750
  tasks: 3
  commits: 3

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Full-screen sub-view swap without unmounting the parent: AddEditRecipeView holds `creatingIngredientFor` local state and does an early JSX return to <AddEditIngredientView>, keeping its own Form.useForm() instance (and therefore every already-typed field) alive since the component itself never unmounts — only its returned JSX branches"
    - "'Needs creation' derived client-side, no schema change: suggestedText !== undefined && categoryId === undefined && ingredientId === null, computed from fields extractedRecipeIngredient already carries"

key-files:
  created: []
  modified:
    - apps/barback/src/components/IngredientListForm.tsx
    - apps/barback/src/components/IngredientListForm.test.tsx
    - apps/barback/src/components/pickers/IngredientPicker.tsx
    - apps/barback/src/components/pickers/IngredientPicker.test.tsx
    - apps/barback/src/components/views/AddEditIngredientView.tsx
    - apps/barback/src/components/views/AddEditIngredientView.test.tsx
    - apps/barback/src/components/views/AddEditRecipeView.tsx
    - apps/barback/src/components/views/AddEditRecipeView.test.tsx

key-decisions:
  - "No shared-schema or server-side change for the 'needs creation' flag — derived entirely client-side from fields already present in extractedRecipeIngredient (categoryId absence + suggestedCategoryName presence), the simpler of the two options CONTEXT.md left to discretion"
  - "Full-screen swap kept local to AddEditRecipeView (a creatingIngredientFor state + early return) rather than adding a new RecipesTab view state — avoids cross-tab shared state and relies on the fact that a component's hook state (Form.useForm()) survives across conditional JSX branches as long as the component itself doesn't unmount"
  - "Category creation (CREATE_CATEGORY_VALUE / useCreateCategory, one-click inline) left completely untouched per CONTEXT.md's locked decision — only ingredient creation moved to the full-screen flow"
  - "AddEditIngredientView's onSaved callback fires only on the create path, never on edit — IngredientsTab's existing usage (no onSaved passed) is unaffected"
  - "New ingredient is optimistically appended to the ['ingredients'] TanStack Query cache on save so the row shows its name immediately, ahead of useCreateIngredient's own onSettled invalidation reconciling to server truth moments later (documented as an accepted low-severity tampering-surface note in the plan's threat model — never used for makeable/inventory calculations, which stay server-computed)"

patterns-established:
  - "Row-level 'needs creation' badge is now a reusable pattern distinct from the amber low-confidence tint — the two can coexist on the same row since they answer different questions"

requirements-completed: [RECIPE-AI-04, RECIPE-AI-05]

coverage:
  - id: D1
    description: "Recipe ingredient rows populated by AI extraction with an unmatched category show a 'Not in inventory' badge, independent of the amber low-confidence tint, until resolved"
    requirement: "RECIPE-AI-04"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/IngredientListForm.test.tsx — badge shown for unresolved suggestion, hidden once resolved, absent for manually-added rows, coexists with the amber tint"
        status: pass
    human_judgment: false
  - id: D2
    description: "'+ Add new ingredient' opens a full-screen AddEditIngredientView instead of the old inline mini-form; category creation is unaffected"
    requirement: "RECIPE-AI-04"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/pickers/IngredientPicker.test.tsx — delegates to onRequestCreateIngredient, no inline sub-form, no POST /api/ingredients from this component; inline category-creation tests unchanged"
        status: pass
      - kind: unit
        ref: "apps/barback/src/components/IngredientListForm.test.tsx — onRequestCreateIngredient wiring forwards (rowIndex, name, suggestedCategoryName) correctly"
        status: pass
    human_judgment: false
  - id: D3
    description: "Navigating to the full-screen Add Ingredient view and back never loses in-progress recipe form state; saving auto-fills the triggering row with the new ingredient"
    requirement: "RECIPE-AI-05"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditRecipeView.test.tsx — Back preserves all fields; Save auto-resolves the triggering row; extraction-suggested category prefills the full-screen form"
        status: pass
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditIngredientView.test.tsx — onSaved fires with the created ingredient on create, never on edit"
        status: pass
    human_judgment: true

duration: unknown (session interrupted mid-run by a usage-limit error; wall-clock time not captured)
completed: 2026-08-26
status: complete
---

# Quick Task 260826-ord: Recipe Ingredient-Creation UX Summary

**Recipe ingredient rows with an unmatched AI-extracted category now show a distinct "Not in inventory" badge, and creating a new ingredient mid-recipe opens the app's real full-screen Add Ingredient form instead of a cramped 3-field inline mini-form — saving it returns to the recipe with that exact row already resolved to the new ingredient.**

## Performance

- **Tasks:** 3
- **Files modified:** 8 (4 source, 4 test)
- **Note:** the executing session was interrupted by a usage-limit error right after Task 3's commit, before this SUMMARY.md could be written. All code was already committed and verified clean by the orchestrator on resumption — no rework was needed.

## Accomplishments
- `IngredientListForm` renders a row-level `Tag` reading "Not in inventory" whenever a row has an extraction-suggested category with nothing yet committed (`categoryId === undefined && ingredientId === null`), fully independent of the existing amber low-confidence tint — a row can show both, either, or neither.
- `IngredientPicker` no longer owns ingredient creation at all: its inline mini-form (name/category/in-stock fields, `useCreateIngredient`/`useToggleStock` calls) is removed entirely; "+ Add new ingredient" now calls a required `onRequestCreateIngredient(name)` prop. Category creation (`CREATE_CATEGORY_VALUE`/`useCreateCategory`, one-click inline) is completely unchanged.
- `AddEditRecipeView` gained a `creatingIngredientFor` local state and an early-return that swaps its rendered JSX to a full-screen `AddEditIngredientView` — the component itself never unmounts, so its `Form.useForm()` instance (and every already-typed recipe field) survives the round trip untouched.
- `AddEditIngredientView` gained an optional `onSaved` callback (create-mode only, fired right before `onBack`); `AddEditRecipeView` uses it to write the triggering row's `categoryId`/`ingredientId`/`requiresSpecific: true` back into the recipe form and optimistically append the new ingredient to the `['ingredients']` query cache, so the row shows the new name immediately on remount.
- The full-screen form is prefilled with whatever the owner typed into the row's picker, and with the row's extraction-suggested category name when present.

## Task Commits

Each task followed a RED → GREEN TDD cycle, committed atomically:

1. **Task 1: "Not in inventory" badge for unresolved extraction-suggested rows**
   - `913879b` (feat) - add "Not in inventory" badge to unresolved recipe ingredient rows
2. **Task 2: IngredientPicker delegates ingredient creation to the caller**
   - `15ae6a3` (feat) - IngredientPicker delegates ingredient creation to the caller
3. **Task 3: Full-screen Add Ingredient flow with auto-fill-on-return**
   - `436b85d` (feat) - full-screen Add Ingredient flow with auto-fill-on-return

(Each commit bundled its task's test additions with the implementation, per the plan's task-level commit granularity.)

## Files Created/Modified
- `apps/barback/src/components/IngredientListForm.tsx` - renders the "Not in inventory" Tag; forwards `onRequestCreateIngredient(rowIndex, name, suggestedCategoryName)` to each row's picker
- `apps/barback/src/components/IngredientListForm.test.tsx` - badge visibility tests + wiring tests
- `apps/barback/src/components/pickers/IngredientPicker.tsx` - inline creation sub-form and its mutation calls removed; delegates via required `onRequestCreateIngredient` prop
- `apps/barback/src/components/pickers/IngredientPicker.test.tsx` - inline-creation test block replaced with delegation tests; inline category-creation tests untouched
- `apps/barback/src/components/views/AddEditIngredientView.tsx` - new optional `onSaved` callback, fired on successful create only
- `apps/barback/src/components/views/AddEditIngredientView.test.tsx` - `onSaved` fired-on-create / not-fired-on-edit tests
- `apps/barback/src/components/views/AddEditRecipeView.tsx` - `creatingIngredientFor` state, early-return full-screen swap, auto-fill-on-save wiring
- `apps/barback/src/components/views/AddEditRecipeView.test.tsx` - Back-preserves-state, Save-auto-resolves-row, and extraction-suggestion-prefill tests

## Decisions Made
- No shared-schema/server change for the "needs creation" signal — derived entirely client-side from fields `extractedRecipeIngredient` already carries.
- Full-screen swap implemented as `AddEditRecipeView` local state rather than a new `RecipesTab` view state, avoiding cross-tab shared-state coordination.
- Category creation intentionally left untouched — only ingredient creation moved to the full-screen flow, per CONTEXT.md's locked decision.

## Deviations from Plan

None — plan executed exactly as written, across all three tasks.

## Issues Encountered

The executing agent's session hit an API usage-limit error immediately after Task 3's implementation commit (`436b85d`), before this SUMMARY.md could be written or the plan-level docs commit made. The orchestrator verified on resumption that:
- All three tasks' commits were present and the worktree was clean (nothing uncommitted, nothing lost).
- `pnpm --filter @my-bar/barback test -- run` (full suite): 241/241 passed.
- `pnpm --filter @my-bar/barback build` (tsc --noEmit + vite build): clean.

No rework was required; this SUMMARY.md and the plan-level docs commit were completed by the orchestrator after the interruption.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- No blockers. Full `apps/barback` test suite (241/241) passes, `tsc --noEmit` + `vite build` are clean.
- Manual verification (deferred, non-blocking per the plan): on an iPad, extract a recipe whose ingredient category doesn't match anything in inventory — confirm the "Not in inventory" badge appears, "+ Add new ingredient" opens the full-screen form (never the old inline one), and saving returns to the recipe with that row already resolved.

---
*Phase: quick*
*Completed: 2026-08-26*
