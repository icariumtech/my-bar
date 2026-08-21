---
phase: 06-ai-bottle-photo-recognition
plan: 04
subsystem: ui
tags: [react, tanstack-query, heic2any, barback, state-machine]

requires:
  - phase: 06-02
    provides: "convertAndRotatePhoto(file) -> Promise<string>, useRecognizeBottle() TanStack mutation hook"
  - phase: 06-03
    provides: "ScanBottleView, AddEditIngredientView prefilled/confidenceWarning/recognitionError props, SearchFilterBar onScanBottle prop"
provides:
  - "IngredientsTab: full Scan Bottle state machine (list/scan-preview/add) wiring the hidden file input, convertAndRotatePhoto, useRecognizeBottle, ScanBottleView, and AddEditIngredientView's AI-prefill props into one working end-to-end flow"
affects: []

actuals:
  tokens: 3550
  tasks: 2
  commits: 2

tech-stack:
  added: []
  patterns:
    - "Hidden <input type=file> rendered unconditionally at the top of the component's returned fragment (not inside the conditionally-rendered list view) so its ref stays valid across view transitions — required for handleRetake's synchronous re-open click to work the render after a view change"
    - "Discriminated-union state ({ success: true; data } | { success: false }) for a one-shot async result, distinguishing 'no attempt yet' (undefined) from 'attempt completed, failed' (success: false) so failure vs. never-attempted never collapse into the same falsy check"

key-files:
  created: []
  modified:
    - apps/barback/src/components/IngredientsTab.tsx
    - apps/barback/src/components/IngredientsTab.test.tsx

key-decisions:
  - "Implemented handleRetake/handleScanBack (Task 2's stated scope) fully within Task 1's commit rather than stubbing them as no-ops first — the whole state machine was more cohesive to write in one pass since all five handlers share the same photoFile/recognitionResult state and view transitions; Task 2's commit adds the test coverage for the already-present behavior instead of adding new code"
  - "Hidden file input is always mounted (not conditionally rendered only in the 'list' view) so fileInputRef.current is never stale/null when handleRetake fires its synchronous re-open click immediately after setView('list') — React batches the state update, so the ref must already point at a live DOM node from the current render, not a not-yet-rendered future one"
  - "heic2any mocked at the module boundary in IngredientsTab.test.tsx (matching imageConversion.test.ts's precedent) — jsdom has no Worker global, and heic2any's package top-level references it at import time, so the import itself throws for any test file that transitively imports convertAndRotatePhoto, even though every fixture photo used here is a plain JPEG that never enters the HEIC branch"

patterns-established:
  - "Full vertical-slice wiring plans (glue code connecting already-tested components) can implement the whole state machine in one task's commit when the handlers are tightly coupled, deferring only the granular test-coverage split to match the plan's task boundaries — documented here rather than forcing an artificial half-implemented intermediate commit"

requirements-completed: [BOTTLE-01, BOTTLE-02, BOTTLE-03, BOTTLE-04, BOTTLE-05]

