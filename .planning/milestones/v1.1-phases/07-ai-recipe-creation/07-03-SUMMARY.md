---
phase: 07-ai-recipe-creation
plan: 03
subsystem: ui
tags: [react, antd, form, ingredient-picker, confidence-flagging]

# Dependency graph
requires:
  - phase: 06-ai-bottle-photo-recognition
    provides: "CategoryPicker's suggestedText prop pattern (quick task 260822-hf4) that this plan mirrors onto IngredientPicker"
provides:
  - "IngredientPicker suggestedText prop — uncommitted, editable prefill text for unmatched extracted ingredient categories"
  - "IngredientListForm ingredientSuggestions/lowConfidenceFields props — per-row suggestion pass-through and amber low-confidence tint"
affects: [07-04]

# Actuals (#2632)
actuals:
  tokens: 4768
  tasks: 2
  commits: 2

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "hadCommittedValueRef guard pattern: distinguishes 'nothing ever committed' (owner-controlled search text, seeded once from suggestedText) from 'was committed, now cleared' (still syncs back to '') in a sync useEffect — generalizes CategoryPicker's simpler value===undefined guard to a two-field (categoryId/ingredientId) commitment condition"
    - "Row-level low-confidence flagging via string-prefix matching on a flat lowConfidenceFields path array (e.g. 'ingredients.0' or 'ingredients.0.unit' both flag the whole row)"

key-files:
  created: []
  modified:
    - apps/barback/src/components/pickers/IngredientPicker.tsx
    - apps/barback/src/components/pickers/IngredientPicker.test.tsx
    - apps/barback/src/components/IngredientListForm.tsx
    - apps/barback/src/components/IngredientListForm.test.tsx

key-decisions:
  - "Added a hadCommittedValueRef ref (rather than reusing CategoryPicker's simpler value!==undefined check) because IngredientPicker's 'nothing committed' condition spans two fields (categoryId undefined AND ingredientId null), and the effect needs to distinguish first-render (never clobber the suggestedText seed) from a later transition away from a committed value (still sync back to '')."
  - "Added a data-testid={`ingredient-row-${field.name}`} to each ingredient row's outer div, purely for test addressability — 07-UI-SPEC.md's amber-tint requirement is otherwise satisfied entirely via inline style, with no visible DOM/behavior change for existing callers."

patterns-established: []

requirements-completed: [RECIPE-AI-04]

coverage:
  - id: D1
    description: "IngredientPicker accepts an optional suggestedText prop that prefills the search combobox as uncommitted text only when nothing is committed, mirroring CategoryPicker's existing suggestedText fix exactly"
    requirement: "RECIPE-AI-04"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/pickers/IngredientPicker.test.tsx#suggestedText (D-03/RECIPE-AI-04, mirrors CategoryPicker quick task 260822-hf4) > pre-populates the search text with the suggestion when nothing is committed"
        status: pass
      - kind: unit
        ref: "apps/barback/src/components/pickers/IngredientPicker.test.tsx#suggestedText (D-03/RECIPE-AI-04, mirrors CategoryPicker quick task 260822-hf4) > ignores suggestedText once a value is already committed"
        status: pass
    human_judgment: false
  - id: D2
    description: "IngredientListForm accepts ingredientSuggestions/lowConfidenceFields props, passes per-row suggestedCategoryName to IngredientPicker, and tints the whole ingredient row amber when the row or any of its sub-fields is flagged low-confidence — with zero visual change when the props are omitted"
    requirement: "RECIPE-AI-04"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/IngredientListForm.test.tsx#ingredientSuggestions / lowConfidenceFields (RECIPE-AI-04, D-03/D-04/D-06) > passes the row's suggestedCategoryName through to its IngredientPicker as suggestedText"
        status: pass
      - kind: unit
        ref: "apps/barback/src/components/IngredientListForm.test.tsx#ingredientSuggestions / lowConfidenceFields (RECIPE-AI-04, D-03/D-04/D-06) > tints the whole row when lowConfidenceFields flags the row itself"
        status: pass
      - kind: unit
        ref: "apps/barback/src/components/IngredientListForm.test.tsx#ingredientSuggestions / lowConfidenceFields (RECIPE-AI-04, D-03/D-04/D-06) > tints the whole row when lowConfidenceFields flags a sub-field of the row (e.g. its unit)"
        status: pass
      - kind: unit
        ref: "apps/barback/src/components/IngredientListForm.test.tsx#ingredientSuggestions / lowConfidenceFields (RECIPE-AI-04, D-03/D-04/D-06) > does not tint a different row than the one flagged (flag is index-specific)"
        status: pass
      - kind: unit
        ref: "apps/barback/src/components/IngredientListForm.test.tsx#ingredientSuggestions / lowConfidenceFields (RECIPE-AI-04, D-03/D-04/D-06) > renders exactly as today when neither prop is passed (existing callers)"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-08-26
