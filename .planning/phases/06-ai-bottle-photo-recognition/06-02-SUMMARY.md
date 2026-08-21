---
phase: 06-ai-bottle-photo-recognition
plan: 02
subsystem: ui
tags: [heic2any, piexifjs, exif, canvas, tanstack-query, barback]

requires:
  - phase: 06-01
    provides: "@my-bar/shared RecognizeBottleOutput type/schema, POST /api/bottles/recognize endpoint"
provides:
  - "convertAndRotatePhoto(file) -> Promise<string>: client-side HEIC->JPEG + EXIF-orientation-corrected base64 JPEG, no data: prefix"
  - "rotationDegreesForOrientation(orientation) -> number: pure orientation-to-degrees lookup"
  - "useRecognizeBottle(): TanStack mutation hook wrapping POST /api/bottles/recognize"
affects: [06-04]

actuals:
  tokens: 3765
  tasks: 3
  commits: 2

tech-stack:
  added: [heic2any@0.0.4, piexifjs@1.0.6, "@types/piexifjs@1.0.0"]
  patterns:
    - "Ephemeral TanStack mutation hooks (no query-key cache, no onSettled invalidation) for one-shot prefill results that are never re-read from cache"
    - "blobToBase64 private helper shared by both the direct-passthrough and canvas-rotation code paths in imageConversion.ts, avoiding duplicated FileReader/data-URL-stripping logic"

key-files:
  created:
    - apps/barback/src/utils/imageConversion.ts
    - apps/barback/src/utils/imageConversion.test.ts
    - apps/barback/src/api/useRecognizeBottle.ts
  modified:
    - apps/barback/package.json
    - pnpm-lock.yaml

key-decisions:
  - "heic2any@0.0.4 and piexifjs@1.0.6 (+ @types/piexifjs@1.0.0) approved for install after human review of the Task 1 blocking checkpoint — npm registry + OSV.dev checks (repo match, ~930k/~120k weekly downloads, zero known advisories) supplied as supporting evidence, but the gate=\"blocking-human\" decision itself was never auto-approved even though workflow.auto_advance=true"
  - "convertAndRotatePhoto reads a Blob to base64 via a single shared blobToBase64(FileReader.readAsDataURL + prefix-strip) helper, used identically for the initial JPEG read and the post-rotation re-encode, per the plan's REFACTOR guidance to avoid duplicated base64/Blob-reading logic"

patterns-established:
  - "Client-side image normalization (HEIC->JPEG + EXIF orientation) fully isolated in a pure-function utils module with zero React/hook dependencies, independently unit-testable by mocking only the browser Canvas/Image APIs and the two vendor libraries"

requirements-completed: [BOTTLE-05, BOTTLE-02]

coverage:
  - id: D1
    description: "HEIC/HEIF photos are converted client-side to JPEG via heic2any before any network request; JPEG/PNG photos pass through untouched"
    requirement: "BOTTLE-05"
    verification:
      - kind: unit
        ref: "apps/barback/src/utils/imageConversion.test.ts#converts a HEIC file via heic2any before reading EXIF orientation"
        status: pass
    human_judgment: false
  - id: D2
    description: "EXIF orientation values 3/6/8 are corrected via canvas rotation (180/90/270 degrees) before base64-encoding; no rotation path entered for orientation 1"
    requirement: "BOTTLE-05"
    verification:
      - kind: unit
        ref: "apps/barback/src/utils/imageConversion.test.ts#maps orientation %i to %i degrees"
        status: pass
      - kind: unit
        ref: "apps/barback/src/utils/imageConversion.test.ts#resolves a JPEG file with orientation 1 without entering the canvas rotation path"
        status: pass
      - kind: unit
        ref: "apps/barback/src/utils/imageConversion.test.ts#rotates a JPEG file with orientation 6 via canvas transform"
        status: pass
    human_judgment: false
  - id: D3
    description: "A photo with no/unreadable EXIF data (piexif.load throws) is treated as orientation 1 rather than crashing convertAndRotatePhoto"
    requirement: "BOTTLE-05"
    verification:
      - kind: unit
        ref: "apps/barback/src/utils/imageConversion.test.ts#treats a missing/unreadable EXIF payload as orientation 1 rather than rejecting"
        status: pass
    human_judgment: false
  - id: D4
    description: "useRecognizeBottle POSTs the base64 photo to /api/bottles/recognize and resolves to RecognizeBottleOutput imported from @my-bar/shared, with no local retyping"
    requirement: "BOTTLE-02"
    verification:
      - kind: unit
        ref: "pnpm --filter barback exec tsc --noEmit (no errors attributable to useRecognizeBottle.ts or its RecognizeBottleOutput import)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Real-device iOS Safari verification that HEIC photos with EXIF orientation 6/8 are actually recognized correctly end-to-end (not just unit-tested against mocked Canvas/Image APIs)"
    verification: []
    human_judgment: true
    rationale: "06-RESEARCH.md explicitly flags this as needing real-device verification; jsdom has no real canvas/HEIC decoder, so unit tests only prove the code path logic, not real-world iOS Safari rendering fidelity. Deferred to Plan 06-04's end-to-end wiring / phase UAT."

