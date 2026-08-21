---
phase: 06-ai-bottle-photo-recognition
plan: 03
subsystem: ui
tags: [react, antd, tdd, barback]

requires:
  - phase: 06-01
    provides: packages/shared bottle schemas, Claude Vision recognition endpoint, IngredientInput type
provides:
  - "ScanBottleView: full-screen photo-review step (D-03) with Use this photo/Retake, both disabled during loading"
  - "AddEditIngredientView: prefilled/confidenceWarning/recognitionError props for AI-assisted add flow"
  - "SearchFilterBar: Scan Bottle entry-point button beside Add Ingredient (D-01)"
affects: ["06-04"]

actuals:
  tokens: 3635
  tasks: 3
  commits: 6

tech-stack:
  added: []
  patterns:
    - "AI-prefill props follow the existing edit-mode useEffect priority chain (ingredient > prefilled > resetFields), so add/edit/prefill never conflict"
    - "Dismissible antd Alert banners (closable) never touch the Form instance — dismissal cannot clear in-progress field edits"

key-files:
  created:
    - apps/barback/src/components/views/ScanBottleView.tsx
    - apps/barback/src/components/views/ScanBottleView.test.tsx
  modified:
    - apps/barback/src/components/views/AddEditIngredientView.tsx
    - apps/barback/src/components/views/AddEditIngredientView.test.tsx
    - apps/barback/src/components/SearchFilterBar.tsx
    - apps/barback/src/components/SearchFilterBar.test.tsx
    - apps/barback/src/components/IngredientsTab.tsx

key-decisions:
  - "onScanBottle is a required SearchFilterBarProps field per the plan's interface spec; IngredientsTab (out of this plan's file list) needed a stub onScanBottle={() => {}} to keep tsc --noEmit clean — Plan 06-04 replaces the stub with the real scan flow"
  - "antd Alert's closable prop has no reference to the Form instance (confirmed by reading antd 6.5.4's Alert source), so dismissing confidenceWarning/recognitionError banners cannot clear form state — verified by a dedicated test, not just inspection"

patterns-established:
  - "Full-screen view shell (header + main with BottomTabBar clearance padding) is copy-exact across AddEditIngredientView and ScanBottleView — any new full-screen view in this app should match this padding/overflow contract"

requirements-completed: [BOTTLE-01, BOTTLE-03, BOTTLE-04]

coverage:
  - id: D1
    description: "ScanBottleView renders the picked photo (blob URL, revoked on change/unmount) with Use this photo/Retake controls, both disabled during loading with 'Recognizing bottle...' copy"
    requirement: "BOTTLE-01"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/views/ScanBottleView.test.tsx#ScanBottleView"
        status: pass
    human_judgment: false
  - id: D2
    description: "AddEditIngredientView accepts prefilled (Partial<IngredientInput>) and populates Name/Category/Note via form.setFieldsValue on mount when no ingredient prop is present"
    requirement: "BOTTLE-03"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditIngredientView.test.tsx#prefills Name/Note fields from `prefilled`"
        status: pass
    human_judgment: false
  - id: D3
    description: "AddEditIngredientView renders dismissible confidenceWarning and recognitionError Alert banners; dismissing either never clears in-progress form field edits"
    requirement: "BOTTLE-04"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditIngredientView.test.tsx#renders the low-confidence warning banner"
        status: pass
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditIngredientView.test.tsx#renders the recognition-error alert and leaves the form empty"
        status: pass
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditIngredientView.test.tsx#dismissing the confidenceWarning Alert does not clear an in-progress edit"
        status: pass
    human_judgment: false
  - id: D4
    description: "SearchFilterBar renders a Scan Bottle icon button (48x48, aria-label='Scan bottle') beside the existing Add Ingredient button, wired to a new required onScanBottle prop"
    requirement: "BOTTLE-01"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/SearchFilterBar.test.tsx#renders a square \"Scan bottle\" button"
        status: pass
      - kind: unit
        ref: "apps/barback/src/components/SearchFilterBar.test.tsx#clicking the \"Scan bottle\" button calls onScanBottle"
        status: pass
    human_judgment: false

duration: 6min
completed: 2026-08-21
status: complete
---

# Phase 06 Plan 03: Scan UI Surfaces Summary

**ScanBottleView full-screen photo-review step, AI-prefill/confidence/error-fallback props on AddEditIngredientView, and a Scan Bottle entry-point button in SearchFilterBar — all three proven in isolation via TDD, ready for Plan 06-04 to wire together with real state**

## Performance

- **Duration:** 6 min
- **Started:** 2026-08-21T10:48:37-05:00
- **Completed:** 2026-08-21T10:53:56-05:00
- **Tasks:** 3
- **Files modified:** 7 (2 created, 5 modified)

## Accomplishments

- `ScanBottleView` — new full-screen component: centered photo preview from a leak-free blob URL, "Use this photo"/"Retake" buttons disabled together during loading, wired to `onBack`/`onUsePhoto`/`onRetake` (BOTTLE-01, D-03)
- `AddEditIngredientView` extended with `prefilled`, `confidenceWarning`, `recognitionError` — AI-extracted data pre-populates the form (BOTTLE-03), and both a low-confidence warning and a recognition-failure error render as dismissible Alerts that never block or clear the form (BOTTLE-04, D-08)
- `SearchFilterBar` extended with a required `onScanBottle` prop and a new 48x48 "Scan bottle" icon button beside the existing Add Ingredient button (D-01)

## Task Commits

Each task was committed as a RED/GREEN pair:

1. **Task 1: ScanBottleView** — `60cc224` (test, RED) → `1646f79` (feat, GREEN)
2. **Task 2: AddEditIngredientView AI prefill/alerts** — `6b49e43` (test, RED) → `db85231` (feat, GREEN)
3. **Task 3: SearchFilterBar Scan Bottle button** — `9737995` (test, RED) → `d07e5c1` (feat, GREEN)

_Note: this worktree/branch is shared with sibling Plan 06-02 (parallel wave, no overlapping files); commit `9797562` between Task 2 and Task 3 belongs to 06-02, not this plan._

## Files Created/Modified

- `apps/barback/src/components/views/ScanBottleView.tsx` - new full-screen photo-review component
- `apps/barback/src/components/views/ScanBottleView.test.tsx` - 5 tests covering photo render, button clicks, loading-disabled state, back button
- `apps/barback/src/components/views/AddEditIngredientView.tsx` - `prefilled`/`confidenceWarning`/`recognitionError` props + two new Alert blocks
- `apps/barback/src/components/views/AddEditIngredientView.test.tsx` - 4 new tests added (7 total: 3 pre-existing + 4 new)
- `apps/barback/src/components/SearchFilterBar.tsx` - required `onScanBottle` prop + Scan Bottle button
- `apps/barback/src/components/SearchFilterBar.test.tsx` - 2 new tests added (4 total: 2 pre-existing + 2 new)
- `apps/barback/src/components/IngredientsTab.tsx` - stub `onScanBottle={() => {}}` to satisfy SearchFilterBar's new required prop (Rule 3 deviation, see below)

## Decisions Made

- `form.setFieldsValue(prefilled)` reuses the exact same effect branch structure as the existing `ingredient` re-populate logic (edit mode takes priority, then prefilled, then resetFields) — no new state machine needed
- Verified via test (not just code inspection) that dismissing an Alert banner cannot clear form state, since antd's `closable` Alert has no reference to the Form instance

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Stubbed `onScanBottle` in `IngredientsTab.tsx`**
- **Found during:** Task 3 (SearchFilterBar Scan Bottle button)
- **Issue:** The plan specifies `onScanBottle: () => void` as a *required* prop on `SearchFilterBarProps`. `IngredientsTab.tsx` (SearchFilterBar's only real caller, not in this plan's file list) doesn't pass it, so `pnpm --filter barback exec tsc --noEmit` failed with `TS2741: Property 'onScanBottle' is missing`.
- **Fix:** Added `onScanBottle={() => {}}` in `IngredientsTab.tsx` with a `TODO(06-04)` comment noting the real scan flow (file input → ScanBottleView → Claude Vision → prefilled AddEditIngredientView) is Plan 06-04's job. Minimal, no behavior beyond keeping the build green.
- **Files modified:** apps/barback/src/components/IngredientsTab.tsx
- **Verification:** `pnpm --filter barback exec tsc --noEmit` compiles cleanly after the fix
- **Committed in:** d07e5c1 (Task 3 GREEN commit)

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** Necessary to keep the plan's own verification (`tsc --noEmit compiles cleanly`) passing without pulling Plan 06-04's wiring work forward. No scope creep — the stub does nothing beyond satisfying the type contract.

## Issues Encountered

- Transient `packages/shared` unbuilt-dist failures appeared during the first two test runs (3 unrelated test files — `TagPicker.test.tsx`, `AddEditRecipeView.test.tsx`, `RecipesTab.test.tsx` — failed to resolve `@my-bar/shared`'s runtime exports). This resolved itself once `packages/shared/dist` was built (by a concurrent process in this shared worktree/branch, running sibling Plan 06-02 in parallel) — confirmed not caused by, or related to, this plan's files. All 22 test files pass in the final run.
- This worktree/branch was shared with sibling Plan 06-02 (both plans depend only on 06-01 and touch no common files) — some `git add`/`git status` calls transiently showed 06-02's in-progress files (`imageConversion.ts`, `useRecognizeBottle.ts`, `package.json`, `pnpm-lock.yaml`). None of these were staged or committed by this plan; only this plan's own 7 files were staged per commit, verified via `git status --short` before every commit.

## Known Stubs

- `apps/barback/src/components/IngredientsTab.tsx` — `onScanBottle={() => {}}` is a no-op stub, required only to satisfy `SearchFilterBar`'s new prop contract. Intentional: the plan's own objective states this plan proves the UI surfaces "independent of how the flow gets wired together (that's Plan 06-04's job)". Resolved by Plan 06-04.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- All three UI surfaces (`ScanBottleView`, `AddEditIngredientView` AI-prefill/alerts, `SearchFilterBar` Scan Bottle button) are built, tested in isolation, and ready for Plan 06-04 to wire into a real state machine (file picker → ScanBottleView → `useRecognizeBottle` → AddEditIngredientView)
- `apps/barback/src/api/useRecognizeBottle.ts` already exists in this worktree (created by a concurrent/sibling process, not this plan) — Plan 06-04 should confirm its shape matches what `ScanBottleView`'s `onUsePhoto` caller needs
- No blockers

---
*Phase: 06-ai-bottle-photo-recognition*
*Completed: 2026-08-21*

## Self-Check: PASSED

All created files (ScanBottleView.tsx, ScanBottleView.test.tsx, SUMMARY.md) confirmed present on disk. All 7 task commits (60cc224, 1646f79, 6b49e43, db85231, 9737995, d07e5c1) plus this docs commit confirmed present in `git log`.