coverage:
  - id: D1
    description: "Tapping Scan Bottle opens the hidden file input; selecting a photo routes to ScanBottleView before any network call is made (BOTTLE-01)"
    requirement: "BOTTLE-01"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/IngredientsTab.test.tsx#selecting a photo and tapping \"Use this photo\" on a successful recognition lands on the prefilled AddEditIngredientView (BOTTLE-01/02/03)"
        status: pass
      - kind: unit
        ref: "apps/barback/src/components/IngredientsTab.test.tsx#tapping the preview screen's Back button (before \"Use this photo\") discards the photo and returns to the list without ever calling recognize"
        status: pass
    human_judgment: false
  - id: D2
    description: "Tapping 'Use this photo' converts the photo via convertAndRotatePhoto then POSTs via useRecognizeBottle; on success the owner lands on AddEditIngredientView with prefilled name/category/note and a low-confidence warning banner when confidence is below LOW_CONFIDENCE_THRESHOLD (BOTTLE-02, BOTTLE-03)"
    requirement: "BOTTLE-02"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/IngredientsTab.test.tsx#selecting a photo and tapping \"Use this photo\" on a successful recognition lands on the prefilled AddEditIngredientView (BOTTLE-01/02/03)"
        status: pass
    human_judgment: false
  - id: D3
    description: "A failed conversion or recognition call lands the owner on AddEditIngredientView with recognitionError set and no prefilled fields; the owner can still fill in and save manually (BOTTLE-04)"
    requirement: "BOTTLE-04"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/IngredientsTab.test.tsx#a failed recognition call lands on AddEditIngredientView with recognitionError set and an empty form (BOTTLE-04)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Tapping Retake on the preview screen discards the photo and re-opens the file picker without ever opening AddEditIngredientView (D-03)"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/IngredientsTab.test.tsx#tapping \"Retake\" on the preview screen discards the photo and re-opens the file picker without ever opening AddEditIngredientView (D-03)"
        status: pass
    human_judgment: false
  - id: D5
    description: "The manual Add Ingredient entry point is fully unaffected by any prior scan attempt — no prefilled/confidenceWarning/recognitionError state ever leaks into a manual add or edit session"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/IngredientsTab.test.tsx#a manual \"Add Ingredient\" after a completed scan never inherits stale prefilled/banner state"
        status: pass
    human_judgment: false
  - id: D6
    description: "The loading state passed to ScanBottleView is true for the whole conversion+recognition round-trip, so a second tap on Use this photo before the first request settles is a no-op (T-06-07)"
    verification:
      - kind: unit
        ref: "recognizeBottle.isPending guard in handleUsePhoto (apps/barback/src/components/IngredientsTab.tsx), exercised indirectly by the happy-path test; no dedicated double-tap-race unit test written"
        status: unknown
    human_judgment: true
    rationale: "The state-layer isPending guard is implemented and reads correctly, but no test drives two concurrent handleUsePhoto invocations to prove the second call is genuinely a no-op (would require a controllable/delayed mock mutation) — this concurrency edge case is proven by code inspection, not a dedicated test, so it should get a human look during phase UAT rather than auto-pass."
  - id: D7
    description: "Real-device iOS Safari verification that HEIC photos with EXIF orientation 6/8 are actually recognized correctly end-to-end (flagged as outstanding by Plan 06-02's SUMMARY)"
    verification: []
    human_judgment: true
    rationale: "Carried over from Plan 06-02: jsdom has no real canvas/HEIC decoder, so unit tests (including this plan's, which use plain JPEG fixtures) only prove the code path logic, not real-world iOS Safari rendering fidelity. Still outstanding — recommend explicit real-device UAT before declaring Phase 6 fully done."

duration: 6min
completed: 2026-08-21
status: complete
---

# Phase 06 Plan 04: Scan Bottle End-to-End Wiring Summary

**IngredientsTab now owns a full list/scan-preview/add state machine wiring the hidden file input, convertAndRotatePhoto, useRecognizeBottle, ScanBottleView, and AddEditIngredientView's AI-prefill props — closing the phase's vertical slice from tap-to-scan through prefilled-form-save or graceful manual-entry fallback.**

## Performance

- **Duration:** 6 min
- **Started:** 2026-08-21T10:58:38-05:00
- **Completed:** 2026-08-21T11:04:36-05:00
- **Tasks:** 2
- **Files modified:** 2

## Accomplishments

- `IngredientsTab` extended from a two-state (`list`/`add`) container into a three-state machine (`list`/`scan-preview`/`add`), with a hidden `<input type=file>`, `photoFile`/`recognitionResult` state, and five new handlers (`handleScanBottle`, `handlePhotoSelected`, `handleUsePhoto`, `handleRetake`, `handleScanBack`) wiring `convertAndRotatePhoto` + `useRecognizeBottle` end-to-end (BOTTLE-01, BOTTLE-02, BOTTLE-05)
- `AddEditIngredientView`'s `prefilled`/`confidenceWarning`/`recognitionError` props now computed live from `recognitionResult`, replacing Plan 06-03's Rule 3 stub (`onScanBottle={() => {}}`) with the real flow (BOTTLE-03, BOTTLE-04)
- Retake, preview-Back, and manual Add/Edit entry points all correctly clear `photoFile`/`recognitionResult` so no stale scan state ever leaks into a later manual session (D-03, phase's manual-flow-isolation guarantee)
- 5 new component tests added to `IngredientsTab.test.tsx` (happy path, recognition failure, retake, pre-call back, manual-flow isolation) — all 8 IngredientsTab cases (3 pre-existing + 5 new) pass, 109 tests pass across the full `apps/barback` suite, and `tsc --noEmit` compiles cleanly

## Task Commits

Each task was committed atomically:

1. **Task 1: Scan Bottle entry point, preview routing, and successful recognition to prefilled form** - `154b843` (feat)
2. **Task 2: Failure fallback, retake/back state resets, and manual-flow isolation** - `5dd5ef3` (test)

**Plan metadata:** this SUMMARY commit (docs)

## Files Created/Modified

- `apps/barback/src/components/IngredientsTab.tsx` - hidden file input, `scan-preview` view state, `photoFile`/`recognitionResult` state, five new handlers, `AddEditIngredientView`/`SearchFilterBar` full prop wiring (replaces Plan 06-03's stub)
- `apps/barback/src/components/IngredientsTab.test.tsx` - 5 new test cases (happy path, recognition failure, retake, pre-call back, manual-flow isolation) added to the 3 pre-existing regression tests

## Decisions Made

- Implemented `handleRetake`/`handleScanBack` fully in Task 1's commit (the plan's stated Task 2 scope) rather than stubbing them as no-ops first, since the whole five-handler state machine shares the same `photoFile`/`recognitionResult` state and was more cohesive to write in one pass than an intentionally incomplete intermediate. Task 2's commit adds the test coverage for that already-present behavior instead of new code — see Deviations below.
- Hidden `<input type=file>` is rendered unconditionally at the top of the component's returned fragment (not only inside the `list` view's JSX) so `fileInputRef.current` stays a live DOM node across every view transition — required for `handleRetake`'s synchronous re-open `.click()` call, which fires in the same tick as `setView('list')`, before React re-renders.
- `heic2any` mocked at the module boundary in `IngredientsTab.test.tsx`, mirroring `imageConversion.test.ts`'s existing precedent — jsdom has no `Worker` global and `heic2any`'s package top-level references it at import time, so any test importing (transitively) `convertAndRotatePhoto` throws on import unless mocked, even though this file's fixtures are all plain JPEGs that never enter the HEIC branch.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `packages/shared/dist` was unbuilt, breaking `@my-bar/shared` resolution in tests**
- **Found during:** Task 1, first test run
- **Issue:** `pnpm --filter barback test -- IngredientsTab` failed to resolve `@my-bar/shared` (and 3 unrelated pre-existing test files failed the same way) — the shared package's TypeScript build output didn't exist in this worktree.
- **Fix:** Ran `pnpm --filter @my-bar/shared build` to produce `packages/shared/dist`.
- **Files modified:** none (build output only, gitignored)
- **Verification:** All 22 test files subsequently resolved `@my-bar/shared` correctly.
- **Committed in:** N/A (build artifact, not a source change; gitignored)