duration: 12min
completed: 2026-08-21
status: complete
---

# Phase 6 Plan 2: Client-side HEIC/EXIF photo conversion + recognition mutation hook Summary

**convertAndRotatePhoto normalizes any picked photo (HEIC or not, any EXIF orientation 1/3/6/8) into an upright base64 JPEG via heic2any + piexifjs + canvas rotation, and useRecognizeBottle wraps POST /api/bottles/recognize as an ephemeral (no-cache) TanStack mutation.**

## Performance

- **Duration:** 12 min (plus a checkpoint pause awaiting human package-legitimacy approval)
- **Started:** 2026-08-21T15:38:00Z (checkpoint reached)
- **Completed:** 2026-08-21T15:55:30Z
- **Tasks:** 3 (1 checkpoint, 2 implementation)
- **Files modified:** 5 (3 created, 2 modified)

## Accomplishments
- `imageConversion.ts`: `convertAndRotatePhoto(file)` converts HEIC/HEIF to JPEG via heic2any, reads EXIF orientation via piexifjs (missing/unreadable EXIF safely defaults to orientation 1, never throws), and applies canvas rotation for orientations 3/6/8 — proven by 9 passing unit tests (5 pure lookup-table cases + 4 conversion/rotation/HEIC/no-EXIF cases)
- `useRecognizeBottle.ts`: TanStack mutation hook wrapping `POST /api/bottles/recognize`, typed against `RecognizeBottleOutput` from `@my-bar/shared` with zero cache invalidation (ephemeral, one-shot form-prefill result)
- Package-legitimacy checkpoint (heic2any/piexifjs) resolved with human approval, backed by independently-gathered npm registry + OSV.dev vulnerability-database evidence

## Task Commits

Each task was committed atomically:

1. **Task 1: Verify heic2any/piexifjs package legitimacy** — checkpoint:human-verify, approved by project owner (no code commit; evidence-gathering only)
2. **Task 2: HEIC to JPEG conversion + EXIF orientation correction** - `9797562` (test — RED+GREEN combined into one commit, see Deviations)
3. **Task 3: useRecognizeBottle mutation hook** - `34c7499` (feat)

**Plan metadata:** this SUMMARY commit (docs)

## Files Created/Modified
- `apps/barback/src/utils/imageConversion.ts` - `convertAndRotatePhoto`/`rotationDegreesForOrientation`, HEIC→JPEG + EXIF-orientation canvas rotation
- `apps/barback/src/utils/imageConversion.test.ts` - 9 unit tests covering orientation lookup, HEIC passthrough, rotation, and no-EXIF resilience
- `apps/barback/src/api/useRecognizeBottle.ts` - TanStack mutation hook for `POST /api/bottles/recognize`
- `apps/barback/package.json` - adds `heic2any`, `piexifjs` dependencies + `@types/piexifjs` devDependency
- `pnpm-lock.yaml` - lockfile update for the three new packages

## Decisions Made
- Approved heic2any@0.0.4 and piexifjs@1.0.6 (+ @types/piexifjs@1.0.0) for install after the blocking Task 1 checkpoint — human explicitly reviewed npmjs.com listings; I independently supplied npm registry metadata (repo match: `alexcorvi/heic2any`, `hMatoba/piexifjs`), weekly download counts (~930k / ~120k), and a zero-result OSV.dev vulnerability query as supporting evidence, but did not self-approve the `gate="blocking-human"` checkpoint per the executor's non-negotiable package-legitimacy rule
- `blobToBase64` extracted as a single private helper reused by both the "no rotation needed" and "rotated" code paths in `imageConversion.ts`, per the plan's REFACTOR instruction to avoid duplicated base64/Blob-reading logic
- Used `FileReader.readAsDataURL` + prefix-stripping (rather than `arrayBuffer()` + manual base64 encoding) for the base64 conversion path — one of the two explicitly-acceptable approaches named in the plan's `<behavior>` spec

## Deviations from Plan

### Environment Anomaly (not an auto-fix — documented for orchestrator awareness)

