---
phase: quick
plan: 260823-flt
subsystem: barback
tags: [image-processing, canvas, camera, bottle-recognition, jpeg-compression]

requires:
  - phase: quick-260822-gru
    provides: rotation-fallback "never crash the flow" contract in imageConversion.ts, extended by this plan to the unconditional resize path
provides:
  - Unconditional client-side photo resize+recompress before every /api/bottles/recognize upload, bounding freshly-captured camera photos under bottles.ts's 5MB bodyLimit
affects: [barback-scan-bottle, bottles-recognize-endpoint]

actuals:
  tokens: 4850
  tasks: 2
  commits: 3

tech-stack:
  added: []
  patterns:
    - "Canvas resize+rotate composed in one unconditional pass (computeResizedDimensions -> scaled drawImage target), rather than gating canvas entry on whether rotation is needed"

key-files:
  created: []
  modified:
    - apps/barback/src/utils/imageConversion.ts
    - apps/barback/src/utils/imageConversion.test.ts
    - apps/server/src/routes/bottles.ts
    - apps/barback/src/components/IngredientsTab.test.tsx

key-decisions:
  - "MAX_PHOTO_DIMENSION_PX=1800 (longest side), JPEG quality 0.8 — reused the existing quality value from HEIC conversion/rotation re-encode calls rather than introducing a new constant"
  - "computeResizedDimensions caps scale at 1 (Math.min(1, maxDimension/longestSide)) so an already-small/pre-compressed photo is never upscaled"
  - "Rotation (ctx.rotate) stays unconditional even at 0 degrees — a 0-degree rotate is a harmless identity transform, so resize and rotate never need separate gated branches"

patterns-established:
  - "Any test file exercising convertAndRotatePhoto with a real (non-degrees===0-shortcut) fixture must now stub canvas/Image, since canvas is always entered — see IngredientsTab.test.tsx's stubCanvasAndImage() helper for the minimal mock shape"

requirements-completed: [BOTTLE-05]

coverage:
  - id: D1
    description: "A large (4000x3000) freshly-captured photo is resized to fit MAX_PHOTO_DIMENSION_PX=1800 (longest side) before upload, regardless of rotation need"
    requirement: "BOTTLE-05"
    verification:
      - kind: unit
        ref: "apps/barback/src/utils/imageConversion.test.ts#convertAndRotatePhoto > resizes a large photo down to fit the max dimension bound even when no rotation is needed"
        status: pass
      - kind: unit
        ref: "apps/barback/src/utils/imageConversion.test.ts#computeResizedDimensions > computeResizedDimensions(4000, 3000, 1800) -> { width: 1800, height: 1350 }"
        status: pass
    human_judgment: false
  - id: D2
    description: "An already-small/pre-compressed photo is never upscaled"
    requirement: "BOTTLE-05"
    verification:
      - kind: unit
        ref: "apps/barback/src/utils/imageConversion.test.ts#convertAndRotatePhoto > does not upscale an already-small photo"
        status: pass
      - kind: unit
        ref: "apps/barback/src/utils/imageConversion.test.ts#computeResizedDimensions > computeResizedDimensions(100, 200, 1800) -> { width: 100, height: 200 }"
        status: pass
    human_judgment: false
  - id: D3
    description: "Rotation correctness (EXIF orientation 6, 90 degrees) is preserved when composed with resizing in the same canvas pass"
    requirement: "BOTTLE-05"
    verification:
      - kind: unit
        ref: "apps/barback/src/utils/imageConversion.test.ts#convertAndRotatePhoto > resizes AND rotates a large photo in the same canvas pass when both are needed"
        status: pass
    human_judgment: false
  - id: D4
    description: "A canvas/Image failure at any point in the resize+rotate pass degrades gracefully (resolves with best-available base64) instead of rejecting"
    requirement: "BOTTLE-05"
    verification:
      - kind: unit
        ref: "apps/barback/src/utils/imageConversion.test.ts#convertAndRotatePhoto > degrades to the pre-canvas base64 (never rejects) when canvas rotation fails via Image.onerror"
        status: pass
    human_judgment: false
  - id: D5
    description: "A real, freshly-captured full-resolution camera photo reaches Claude Vision instead of being silently 413-rejected (end-to-end confirmation on a physical device)"
    verification: []
    human_judgment: true
    rationale: "No physical camera device available in this execution environment — the fix's live end-to-end effect (no more silent 413 on a real 4-10MB+ camera photo) requires a human with an iPad/phone to confirm via Scan Bottle, per the plan's Manual verification step 3."

