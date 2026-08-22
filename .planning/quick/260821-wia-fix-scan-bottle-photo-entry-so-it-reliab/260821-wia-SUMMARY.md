---
phase: quick
plan: 260821-wia
subsystem: ui
tags: [react, antd, popover, file-input, mobile-camera]

# Dependency graph
requires:
  - phase: 06-ai-bottle-photo-recognition
    provides: ScanBottleView preview flow, handlePhotoSelected/handleUsePhoto/handleRetake, useRecognizeBottle
provides:
  - Two-input (camera + library) hidden-file-input pattern behind an antd Popover choice UI, reusable anywhere else in the app that needs both a camera and a gallery entry point on mobile browsers
affects: [06-ai-bottle-photo-recognition, apps/barback SearchFilterBar/IngredientsTab]

# Actuals (#2632)
actuals:
  tokens: 3850
  tasks: 2
  commits: 2

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Two always-mounted hidden `<input type=\"file\">` elements (one with `capture=\"environment\"`, one with no `capture` attribute at all) behind an explicit choice UI — the only reliable way to offer both camera capture and gallery/library picking on Android, since any single input with a `capture` hint collapses to camera-only there."
    - "antd `Popover` with `trigger=\"click\"` + controlled `open`/`onOpenChange` for a small anchored 2-choice menu, matching the button-footer conventions (`block`, `minHeight: 48`, `gap-sm`) already established by ScanBottleView."

key-files:
  created: []
  modified:
    - apps/barback/src/components/SearchFilterBar.tsx
    - apps/barback/src/components/SearchFilterBar.test.tsx
    - apps/barback/src/components/IngredientsTab.tsx
    - apps/barback/src/components/IngredientsTab.test.tsx

key-decisions:
  - "Split the single hidden file input into two separate always-mounted inputs rather than toggling `capture` dynamically, since React can't conditionally omit an attribute from the same DOM node reliably across re-renders the way two static inputs can"
  - "SearchFilterBar owns only the choice UI (Popover with Take Photo / Choose from Library); IngredientsTab owns the actual file inputs and routing logic — keeps SearchFilterBar's props symmetrical with the two-picker semantics instead of a single ambiguous onScanBottle callback"
  - "lastInputRef (not a derived/computed value) tracks which real input last fired change, so Retake's re-open click targets the exact input the current photo came from, not just 'whichever one happened to be default'"

patterns-established:
  - "Popover-based choice UI as the pattern for any future 'pick one of two related actions from a single button' UX in this codebase (no earlier precedent existed beyond Modal.confirm's single-action confirm)"

requirements-completed: [BOTTLE-01]

coverage:
  - id: D1
    description: "Tapping 'Scan bottle' reveals a Take Photo / Choose from Library choice UI instead of jumping straight into either native picker"
    requirement: "BOTTLE-01"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/SearchFilterBar.test.tsx#tapping \"Scan bottle\" reveals \"Take Photo\" and \"Choose from Library\" choices"
        status: pass
    human_judgment: false
  - id: D2
    description: "Take Photo opens only the camera-capture input; Choose from Library opens only the non-capture (gallery) input"
    requirement: "BOTTLE-01"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/IngredientsTab.test.tsx#tapping \"Scan bottle\" then \"Take Photo\" clicks only the camera-capture input (D-02)"
        status: pass
      - kind: unit
        ref: "apps/barback/src/components/IngredientsTab.test.tsx#tapping \"Scan bottle\" then \"Choose from Library\" clicks only the non-capture input (D-02)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Both photo-selection paths (camera and library) reach the identical ScanBottleView preview -> 'Use this photo' -> prefilled AddEditIngredientView flow"
    requirement: "BOTTLE-01"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/IngredientsTab.test.tsx#selecting a photo via the library (Choose from Library) path also lands on the prefilled AddEditIngredientView (BOTTLE-01)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Retake reopens the same input (camera or library) that the current photo was selected from"
    verification:
      - kind: unit
        ref: 'apps/barback/src/components/IngredientsTab.test.tsx#tapping "Retake" on the preview screen discards the photo and re-opens the file picker without ever opening AddEditIngredientView (D-03)'
        status: pass
    human_judgment: false
  - id: D5
    description: "On a real Android device, tapping 'Scan Bottle' shows the choice, Take Photo opens the camera, Choose from Library opens the gallery (not the camera) — the actual reported regression"
    human_judgment: true
    verification: []
    rationale: "The original bug only manifests in a real mobile browser's native file-picker UI, which jsdom cannot render or drive; unit tests prove the wiring is correct (right input clicked for each choice, correct attributes present) but the live picker behavior needs a human on an Android device to confirm per the plan's own manual verification step."

duration: 12min
completed: 2026-08-21
status: complete
---

