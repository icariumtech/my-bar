---
phase: quick
plan: 260827-vi7
subsystem: ui
tags: [react, antd, barback, recipe-form, accessibility]

# Dependency graph
requires:
  - phase: quick-260826-uw4
    provides: "Not in inventory / Low confidence text Tag badges on recipe ingredient rows"
provides:
  - "Icon-only warning badges (CloseCircleOutlined/WarningOutlined) replacing text Tag badges, with aria-label + Tooltip preserving original wording"
  - "Narrower unit dropdown column (flex 0.5) / wider ingredient picker column (flex 1.5) in IngredientListForm"
  - "IngredientPicker with the requiresSpecific checkbox permanently removed"
affects: [recipe-form, barback-ui]

actuals:
  tokens: 6298
  tasks: 2
  commits: 2

tech-stack:
  added: []
  patterns:
    - "Icon+Tooltip badge pattern (aria-label + antd Tooltip) for compact warning indicators, reusing MakeableStatusBadge's CloseCircleOutlined/WarningOutlined icon choices and theme.useToken()'s colorError/colorWarning tokens"

key-files:
  created: []
  modified:
    - apps/barback/src/components/IngredientListForm.tsx
    - apps/barback/src/components/IngredientListForm.test.tsx
    - apps/barback/src/components/pickers/IngredientPicker.tsx
    - apps/barback/src/components/pickers/IngredientPicker.test.tsx
    - apps/barback/src/components/views/AddEditRecipeView.test.tsx
    - packages/shared/src/recipe.ts

key-decisions:
  - "jsdom's CSSOM normalizes the single-value flex shorthand into its full longhand serialization (e.g. '1.5' becomes '1.5 1 0%') when read back via .style.flex — the plan's test assertions were adjusted to expect the normalized form rather than the raw value"
  - "Rule 1 fix: AddEditRecipeView.test.tsx (a consumer of both IngredientListForm and IngredientPicker, not listed in the plan's files_modified) had text-based badge queries and a checkbox assertion broken by both tasks' rendering changes — updated to role='img' queries and a no-checkbox assertion so the full barback suite passes"
  - "Built packages/shared before running apps/barback tests/build — the worktree's @my-bar/shared had no prior dist/, causing 4 unrelated test files to fail to resolve '@my-bar/shared' imports; this was a pre-existing environment gap, not caused by this plan's changes"

patterns-established: []

requirements-completed: [RECIPE-AI-04]

coverage:
  - id: D1
    description: "Icon-only Not in inventory / Low confidence badges (CloseCircleOutlined/WarningOutlined) with aria-label + Tooltip preserving original wording, replacing text Tag badges"
    requirement: "RECIPE-AI-04"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/IngredientListForm.test.tsx#shows a \"Low confidence\" icon badge / shows a \"Not in inventory\" icon badge / reveals the original wording via Tooltip on hover for both icon badges (quick 260827-vi7)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Unit column narrowed (flex 0.5, down from 0.75) and picker column widened (flex 1.5, up from 1), quantity unchanged at 0.5"
    requirement: "RECIPE-AI-04"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/IngredientListForm.test.tsx#row layout (quick 260827-vi7) > picker column is flex 1.5, quantity is flex 0.5, and unit is flex 0.5"
        status: pass
    human_judgment: false
  - id: D3
    description: "IngredientPicker never renders a checkbox in any value state; selecting a specific ingredient still sets requiresSpecific: true at selection time with no UI path to toggle it afterward"
    requirement: "RECIPE-AI-04"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/pickers/IngredientPicker.test.tsx#selecting an ingredient option sets ingredientId, requiresSpecific true, and renders no checkbox / a line with no specific ingredient selected never shows the checkbox"
        status: pass
    human_judgment: false
  - id: D4
    description: "Existing recipe data (ingredientId set, requiresSpecific: false) continues to work unchanged — recipe.ts's requiresSpecific comment documents the UI-only nature of the change with no schema/default/engine change"
    verification: []
    human_judgment: true
    rationale: "No makeableEngine.ts / display-component code changed by this plan (deliberately out of scope) — confirmed by inspection that no such files appear in the diff, but a human should visually smoke-test an existing recipe with a substitutable specific ingredient per the plan's manual verification step (the '21st Century' reference recipe)."

duration: 20min
completed: 2026-08-28
status: complete
---

# Quick Task 260827-vi7: Recipe Ingredient Row Polish Summary

**Icon-only "Not in inventory"/"Low confidence" badges (with Tooltip-preserved wording), a wider ingredient-picker column / narrower unit column, and full removal of the `requiresSpecific` checkbox from `IngredientPicker`**

## Performance

- **Duration:** 20 min
- **Started:** 2026-08-27T22:50:17-05:00
- **Completed:** 2026-08-27T22:57:58-05:00
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments
- `IngredientListForm.tsx`'s two text `Tag` badges replaced with `CloseCircleOutlined`/`WarningOutlined` icons colored via `theme.useToken()`'s `colorError`/`colorWarning`, each wrapped in a `Tooltip` and carrying an `aria-label` so the original "Not in inventory"/"Low confidence" wording remains available to assistive tech and on hover
- Row layout ratio changed from picker:qty:unit = `1 : 0.5 : 0.75` to `1.5 : 0.5 : 0.5` — a visibly wider ingredient picker column and narrower unit dropdown column
- `IngredientPicker.tsx`'s "Must be this specific ingredient" checkbox, its `handleCheckboxChange` handler, and the `Checkbox` import removed entirely — selecting a specific ingredient still commits `requiresSpecific: true` at selection time (unchanged `handleSelect` logic), with no UI path to change it afterward
- `packages/shared/src/recipe.ts`'s `requiresSpecific` doc comment extended to document the UI-only nature of the checkbox removal