duration: 25min
completed: 2026-08-23
status: complete
---

# Quick Task 260823-flt: Fix camera-photo recognition failures Summary

**Every photo passed to `convertAndRotatePhoto` — HEIC or JPEG, rotation-needed or not — now goes through one unconditional canvas resize+recompress pass bounded to 1800px/JPEG-0.8, closing the gap where a no-rotation-needed camera photo (4-10MB+ raw) previously uploaded uncompressed and got silently 413-rejected by `bottles.ts`'s 5MB `bodyLimit`.**

## Performance

- **Duration:** ~25 min
- **Tasks:** 2
- **Files modified:** 4 (3 planned + 1 unplanned test-infra fix)

## Accomplishments
- `computeResizedDimensions(width, height, maxDimension)` — new pure, exported, unit-tested helper that scales an image down to fit a longest-side bound, never upscaling (`Math.min(1, ...)` scale cap)
- `rotateBase64Jpeg` renamed to `resizeAndRotateBase64Jpeg` and broadened to always resize+re-encode via canvas, with rotation composed in the same pass (0-degree rotate is a harmless identity transform, so no separate gate is needed)
- `convertAndRotatePhoto`'s `if (degrees === 0) return base64` bypass removed entirely — every photo is now bounded to `MAX_PHOTO_DIMENSION_PX=1800` before it can reach `POST /api/bottles/recognize`
- `bottles.ts`'s T-06-01 comment updated to document that its `bodyLimit` is now defense-in-depth, not the primary rejection path, for oversized camera photos
- Full `pnpm --filter barback test` suite: 24/24 files, 157/157 tests passing

## Task Commits

Each task followed the TDD RED/GREEN cycle (tdd="true"):

1. **Task 1 — RED:** `6986893` (test) — computeResizedDimensions unit tests + 3 new convertAndRotatePhoto integration tests (large-photo-resize, no-upscale, resize+rotate-combined); confirmed 6 failures against the pre-fix implementation before any implementation change
2. **Task 1 — GREEN:** `da03106` (feat) — MAX_PHOTO_DIMENSION_PX, computeResizedDimensions, resizeAndRotateBase64Jpeg unconditional resize+rotate, convertAndRotatePhoto bypass removed; all Task 1 new tests pass
3. **Task 2:** `86dd572` (fix) — reconciled the 3 pre-existing tests the plan called out, PLUS a 4th pre-existing test and IngredientsTab.test.tsx's canvas/Image mocking gap discovered during full-suite verification (see Deviations); bottles.ts T-06-01 comment updated

**Plan metadata:** (this commit, pending) — docs: complete plan

## Files Created/Modified
- `apps/barback/src/utils/imageConversion.ts` — MAX_PHOTO_DIMENSION_PX constant, computeResizedDimensions export, resizeAndRotateBase64Jpeg (renamed, unconditional), convertAndRotatePhoto bypass removed
- `apps/barback/src/utils/imageConversion.test.ts` — computeResizedDimensions unit tests, 3 new integration tests, 4 reconciled pre-existing tests
- `apps/server/src/routes/bottles.ts` — T-06-01 comment extended to document the client-side compression guarantee
- `apps/barback/src/components/IngredientsTab.test.tsx` — added canvas/Image stubs (`stubCanvasAndImage()`) so the now-unconditional canvas path doesn't hang against jsdom's non-functional Image decoder

