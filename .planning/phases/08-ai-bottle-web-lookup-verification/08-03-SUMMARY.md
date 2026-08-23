---
phase: 08-ai-bottle-web-lookup-verification
plan: 03
subsystem: ui
tags: [react, antd, form-reconciliation, tdd]

requires:
  - phase: 08-ai-bottle-web-lookup-verification (Plan 08-01)
    provides: RecognizeBottleOutput's webVerified/webSearchPerformed/webSearchError/webResultsFound/productPhoto fields, IngredientInput's 5 split fields
provides:
  - "ReconciliationField.tsx — reusable label-vs-web side-by-side control + deriveVerificationBadgeLabel (reusable by Plan 08-05's backfill review UI)"
  - "AddEditIngredientView.tsx with 4 split fields (ABV/Volume/Size/Tasting Notes/Notes), reconciliation wiring, source badge, product photo"
  - "IngredientsTab.tsx wired to feed webLookupResult through to AddEditIngredientView"
affects:
  - Plan 08-05 (backfill review UI — reuses ReconciliationField/deriveVerificationBadgeLabel per this plan's design note)

actuals:
  tokens: 7100
  tasks: 3
  commits: 6

tech-stack:
  added: []
  patterns:
    - "ReconciliationField renders null for the no-disagreement case, letting the caller's own Form.Item Input remain the single controlled value — composes alongside, not inside, antd Form.Item (matches the existing confidenceWarning Alert's sits-beside pattern)"
    - "deriveVerificationBadgeLabel is a pure function (no JSX) so it's directly unit-testable and directly reusable by other views needing the same source-honesty badge"

key-files:
  created:
    - apps/barback/src/components/ReconciliationField.tsx
    - apps/barback/src/components/ReconciliationField.test.tsx
  modified:
    - apps/barback/src/components/views/AddEditIngredientView.tsx
    - apps/barback/src/components/views/AddEditIngredientView.test.tsx
    - apps/barback/src/components/IngredientsTab.tsx

decisions:
  - "productPhoto registered as a hidden Form.Item (not just displayed) so a web-fetched photo flows through to the submitted create/update payload when present, per the plan's <behavior> clause — no discard control was added since the plan's <action> section only specifies display, not a removal UI"
  - "Reconciliation applies to name/abv/volume/tastingNotes only (per plan scope) — category is excluded since CategoryPicker already has its own suggestedText-based confirmation flow from Phase 6"

requirements-completed: [D-01, D-08, D-09, D-10]

coverage:
  - id: D1
    description: "Add/edit ingredient form shows 4 split fields (ABV, Volume/Size, Tasting Notes, Notes) replacing the old single Note field, for both manual entry and AI-prefilled scans"
    requirement: "D-08"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditIngredientView.test.tsx#prefills Name/ABV/Volume/Tasting Notes fields from `prefilled`"
        status: pass
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditIngredientView.test.tsx#confirms the old single Note field is genuinely gone"
        status: pass
    human_judgment: false
  - id: D2
    description: "When a scan's web-verified value differs from the label-read value, the form shows both values side by side and does not commit either until the owner picks one"
    requirement: "D-01"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/ReconciliationField.test.tsx#clicking the Web/Label buttons calls onChoose exactly once"
        status: pass
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditIngredientView.test.tsx#renders a reconciliation Alert for ABV when webVerified.abv differs from prefilled.abv, and clicking the web value updates the ABV field"
        status: pass
    human_judgment: false
  - id: D3
    description: "A visible badge reads 'Verified online' only when the web search actually ran, found results, and did not error; otherwise 'Label only' or nothing"
    requirement: "D-10"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/ReconciliationField.test.tsx#deriveVerificationBadgeLabel"
        status: pass
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditIngredientView.test.tsx#renders Verified online / Label only / no badge"
        status: pass
    human_judgment: false
  - id: D4
    description: "A fetched product photo, when present, is visible in the form for the owner's reference"
    requirement: "D-06 display"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditIngredientView.test.tsx#renders a fetched product photo when webLookupResult.productPhoto is present"
        status: pass
    human_judgment: false

duration: 20min
completed: 2026-08-23
status: complete
---

# Phase 8 Plan 3: Add/Edit Ingredient Form — Field Split, Reconciliation, Badge, Photo Summary

Redesigned the shared `AddEditIngredientView` form: split Phase 6's single Note field into ABV/Volume-Size/Tasting-Notes/Notes, added a reusable `ReconciliationField` component that shows a label-vs-web disagreement Alert per field, a `deriveVerificationBadgeLabel`-driven source-honesty Tag, and a fetched-product-photo preview — wired end-to-end from `IngredientsTab`'s scan result through to the form.

## Performance

- **Duration:** ~20 min
- **Tasks:** 3
- **Files modified:** 5 (2 created, 3 modified)

## Accomplishments

- `ReconciliationField.tsx`: a reusable component rendering a warning `Alert` with "Label: ..." / "Web: ..." buttons only when a field's web-verified value disagrees (case-insensitive, trimmed) with its label-read value — renders `null` (no-op) otherwise, letting the caller's own controlled `Form.Item` Input remain the single source of truth for that field's value. `deriveVerificationBadgeLabel()` is exported alongside it as a pure function for D-10's badge text.
- `AddEditIngredientView.tsx` rewritten: the old single `note` `Form.Item` is gone entirely (not left orphaned); four new fields (ABV, Volume/Size, Tasting Notes, Notes) each carry their own length-bounded validation rule, with a secondary caption under Notes distinguishing it from AI-extracted Tasting Notes. Each of name/abv/volume/tastingNotes gets its own `ReconciliationField` instance wired to an independent `onChoose` closure over that field's own label/web values (per the plan's T-08-09 mitigation — no shared handler that could cross-wire fields). A `deriveVerificationBadgeLabel`-derived `Tag` renders near the existing confidence-warning banner. A fetched `productPhoto` renders as a base64 `<img>` when present, and is also registered as a hidden `Form.Item` so it flows through to the submitted create/update payload.
- `IngredientsTab.tsx`: the `prefilled` derivation block now carries `abv`/`volume`/`tastingNotes` instead of the removed `note` field, and a new `webLookupResult` (the raw `recognitionResult.data`) is passed straight through to `AddEditIngredientView` — no diff pre-shaping in the container.