status: complete
---

# Phase 07 Plan 03: IngredientPicker/IngredientListForm suggestion + confidence UI Summary

**Mirrored CategoryPicker's `suggestedText` fix onto the composite `IngredientPicker`, and taught `IngredientListForm` to pass per-row suggestions through plus tint flagged rows amber — both purely additive, read-only-from-props, ready for Plan 07-04 to wire up.**

## Performance

- **Duration:** 25min
- **Started:** 2026-08-26T09:56:00Z
- **Completed:** 2026-08-26T10:21:00Z
- **Tasks:** 2 completed
- **Files modified:** 4

## Accomplishments
- `IngredientPicker` now accepts an optional `suggestedText` prop that seeds its combobox's uncommitted search text on mount only when nothing (no categoryId, no ingredientId) is committed — never overwriting an already-committed value's real name, and never clobbered by React's own render cycle once the owner starts typing.
- `IngredientListForm` now accepts `ingredientSuggestions`/`lowConfidenceFields` props: each row's `IngredientPicker` receives `suggestedText={ingredientSuggestions?.[field.name]?.suggestedCategoryName}`, and the row's outer `<div>` gets a `rgba(251, 191, 36, 0.1)` amber background when `lowConfidenceFields` flags that row's index directly or any of its sub-fields (e.g. `ingredients.0.unit`).
- Both changes are 100% additive — every existing call site (zero new props) renders and behaves identically to before this plan.

## Task Commits

Each task was committed atomically:

1. **Task 1: IngredientPicker suggestedText prop** - `2cdcc7c` (feat)
2. **Task 2: IngredientListForm per-row suggestion + low-confidence tint** - `5bcfc9b` (feat)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - blocking] Acceptance-criteria grep required the literal color string inline, not behind a named constant**
- **Found during:** Task 2
- **Issue:** Initially factored the amber tint color into a `LOW_CONFIDENCE_ROW_TINT` constant for readability. The plan's acceptance criteria runs `grep -c "backgroundColor: 'rgba(251, 191, 36, 0.1)'" apps/barback/src/components/IngredientListForm.tsx` and expects `>= 1` — a named constant broke that literal match.
- **Fix:** Inlined the literal `backgroundColor: 'rgba(251, 191, 36, 0.1)'` directly at the style spread site instead of via a constant, with a comment explaining the 07-UI-SPEC.md provenance of the value.
- **Files modified:** apps/barback/src/components/IngredientListForm.tsx
- **Commit:** 5bcfc9b

## Known Stubs

None — both tasks are complete, real implementations (no mock data, no placeholder UI). Wiring the props into `AddEditRecipeView`'s actual extraction response is explicitly out of scope for this plan (owned by Plan 07-04).

## Threat Flags

None — both changes are pure client-side UI prop plumbing (no new network endpoints, no new data persistence, no new trust-boundary crossing).

## Self-Check: PASSED

- FOUND: apps/barback/src/components/pickers/IngredientPicker.tsx
- FOUND: apps/barback/src/components/pickers/IngredientPicker.test.tsx
- FOUND: apps/barback/src/components/IngredientListForm.tsx
- FOUND: apps/barback/src/components/IngredientListForm.test.tsx
- FOUND: 2cdcc7c (feat(07-03): add suggestedText prop to IngredientPicker)
- FOUND: 5bcfc9b (feat(07-03): IngredientListForm per-row suggestion + low-confidence tint)

## Verification Notes

- `pnpm --filter @my-bar/barback test -- IngredientPicker.test.tsx --run` — 19/19 pass (17 pre-existing + 2 new).
- `pnpm --filter @my-bar/barback test -- IngredientListForm.test.tsx --run` — 8/8 pass (3 pre-existing + 5 new).
- Combined run (`IngredientPicker.test.tsx IngredientListForm.test.tsx`) — 27/27 pass.
- **Pre-existing, unrelated failure (not a regression):** `AddEditRecipeView.test.tsx`, `TagPicker.test.tsx`, `RecipesTab.test.tsx`, and `IngredientsTab.test.tsx` all fail in this worktree with `Cannot find module '@my-bar/shared'` / `Failed to resolve import "@my-bar/shared"` — `packages/shared/dist/` does not exist in this worktree (never built). Verified by `git stash`-ing this plan's changes and re-running the same suites: identical 4 failing suites, identical failure reason, before any of this plan's edits existed. Out of scope per the executor's scope-boundary rule (pre-existing environment/build-step issue, not caused by these two components' changes) — left unfixed and not counted against this plan's verification.
