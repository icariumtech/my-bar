---
phase: quick
plan: 260821-qw2
subsystem: ui
tags: [react, barback, file-input, mobile-camera]

# Dependency graph
requires:
  - phase: 06-ai-bottle-photo-recognition
    provides: IngredientsTab's hidden file input + Scan Bottle / Retake flow (BOTTLE-01..04, D-02, D-03)
provides:
  - Hidden Scan Bottle file input now carries capture="environment" alongside accept="image/*"
  - Regression test guarding both the capture hint and the unrestricted gallery-picker path
affects: [barback, ai-bottle-photo-recognition]

actuals:
  tokens: 367
  tasks: 2
  commits: 2

tech-stack:
  added: []
  patterns: []

key-files:
  created: []
  modified:
    - apps/barback/src/components/IngredientsTab.tsx
    - apps/barback/src/components/IngredientsTab.test.tsx

key-decisions:
  - "Added capture=\"environment\" (not the boolean/legacy form, not capture=\"user\") per D-02's explicit wording — rear-camera hint, gallery picker unaffected"

patterns-established: []

requirements-completed: [BOTTLE-01]

coverage:
  - id: D1
    description: "Hidden Scan Bottle file input surfaces a direct camera-capture option on mobile browsers via capture=\"environment\", while the gallery/library picker (accept=\"image/*\") remains available"
    requirement: "BOTTLE-01"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/IngredientsTab.test.tsx#the hidden Scan Bottle file input carries a camera-capture hint without restricting the gallery picker (D-02)"
        status: pass
    human_judgment: true
    rationale: "Automated test proves the DOM attributes are present, but whether Android Chrome/iOS Safari actually surface a direct camera option in their native file-picker UI can only be confirmed by a human on a real mobile device — this is exactly the gap the original bug report identified."

duration: 12min
completed: 2026-08-21
status: complete
---

# Quick Task 260821-qw2: Fix Missing Camera Capture Hint Summary

**Added `capture="environment"` to Barback's hidden Scan Bottle file input, restoring D-02's mobile direct-camera option alongside a regression test guarding the unchanged gallery-picker path.**

## Performance

- **Duration:** 12 min
- **Started:** 2026-08-22T00:13:00Z
- **Completed:** 2026-08-22T00:25:07Z
- **Tasks:** 2
- **Files modified:** 2

## Accomplishments
- Hidden `<input type="file">` in `IngredientsTab.tsx` now carries `capture="environment"` alongside its unchanged `accept="image/*"`, so Android Chrome/iOS Safari offer a direct "take photo" option instead of only the gallery picker
- Single shared input fixes both entry points that call `fileInputRef.current?.click()`: the initial "Scan Bottle" tap and the D-03 "Retake" re-open
- New regression test in `IngredientsTab.test.tsx` asserts both `capture="environment"` and `accept="image/*"` on the hidden input, proving the gallery-picker path (D-02's "no camera-only restriction") stays intact
- Full barback suite verified green: 22 test files, 110 tests passed

## Task Commits

Each task was committed atomically:

1. **Task 1: Add capture="environment" to the hidden Scan Bottle file input** - `5d74658` (fix)
2. **Task 2: Add regression-guard test for both input attributes, then run the full barback suite** - `ee6f5c1` (test)

**Plan metadata:** (recorded by orchestrator after merge)

## Files Created/Modified
- `apps/barback/src/components/IngredientsTab.tsx` - Hidden Scan Bottle file input gains `capture="environment"`
- `apps/barback/src/components/IngredientsTab.test.tsx` - New test asserting `capture`/`accept` attributes on the hidden input

## Decisions Made
- Used `capture="environment"` (rear-facing camera hint), not the legacy boolean form or `capture="user"` — matches D-02's own wording and the bottle-photo use case (photographing a label facing away from the user)

## Deviations from Plan

None - plan executed exactly as written.

The plan's Task 2 action also anticipated a pre-existing environment gap: the worktree's `packages/shared` workspace package had no built `dist/` output, which caused all 4 test files importing `@my-bar/shared` (including `IngredientsTab.test.tsx`) to fail to resolve on the first `pnpm --filter barback test` run. This was a Rule 3 (auto-fix blocking issue) — running `pnpm --filter @my-bar/shared build` (a workspace build step, not a package install) resolved it. No source files were changed by this fix; it produced only gitignored build artifacts, so no additional commit was needed.

## Issues Encountered
- First test run failed on `Failed to resolve import "@my-bar/shared"` across 4 test files (pre-existing worktree state, not caused by this plan's changes) — resolved by building the `@my-bar/shared` workspace package (`pnpm --filter @my-bar/shared build`), after which the full suite passed clean (22/22 files, 110/110 tests).

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Fix is self-contained to one input element; no follow-up work required
- Manual verification on a real Android Chrome / iOS Safari device (per the plan's `<verification>` item 3) is recommended but not automatable — flagged as `human_judgment: true` in coverage above

---
*Phase: quick*
*Completed: 2026-08-21*