**2. [Rule 3 - Blocking] `heic2any`'s module-level `Worker` reference crashed test import in jsdom**
- **Found during:** Task 1, second test run
- **Issue:** After the `packages/shared` build fix, `IngredientsTab.test.tsx` still failed with `ReferenceError: Worker is not defined`, thrown from `heic2any`'s package code at import time (not call time) — jsdom has no `Worker` global.
- **Fix:** Added `vi.mock('heic2any', () => ({ default: vi.fn() }))` to `IngredientsTab.test.tsx`, matching the identical mock already present in `imageConversion.test.ts`.
- **Files modified:** `apps/barback/src/components/IngredientsTab.test.tsx`
- **Verification:** All 22 test files pass, 109 tests total.
- **Committed in:** `154b843` (Task 1 commit)

---

**Total deviations:** 2 auto-fixed (both Rule 3 — blocking, environment/build setup issues, not code bugs)
**Impact on plan:** No scope or behavior impact — both were pre-existing environment gaps (unbuilt shared package, jsdom's missing `Worker` global colliding with a vendored library's module-level code) that had to be resolved before any test in this file could even import successfully. No production code was touched by either fix.

## Issues Encountered

None beyond the two auto-fixed environment issues documented above.

## Known Stubs

None. Plan 06-03's `onScanBottle={() => {}}` stub (documented in `06-03-SUMMARY.md`'s Known Stubs section) is fully resolved by this plan's real wiring — verified via `grep -rn "TODO(06-04)"` returning no results.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- The full Scan Bottle vertical slice (BOTTLE-01 through BOTTLE-05) is now wired end-to-end and proven via 8 passing component tests plus a clean `tsc --noEmit` across the whole barback app.
- Two coverage items carry `human_judgment: true` and remain open for phase-level UAT (see `coverage` in this file's frontmatter):
  - D6: the `recognizeBottle.isPending` double-tap guard is implemented and code-reviewed but has no dedicated concurrency test (would need a controllable/delayed mock mutation to drive two overlapping `handleUsePhoto` calls).
  - D7 (carried over from Plan 06-02): real-device iOS Safari verification of HEIC + EXIF-orientation photo recognition — jsdom has no real canvas/HEIC decoder, so this has never been exercised outside mocked unit tests.
- No blockers. This is the phase's final plan — Phase 6 (AI Bottle Photo Recognition) is ready for phase-level UAT/transition.

---
*Phase: 06-ai-bottle-photo-recognition*
*Completed: 2026-08-21*

## Self-Check: PASSED

- FOUND: apps/barback/src/components/IngredientsTab.tsx
- FOUND: apps/barback/src/components/IngredientsTab.test.tsx
- FOUND: commit 154b843
- FOUND: commit 5dd5ef3