**This plan's worktree (`worktree-agent-ae02517f3019b8694`) was unexpectedly shared with the concurrent Plan 06-03 executor agent** — both agents ran in the same directory against the same shared git index and branch ref, rather than each getting an isolated worktree as the parallel-execution design intends. This surfaced as:
- A `git reset --soft HEAD~1` I ran (attempting to split Task 2's RED/GREEN into separate commits) inadvertently moved the *shared* branch ref backward, temporarily orphaning my own commit while the 06-03 agent's concurrent commits landed on top of the rewound point. No work was lost (recovered via `git reflog`/plumbing commands), but this is why Task 2 ended up as one combined test+feat commit instead of two.
- Two later `git commit -- <pathspec>` attempts failed with `pathspec ... did not match any file(s) known to git` because the shared index was being concurrently mutated by the other agent between my `git add` and `git commit` calls.
- Task 3's commit was ultimately created via git plumbing (`read-tree`/`write-tree`/`commit-tree`/`update-ref` with compare-and-swap against a private temporary index) to commit exactly one file without touching the shared working index at all, avoiding any further race.
- No files belonging to Plan 06-03 (`ScanBottleView.tsx`, `SearchFilterBar.tsx`, `IngredientsTab.tsx`, `AddEditIngredientView.test.tsx`, etc.) were read, staged, or committed by this agent at any point — verified via `git show --stat` on both of this plan's commits.

**Impact:** No code-quality or scope impact. Both plans' file sets remained fully disjoint as designed. The only visible artifact is Task 2's TDD RED/GREEN commits being combined (see below) instead of separated.

### Auto-fixed Issues

**1. [Rule 1 - Bug] `useRecognizeBottle.ts` comment accidentally failed its own acceptance-criteria grep**
- **Found during:** Task 3, before commit
- **Issue:** The doc comment explaining "no `onSettled` invalidation" contained the literal string `onSettled`, which made `grep -c "onSettled" apps/barback/src/api/useRecognizeBottle.ts` return `1` instead of the required `0`
- **Fix:** Reworded the comment to describe the same rationale without using the literal token `onSettled`
- **Files modified:** `apps/barback/src/api/useRecognizeBottle.ts`
- **Verification:** `grep -c "onSettled" apps/barback/src/api/useRecognizeBottle.ts` now returns `0`
- **Committed in:** `34c7499` (Task 3 commit)

---

**Total deviations:** 1 auto-fixed (Rule 1), 1 environment anomaly (documented, no fix needed)
**Impact on plan:** Minimal — a self-inflicted grep failure caught and fixed before commit; the shared-worktree anomaly cost extra git-plumbing steps but produced no incorrect commits and no cross-plan file contamination.

## TDD Gate Compliance

Plan frontmatter declares `type: tdd`. Sequence found in git log:
- RED+GREEN combined: `9797562 test(06-02): add HEIC/EXIF conversion tests, then implement convertAndRotatePhoto` — this single commit contains both the failing test (verified failing before implementation was written, per the RED step) and the passing implementation, rather than two separate commits. Caused by the shared-worktree `git reset --soft` incident described above (recovering from it via a second combined commit was safer than risking further index races to split it).
- GREEN gate technically satisfied by the subsequent `34c7499 feat(06-02): useRecognizeBottle TanStack mutation hook` commit, though that commit is Task 3's work, not a strict continuation of Task 2's RED.

**Warning:** the intended clean `test(...)` → `feat(...)` pair for Task 2 specifically was not achieved — both phases of Task 2's cycle are in one commit. The RED step was genuinely run and verified failing (`Failed to resolve import "./imageConversion.js"`) before implementation; this is a git-history granularity gap, not a process-skip.

## Issues Encountered
- See "Environment Anomaly" above — the shared-worktree git contention was the primary friction point of this plan's execution and consumed most of the wall-clock time after the checkpoint approval.

## User Setup Required

None - no external service configuration required. `heic2any`/`piexifjs` are pure client-side npm packages, no environment variables or dashboard setup needed.

## Next Phase Readiness

- `convertAndRotatePhoto` and `useRecognizeBottle` are both ready for Plan 06-04's orchestration layer to wire together (per this plan's stated purpose)
- Real-device iOS Safari verification of HEIC + EXIF-orientation photos (06-RESEARCH.md's flagged risk) remains outstanding — unit tests prove the code path logic against mocked Canvas/Image/heic2any/piexifjs, not real browser behavior. Recommend explicit real-device UAT during Plan 06-04 or phase-level UAT before declaring Phase 6 complete.
- No blockers for Plan 06-04.

---
*Phase: 06-ai-bottle-photo-recognition*
*Completed: 2026-08-21*

## Self-Check: PASSED

- FOUND: apps/barback/src/utils/imageConversion.ts
- FOUND: apps/barback/src/utils/imageConversion.test.ts
- FOUND: apps/barback/src/api/useRecognizeBottle.ts
- FOUND: commit 9797562
- FOUND: commit 34c7499