# Quick Task 260821-wia: Fix Scan Bottle photo entry so it reliably offers both camera and gallery

**Replaced the single `capture="environment"` hidden file input (which made Android skip straight to the camera and never offer the gallery) with two separate always-mounted hidden inputs behind an antd Popover "Take Photo" / "Choose from Library" choice UI.**

## Performance

- **Duration:** 12 min
- **Started:** 2026-08-21T23:29:00Z
- **Completed:** 2026-08-21T23:33:00Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments
- SearchFilterBar's "Scan bottle" button now opens an antd Popover choice UI ("Take Photo" / "Choose from Library") instead of firing a single callback directly
- IngredientsTab replaced its one `capture="environment"` hidden input with two always-mounted inputs — `cameraInputRef` (capture="environment") and `libraryInputRef` (no capture attribute at all) — eliminating the Android "camera-only" collapse that caused the reported regression
- Retake now reopens whichever of the two inputs the current photo actually came from (`lastInputRef`), instead of always reopening a single input
- Added parity test coverage proving the library-picker path reaches the same successful, prefilled AddEditIngredientView outcome as the camera path

## Task Commits

Each task was committed atomically:

1. **Task 1: SearchFilterBar — Popover choice UI on "Scan Bottle"** - `d3f5ea9` (feat)
2. **Task 2: IngredientsTab — two hidden inputs, wire choices, fix Retake** - `4ab3d96` (feat)

**Plan metadata:** (this commit) `docs(quick-260821-wia): complete scan-bottle camera/library choice UI fix plan`

## Files Created/Modified
- `apps/barback/src/components/SearchFilterBar.tsx` - Scan Bottle button wrapped in an antd Popover; `onScanBottle` prop replaced with `onTakePhoto`/`onChooseFromLibrary`
- `apps/barback/src/components/SearchFilterBar.test.tsx` - choice UI reveal + per-choice prop-call tests
- `apps/barback/src/components/IngredientsTab.tsx` - two hidden inputs (`cameraInputRef`/`libraryInputRef`), `lastInputRef` for Retake, `handleTakePhoto`/`handleChooseFromLibrary` handlers
- `apps/barback/src/components/IngredientsTab.test.tsx` - choice-to-input wiring tests, static capture-attribute assertions, library-path success parity test, updated Retake test

## Decisions Made
- Two static hidden inputs (not one input with a dynamically toggled `capture` attribute) — omitting the `capture` attribute entirely (not `capture={undefined}` or `""`) on the library input is what actually fixes Android's gallery-suppression behavior; a single input can't reliably flip between "has capture" and "has no capture" across renders the way two separate DOM nodes can
- `lastInputRef` set as the first line of `handlePhotoSelected` (both inputs share this one handler via `onChange`) so Retake always targets the exact picker the current photo came from, regardless of which one fired

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Built `@my-bar/shared` before running barback tests**
- **Found during:** Task 1 verification (`pnpm --filter barback test -- SearchFilterBar`)
- **Issue:** `packages/shared/dist` did not exist in this worktree, so any component importing from `@my-bar/shared` (IngredientsTab, RecipesTab, TagPicker, AddEditRecipeView, and their test files) failed to resolve at import time — a pre-existing, out-of-scope build-artifact gap in the worktree, not caused by this plan's changes
- **Fix:** Ran `pnpm --filter @my-bar/shared build` (plain `tsc` compile, no code changes)
- **Files modified:** none (build output only, gitignored)
- **Verification:** Full `pnpm --filter barback test` suite (115 tests, 22 files) passes cleanly afterward
- **Committed in:** N/A — no source changes, build artifact only

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** Necessary to run any test in the suite; no scope creep, no code changes.

## Issues Encountered
None beyond the build-artifact gap above.

## User Setup Required
None - no external service configuration required.

## Known Stubs
None.

## Next Phase Readiness
- Full `apps/barback` test suite passes (115/115) and `tsc --noEmit` is clean
- D5 (live Android Chrome verification that "Take Photo" opens the camera and "Choose from Library" opens the gallery) is the one remaining human-judgment item — recommend a quick manual check on the owner's Android phone before considering the regression fully closed, since this exact live-device behavior is what the prior quick-fix (260821-qw2, `capture="environment"` only) got wrong in a way unit tests alone couldn't catch

## Self-Check: PASSED

- FOUND: apps/barback/src/components/SearchFilterBar.tsx
- FOUND: apps/barback/src/components/SearchFilterBar.test.tsx
- FOUND: apps/barback/src/components/IngredientsTab.tsx
- FOUND: apps/barback/src/components/IngredientsTab.test.tsx
- FOUND commit: d3f5ea9
- FOUND commit: 4ab3d96

---
*Phase: quick*
*Completed: 2026-08-21*