## Task Commits

Each task was committed atomically:

1. **Task 1: Icon-only warning badges + narrower unit / wider picker layout** - `7d5e0a6` (feat)
2. **Task 2: Remove the requiresSpecific checkbox from IngredientPicker** - `a56f42e` (feat)

**Plan metadata:** `4615bbc` (docs: plan recipe ingredient row polish)

## Files Created/Modified
- `apps/barback/src/components/IngredientListForm.tsx` - Icon+Tooltip badges replace text Tags; picker column flex 1.5, unit column flex 0.5, `data-testid`s added to all three row columns
- `apps/barback/src/components/IngredientListForm.test.tsx` - Badge assertions rewritten to `getByRole('img', { name })`/`queryByRole`; new hover-reveals-tooltip test and flex-ratio test added; checkbox assertions updated for the picker's removal
- `apps/barback/src/components/pickers/IngredientPicker.tsx` - `Checkbox` import, `handleCheckboxChange`, and the checkbox JSX block removed; top-of-file doc comment rewritten
- `apps/barback/src/components/pickers/IngredientPicker.test.tsx` - Uncheck-checkbox test deleted; remaining checkbox-referencing tests updated to assert absence
- `apps/barback/src/components/views/AddEditRecipeView.test.tsx` - Text-based badge queries and a checkbox assertion updated (Rule 1 fix, this file is a downstream consumer not listed in the plan's file list)
- `packages/shared/src/recipe.ts` - `requiresSpecific` doc comment extended with a note on the UI-only nature of the checkbox removal (no schema/default change)

## Decisions Made
- jsdom normalizes the single-value `flex` shorthand into its full longhand form (`'1.5'` reads back as `'1.5 1 0%'`) — the new flex-ratio test asserts the normalized values, not the raw values the plan's action text specified
- Deferred the checkbox-related test edits the plan assigned to Task 2 until Task 2 was actually implemented, so Task 1's commit only touches Task 1's scope (icon badges + layout) and doesn't reference behavior IngredientPicker.tsx didn't yet have

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed jsdom flex-shorthand test assertions**
- **Found during:** Task 1 verification
- **Issue:** The plan's new flex-ratio test asserted `.style.flex` equals the raw value (`'1.5'`, `'0.5'`), but jsdom's CSSOM normalizes the single-value flex shorthand into its full longhand serialization (`flex-grow flex-shrink flex-basis`) on read-back
- **Fix:** Adjusted the three flex assertions to expect `'1.5 1 0%'` / `'0.5 1 0%'` with an inline comment explaining why
- **Files modified:** apps/barback/src/components/IngredientListForm.test.tsx
- **Verification:** Test passes
- **Committed in:** 7d5e0a6 (Task 1 commit)

**2. [Rule 1 - Bug] Updated AddEditRecipeView.test.tsx's badge/checkbox assertions**
- **Found during:** Full apps/barback test suite run after both tasks
- **Issue:** `AddEditRecipeView.test.tsx` is a downstream consumer of both `IngredientListForm` and `IngredientPicker` (not listed in the plan's `files_modified`); its text-based `screen.getByText('Not in inventory'/'Low confidence')` queries and its `findByRole('checkbox', ...)` assertion broke once the underlying components stopped rendering text Tags/a checkbox
- **Fix:** Updated the three affected assertions to `getByRole('img', { name })` and a `queryByRole('checkbox')` absence check, with a comment explaining the checkbox's removal
- **Files modified:** apps/barback/src/components/views/AddEditRecipeView.test.tsx
- **Verification:** Full `pnpm --filter @my-bar/barback test` suite passes (250/250)
- **Committed in:** 7d5e0a6 (badge fix) and a56f42e (checkbox fix)

**3. [Rule 3 - Blocking] Built packages/shared before running tests**
- **Found during:** Task 1 verification
- **Issue:** The worktree's `@my-bar/shared` had no prior `dist/` output, causing 4 unrelated test files (`IngredientsTab.test.tsx`, `RecipesTab.test.tsx`, `TagPicker.test.tsx`, `AddEditRecipeView.test.tsx`) to fail with "Failed to resolve import '@my-bar/shared'"
- **Fix:** Ran `pnpm --filter @my-bar/shared build` before test/build commands
- **Files modified:** none (build artifact only, gitignored)
- **Verification:** All 27 test files resolve and pass
- **Committed in:** N/A (no source change)

---

**Total deviations:** 3 auto-fixed (2 Rule 1 bug fixes, 1 Rule 3 blocking-issue fix)
**Impact on plan:** All fixes necessary to keep the full barback test suite green after the plan's rendering changes. No scope creep beyond what the icon/checkbox changes required.

## Issues Encountered
None beyond the deviations above.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Recipe ingredient row polish complete; no blockers for future Barback recipe-form work
- Manual smoke-test deferred per the plan's verification step: re-open the "21st Century" recipe in Barback's Add/Edit Recipe form to visually confirm the narrower unit column, wider picker column, correctly colored icon badges with hover tooltips, and the absence of any checkbox

---
*Phase: quick*
*Completed: 2026-08-28*

## Self-Check: PASSED

All 6 modified files confirmed present on disk (IngredientListForm.tsx/.test.tsx, IngredientPicker.tsx/.test.tsx, AddEditRecipeView.test.tsx, recipe.ts). Both task commits (`7d5e0a6`, `a56f42e`) confirmed present in `git log`.
