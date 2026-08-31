---
phase: quick
plan: 260828-csw
subsystem: ui
tags: [react, antd, flexbox, ingredient-picker]

requires:
  - phase: quick-260827-vi7
    provides: icon-only "Not in inventory"/"Low confidence" warning badges on IngredientListForm rows
provides:
  - Warning icons rendered to the LEFT of IngredientPicker on the same row (instead of stacked above it)
affects: [barback-recipe-form]

actuals:
  tokens: 1534
  tasks: 1
  commits: 2

tech-stack:
  added: []
  patterns:
    - "Per-row flex container wraps conditional icon badges + a flex:1 picker wrapper, replacing a stacked-fragment layout"

key-files:
  created: []
  modified:
    - apps/barback/src/components/IngredientListForm.tsx
    - apps/barback/src/components/IngredientListForm.test.tsx

key-decisions:
  - "Wrapped IngredientPicker in a new flex:1 div (inside the existing ingredient-picker-col-{index} div) rather than modifying IngredientPicker.tsx itself, since IngredientPicker's root AutoComplete is width:100% of its own immediate parent"
  - "Dropped the icons div's marginBottom:4 (no longer needed once icons sit beside the picker instead of stacking above it)"

patterns-established: []

requirements-completed: []

coverage:
  - id: D1
    description: "Warning icon(s) render immediately to the left of the IngredientPicker on one row when a row has 'Not in inventory' and/or 'Low confidence' flags"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/IngredientListForm.test.tsx#warning icons row layout (quick 260828-csw) > renders the icon(s) and the picker as siblings in one flex row when both badges apply"
        status: pass
    human_judgment: false
  - id: D2
    description: "A row with neither warning icon shows the picker at full row width with no leftover gap"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/IngredientListForm.test.tsx#warning icons row layout (quick 260828-csw) > renders only the picker (no empty icons gap) when neither badge applies"
        status: pass
    human_judgment: false

duration: 10min
completed: 2026-08-28
status: complete
---

# Quick Task 260828-csw: Move ingredient row warning icons beside the picker Summary

**IngredientListForm's per-row "Not in inventory"/"Low confidence" icon badges now render to the LEFT of IngredientPicker on one flex row, instead of stacking above it as a block-level fragment sibling.**

## Performance

- **Duration:** ~10 min
- **Started:** 2026-08-28T14:15:30Z (plan doc commit)
- **Completed:** 2026-08-28T14:18:50Z
- **Tasks:** 1
- **Files modified:** 2

## Accomplishments

- Replaced the per-row `<>...</>` fragment (icons div stacked above `<IngredientPicker>`) with a `data-testid="ingredient-picker-row-{index}"` flex-row div containing the conditional icons div and a new `flex: 1` wrapper around `<IngredientPicker>`
- When neither `needsCreation` nor `rowFlagged` is true, the icons div still renders nothing (existing conditional gate untouched) — the row wrapper has exactly one child (the picker wrapper), so there's no leftover gap
- Added two TDD tests confirming the icons and the picker's combobox are DOM siblings inside the new flex row, and that a flag-free row's wrapper has exactly one child

## Task Commits

Each task was committed atomically (TDD RED → GREEN):

1. **Task 1 (RED): add failing test for warning icons sharing picker row** - `58be4a0` (test)
2. **Task 1 (GREEN): move warning icons beside IngredientPicker instead of stacked above** - `4c12db2` (feat)

**Plan metadata:** committed as part of this SUMMARY's final commit.

## Files Created/Modified

- `apps/barback/src/components/IngredientListForm.tsx` - Per-row render-prop now returns a flex-row div wrapping the icons div + a `flex: 1` `<IngredientPicker>` wrapper, instead of a `<>...</>` fragment with a stacked icons block above the picker
- `apps/barback/src/components/IngredientListForm.test.tsx` - New `warning icons row layout (quick 260828-csw)` describe block with two tests

## Decisions Made

- Wrapped `<IngredientPicker>` in a new `<div style={{ flex: 1 }}>` (inside the existing `ingredient-picker-col-{index}` div, which stays `flex: 1.5`) rather than editing `IngredientPicker.tsx` — its root `AutoComplete` is already `width: 100%` of its immediate parent, so only the new wrapper needed `flex: 1`
- Removed the icons div's `marginBottom: 4`, which was only needed when icons stacked above the picker

## Deviations from Plan

None — plan executed exactly as written. (The full `apps/barback` test suite required building `packages/shared` first, since this fresh worktree had no `dist/` output yet; that's environment setup, not a code deviation — see Issues Encountered.)

## Issues Encountered

- Running `pnpm --filter @my-bar/barback test` initially showed 4 unrelated test files failing (`IngredientsTab.test.tsx`, `RecipesTab.test.tsx`, `AddEditRecipeView.test.tsx`, `TagPicker.test.tsx`) with "Failed to resolve import `@my-bar/shared`" — this worktree had never run `packages/shared`'s build step, so `dist/` didn't exist. Ran `pnpm --filter @my-bar/shared build` (out-of-scope environment fix, not a plan file change) to unblock the full-suite run required by the execution constraints; all 252 tests then passed. No source files were touched for this fix.

## Next Phase Readiness

No blockers. This closes out the quick task; STATE.md updated to reflect Phase 07 completion status per the executor's explicit constraints.

---
*Phase: quick*
*Completed: 2026-08-28*

## Self-Check: PASSED

- FOUND: apps/barback/src/components/IngredientListForm.tsx
- FOUND: apps/barback/src/components/IngredientListForm.test.tsx
- FOUND: .planning/quick/260828-csw-move-the-ingredient-row-s-warning-icons-/260828-csw-SUMMARY.md
- FOUND commit: 58be4a0
- FOUND commit: 4c12db2