## Decisions Made
- Kept `MAX_PHOTO_DIMENSION_PX=1800` and JPEG quality 0.8 exactly as specified in the plan — reuses the existing quality constant already used for HEIC conversion, no new tuning introduced
- Rotation (`ctx.rotate`) stays unconditional (called with `0` when no rotation is needed) rather than adding a conditional branch, per the plan's guidance that a 0-degree rotate is a harmless identity transform

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed a 4th pre-existing test the plan assumed was unaffected**
- **Found during:** Task 2 full-suite verification
- **Issue:** The plan explicitly said `'rotates a JPEG file with orientation 6 via canvas transform'` was "unaffected by this change" and should be left unchanged. This was incorrect: the test captures an `unrotated` baseline by calling `convertAndRotatePhoto` with orientation 1 first, then compares it to a `rotated` result from orientation 6, asserting `rotated !== unrotated`. Under the old pipeline, `unrotated` skipped canvas entirely (returning the raw base64) while `rotated` went through canvas — guaranteeing inequality. Under the new unified pipeline, BOTH calls now enter the same mocked canvas path, and the test's `toBlobSpy` mock always returns the same static `'fake-rotated'` blob regardless of input — so `rotated === unrotated`, and the test failed.
- **Fix:** Removed the baseline-capture call and the now-meaningless equality comparison; rewrote the test to assert the rotation mechanics directly (`ctx.rotate` called with `Math.PI / 2`, `ctx.drawImage` and `toBlobSpy` called, result doesn't start with `data:`) — the same pattern already used for the 3 plan-specified reconciled tests.
- **Files modified:** `apps/barback/src/utils/imageConversion.test.ts`
- **Verification:** `pnpm --filter barback test -- imageConversion` — 16/16 tests pass
- **Committed in:** `86dd572` (Task 2 commit)

**2. [Rule 1/3 - Bug/Blocking] Fixed a test-infrastructure hang in IngredientsTab.test.tsx exposed by the core fix**
- **Found during:** Task 2's required `pnpm --filter barback test` full-suite run
- **Issue:** `IngredientsTab.test.tsx` exercises the real `convertAndRotatePhoto` (not mocked at module level) through its Scan Bottle flow, using fixture photos that always resolve to EXIF orientation 1 (no rotation). Under the OLD pipeline, this always hit the `degrees === 0` early return, so canvas/`Image` were never touched and the test file never needed to mock them. This plan's core fix removes that bypass — canvas is now always entered, which meant `new Image()` (real jsdom `Image`, un-mocked in this file) had its `src` set to a `data:` URI and never fired `onload` (jsdom has no real image decoder), hanging `resizeAndRotateBase64Jpeg`'s promise forever. 11 of the file's tests timed out waiting for UI that never progressed past the "Review photo" preview screen.
- **Fix:** Added a `stubCanvasAndImage()` helper (mirroring `imageConversion.test.ts`'s existing mock shape: `HTMLCanvasElement.prototype.getContext`/`toBlob` spies + a synchronous-`onload` `MockImage` class) and wired it into a new `beforeEach` in the `describe('IngredientsTab', ...)` block, with `vi.restoreAllMocks()` added to the existing `afterEach`.
- **Files modified:** `apps/barback/src/components/IngredientsTab.test.tsx`
- **Verification:** `pnpm --filter barback test -- IngredientsTab` — 20/20 tests pass (previously 11 failing/hanging); full suite confirmed green afterward
- **Committed in:** `86dd572` (Task 2 commit)

---

**Total deviations:** 2 auto-fixed (both Rule 1/3 — test-suite correctness required to satisfy the plan's own Task 2 done criterion: "Full `pnpm --filter barback test` suite passes with 0 failures")
**Impact on plan:** Both fixes were necessary consequences of the plan's own core behavior change (canvas always entered) surfacing gaps in tests the plan text assumed were unaffected. No scope creep beyond what was needed to make the plan's own verification step pass.

## Issues Encountered
- `pnpm --filter server test` (run as due-diligence since `bottles.ts` was touched, though not in the plan's required verification) showed 2 pre-existing, unrelated failures in `staticBundleFreshness.test.ts` — a check comparing `apps/bartender/dist` asset mtimes against source file mtimes, which fails in this fresh worktree because `apps/bartender/dist` was never built (no `pnpm --filter bartender build` run here). Confirmed unrelated to this plan's changes (unrelated file, unrelated subsystem) and out of scope per the Scope Boundary rule — not fixed. `pnpm --filter barback test` (the plan's actual required suite) is fully green.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Fix is complete and fully test-covered; ready for the plan's Manual verification step 3 (a human taking a real, full-resolution camera photo via Scan Bottle on a physical iPad/phone) to confirm the live end-to-end effect
- No blockers for subsequent phase 7 (MCP Server) work — this quick task touched only barback's photo pipeline and server's bottles.ts comment, no schema or API contract changes

---
*Phase: quick*
*Completed: 2026-08-23*

## Self-Check: PASSED

All 4 modified files confirmed present on disk:
- FOUND: apps/barback/src/utils/imageConversion.ts
- FOUND: apps/barback/src/utils/imageConversion.test.ts
- FOUND: apps/server/src/routes/bottles.ts
- FOUND: apps/barback/src/components/IngredientsTab.test.tsx

All 3 task commits confirmed in git log:
- FOUND: 6986893 (test)
- FOUND: da03106 (feat)
- FOUND: 86dd572 (fix)
