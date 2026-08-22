---
phase: quick
plan: 260822-gru
subsystem: ui
tags: [react, vite, vitest, canvas, image-processing, barback]

requires:
  - phase: 06-ai-bottle-photo-recognition
    provides: convertAndRotatePhoto client-side photo pipeline (BOTTLE-05), recognizeBottle mutation flow in IngredientsTab.tsx
provides:
  - rotateBase64Jpeg now degrades to the unrotated base64 on any internal canvas failure instead of rejecting
  - convertAndRotatePhoto's "never throws" contract now holds end-to-end (rotation step included, not just EXIF-read)
affects: [barback, bottle-scan, image-conversion]

actuals:
  tokens: 1072
  tasks: 1
  commits: 2

tech-stack:
  added: []
  patterns:
    - "rotateBase64Jpeg's canvas-failure branches resolve(base64) + console.error instead of reject() — same 'never crash the flow, degrade gracefully' contract already used by the sibling EXIF-read try/catch"

key-files:
  created: []
  modified:
    - apps/barback/src/utils/imageConversion.ts
    - apps/barback/src/utils/imageConversion.test.ts

key-decisions:
  - "rotateBase64Jpeg's Promise executor dropped the reject parameter entirely (resolve-only) so every internal failure branch is structurally forced to resolve — no reject call site can be reintroduced by accident"
  - "Extended the graceful-degradation contract one step further than the plan's three named failure points: blobToBase64's re-encode step (previously reject-piped) also now resolves(base64) + logs, closing the one remaining reject path in the function"

patterns-established:
  - "Canvas/image-processing failures in the photo pipeline degrade to the pre-processing input (unrotated base64) rather than rejecting, always logged via console.error with the failing branch + degrees for diagnosis"

requirements-completed: [BOTTLE-05]

coverage:
  - id: D1
    description: "rotateBase64Jpeg resolves with the unrotated base64 (never rejects) when Image.onerror fires during canvas rotation, and logs the failure via console.error"
    requirement: "BOTTLE-05"
    verification:
      - kind: unit
        ref: "apps/barback/src/utils/imageConversion.test.ts#convertAndRotatePhoto > degrades to the unrotated base64 (never rejects) when canvas rotation fails via Image.onerror"
        status: pass
    human_judgment: false
  - id: D2
    description: "Pre-existing rotation behavior (no-rotation-needed, successful orientation-6 rotation, missing/unreadable EXIF) unaffected by the fix"
    verification:
      - kind: unit
        ref: "apps/barback/src/utils/imageConversion.test.ts (3 pre-existing tests, all still passing)"
        status: pass
    human_judgment: false

duration: 20min
completed: 2026-08-22
status: complete
---

# Quick Task 260822-gru: Fix rotateBase64Jpeg canvas-failure rejection Summary

**`rotateBase64Jpeg` now degrades to the unrotated base64 on any internal canvas failure (Image.onerror, missing 2D context, null `toBlob` output, or a failed re-encode) instead of rejecting — closing the live bug where a rotation failure skipped the loading spinner and jumped straight to "couldn't recognize this bottle" with no request ever sent.**

## Performance

- **Duration:** ~20 min
- **Completed:** 2026-08-22
- **Tasks:** 1
- **Files modified:** 2

## Accomplishments
- `rotateBase64Jpeg`'s `Promise` executor no longer accepts a `reject` callback — every internal failure branch (Image.onerror, missing 2D context, null `toBlob` output, and the previously-unhandled `blobToBase64` re-encode failure) resolves with the original unrotated base64 string instead
- Each fallback branch logs via `console.error` with the specific failure description and the requested rotation `degrees`, so a real occurrence is diagnosable from browser devtools without any photo bytes or EXIF data ever being logged
- `convertAndRotatePhoto`'s documented "never throws for image-processing issues" contract now holds end-to-end (previously true only for the EXIF-read step)
- Added a new unit test (`imageConversion.test.ts`) that forces `Image.onerror` during a required rotation and asserts the result equals the unrotated baseline and that `console.error` was called — following strict TDD (RED commit added the failing test first, GREEN commit made it pass)
- All 4 pre-existing tests in the same file continue to pass unchanged (no-rotation-needed, successful orientation-6 rotation, HEIC conversion, missing/unreadable EXIF)

## Task Commits

Each task was committed atomically (TDD RED → GREEN):

1. **Task 1 (RED): add failing test for rotateBase64Jpeg canvas-failure degradation** - `5edeab9` (test)
2. **Task 1 (GREEN): rotateBase64Jpeg degrades to unrotated photo on canvas failure** - `fee0198` (feat)

_No refactor commit needed — the resulting code was already clean (explicit early-returns per failure branch, consistent console.error + resolve(base64) pattern)._

## Files Created/Modified
- `apps/barback/src/utils/imageConversion.ts` - `rotateBase64Jpeg`'s executor changed from `(resolve, reject)` to `(resolve)` only; all four internal failure points (Image.onerror, missing 2D context, null toBlob output, blobToBase64 re-encode failure) now log via console.error and resolve(base64) instead of rejecting
- `apps/barback/src/utils/imageConversion.test.ts` - added a new test that mocks a failing `Image` (onerror fires instead of onload) during a required rotation and asserts convertAndRotatePhoto resolves with the unrotated baseline base64 while logging via console.error

## Decisions Made
- Extended the fix one step beyond the plan's three explicitly-named failure points: the plan's action section called out that the trailing `blobToBase64(rotatedBlob).then(resolve, reject)` success-path call also needed its `reject` argument replaced (since `reject` is no longer in scope after removing it from the executor parameters) — implemented exactly as specified, so all four internal failure paths (not just the three named in the bug report) now resolve gracefully instead of rejecting.

## Deviations from Plan

None - plan executed exactly as written. The plan's `<action>` block explicitly anticipated and specified the `blobToBase64` re-encode fallback (not just the three headline failure points), so implementing it is not a deviation.

## Issues Encountered

None for the fix itself. The full `apps/barback` test suite has 4 pre-existing, unrelated failing test files (`TagPicker.test.tsx`, `IngredientsTab.test.tsx`, `RecipesTab.test.tsx`, `AddEditRecipeView.test.tsx`) that fail to resolve the `@my-bar/shared` workspace import inside this git worktree — confirmed present identically before this task's changes (same errors observed during the RED-phase test run, before `imageConversion.ts` was touched). Out of scope per the deviation rules' scope boundary (pre-existing, unrelated to `imageConversion.ts`/`imageConversion.test.ts`); not fixed here. `imageConversion.test.ts` itself: 10/10 tests pass in isolation (`npx vitest run src/utils/imageConversion.test.ts`).

## Next Phase Readiness
- Fix is self-contained to `imageConversion.ts`; no follow-up work required for this bug.
- The 4 pre-existing `@my-bar/shared` resolution failures in this worktree are unrelated tech debt worth a separate investigation (likely a workspace-link/build-order issue specific to git worktrees) but are not blocking for this task.

---
*Phase: quick*
*Completed: 2026-08-22*

## Self-Check: PASSED

- FOUND: apps/barback/src/utils/imageConversion.ts
- FOUND: apps/barback/src/utils/imageConversion.test.ts
- FOUND: .planning/quick/260822-gru-fix-live-bug-sometimes-after-using-a-pho/260822-gru-SUMMARY.md
- FOUND: 5edeab9 (test commit)
- FOUND: fee0198 (feat commit)