## Task Commits

Each task was committed atomically (TDD tasks have RED + GREEN commit pairs):

1. **Task 1: ReconciliationField** — RED `d32ae75` (`test`), GREEN `dae4060` (`feat`)
2. **Task 2: AddEditIngredientView field split/reconciliation/badge/photo** — RED `e0e76a8` (`test`), GREEN `cfd1298` (`feat`)
3. **Task 3: IngredientsTab wiring** — `6a7c31b` (`feat`)

## Files Created/Modified

- `apps/barback/src/components/ReconciliationField.tsx` - Side-by-side label-vs-web control + `deriveVerificationBadgeLabel`
- `apps/barback/src/components/ReconciliationField.test.tsx` - Full branch coverage (component + badge derivation)
- `apps/barback/src/components/views/AddEditIngredientView.tsx` - Field split, reconciliation wiring, badge, photo
- `apps/barback/src/components/views/AddEditIngredientView.test.tsx` - Rewritten Note-field tests + 8 new tests
- `apps/barback/src/components/IngredientsTab.tsx` - `prefilled`/`webLookupResult` prop derivation

## Decisions Made

- Registered `productPhoto` as a hidden `Form.Item` (not just a display-only `<img>`) so a web-fetched photo actually flows through to the create/update payload when present — matches the plan's `<behavior>` clause about submitted `values` carrying `productPhoto` "when a web-fetched photo was present and not discarded." No discard control was added; the plan's `<action>` section specifies display only, not a removal UI, so removing a fetched photo is out of this plan's scope.
- Reconciliation (`ReconciliationField`) wired for name/abv/volume/tastingNotes only, per the plan's explicit field list — category is excluded since `CategoryPicker` already owns its own `suggestedText`-based confirmation flow from Phase 6, and volume/notes fields have no AI-web counterpart in `webVerifiedFields`.

## Deviations from Plan

None — plan executed exactly as written. `ReconciliationField`'s no-disagreement path was implemented per the plan's explicitly-chosen second approach (render `null`, let the caller keep its own real `Form.Item` Input), matching the plan's own guidance.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- `ReconciliationField.tsx` and `deriveVerificationBadgeLabel` are ready for Plan 08-05's backfill review UI to reuse directly (same file, no duplication needed).
- Full `apps/barback` test suite (175/175) and `tsc` build both green after this plan — no regressions to Phase 6/Phase 6-era confidence-warning/recognition-error/category-suggestion behavior.
- This plan's frontend consumes `RecognizeBottleOutput.webVerified`/`webSearchPerformed`/`webSearchError`/`webResultsFound`/`productPhoto` (Plan 08-01) and expects `IngredientInput`'s 5 split fields (Plan 08-01) to be persisted by Plan 08-02's backend wiring — no file overlap with either plan in this wave.

---
*Phase: 08-ai-bottle-web-lookup-verification*
*Completed: 2026-08-23*
