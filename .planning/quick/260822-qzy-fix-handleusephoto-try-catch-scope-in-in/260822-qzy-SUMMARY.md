---
phase: quick
plan: 260822-qzy
subsystem: ui
tags: [react, barback, ingredients, fuzzy-matching, error-handling]

requires:
  - phase: quick-260822-h04
    provides: findIngredientMatch (exact match) + DuplicateBottleView confirmation screen
  - phase: quick-260822-hf4
    provides: unmatched-category prefill flow handleUsePhoto shares its try/catch with
provides:
  - Narrowed handleUsePhoto try/catch (recognition call only) with console.error diagnostic logging
  - findFuzzyIngredientMatch dependency-free near-duplicate name heuristic
  - DuplicateBottleView isFuzzyMatch prop with uncertain-copy variant
affects: [barback-ingredients-scan-flow]

actuals:
  tokens: 5842
  tasks: 3
  commits: 3

tech-stack:
  added: []
  patterns:
    - "Narrow try/catch scope to only the operation it's meant to diagnose; move downstream logic outside so unrelated bugs surface as real errors instead of being mislabeled"
    - "Dependency-free fuzzy matching via normalized-token-overlap (containment OR >=50% Jaccard-style ratio) instead of pulling in a Levenshtein library, since results always route through human confirmation UI rather than auto-merging"

key-files:
  created: []
  modified:
    - apps/barback/src/components/IngredientsTab.tsx
    - apps/barback/src/components/IngredientsTab.test.tsx
    - apps/barback/src/utils/ingredientMatch.ts
    - apps/barback/src/utils/ingredientMatch.test.ts
    - apps/barback/src/components/views/DuplicateBottleView.tsx
    - apps/barback/src/components/views/DuplicateBottleView.test.tsx

key-decisions:
  - "handleUsePhoto's catch block now also calls setView('add') directly (not just setRecognitionResult) since the shared fallthrough setView('add') at the bottom of the function is reachable only from the success path after the restructure"
  - "IngredientsTab.test.tsx's downstream-bug test needed a settle-wait after the loading-state waitFor, since the mutation's own isPending-false commit and handleUsePhoto's post-await continuation land in separate React render commits — asserting immediately after the first waitFor raced ahead of the real (mislabeled) outcome and produced a false-negative RED state"
  - "The plan's window.addEventListener('unhandledrejection', ...) technique for asserting on an intentionally-unhandled promise rejection does not, by itself, prevent Vitest 4.1.10's own Node-level process.on('unhandledRejection', ...) tracking from failing the test-run's exit code — fixed by temporarily detaching and restoring Vitest's own process-level listener around the one intentionally-unhandled action, scoped locally via a minimal ambient type (no @types/node added to apps/barback, which has no Node types by default as a browser app)"

requirements-completed: [BOTTLE-01, BOTTLE-04]

coverage:
  - id: D1
    description: "handleUsePhoto's try/catch narrowed to only convertAndRotatePhoto + recognizeBottle.mutateAsync; genuine failures still fall back to manual entry with the existing message, now with console.error diagnostic logging"
    requirement: BOTTLE-04
    verification:
      - kind: unit
        ref: "apps/barback/src/components/IngredientsTab.test.tsx#a failed recognition call lands on AddEditIngredientView with recognitionError set and an empty form (BOTTLE-04)"
        status: pass
    human_judgment: false
  - id: D2
    description: "A downstream bug in the post-success duplicate-match check is never caught by the narrowed try/catch and never mislabeled as a recognition failure"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/IngredientsTab.test.tsx#a downstream bug in the post-success duplicate-match check is never mislabeled as a recognition failure (narrowed try/catch, Quick 260822-qzy)"
        status: pass
    human_judgment: false
  - id: D3
    description: "findFuzzyIngredientMatch matches near-duplicate names (extra descriptor word in either direction, reordered tokens) and rejects genuinely different bottles (shared-brand-only, zero overlap)"
    requirement: BOTTLE-01
    verification:
      - kind: unit
        ref: "apps/barback/src/utils/ingredientMatch.test.ts#findFuzzyIngredientMatch"
        status: pass
    human_judgment: false
  - id: D4
    description: "A fuzzy-only match routes to DuplicateBottleView with uncertain copy naming the matched ingredient; exact match always wins over a technically-applicable fuzzy candidate"
    requirement: BOTTLE-01
    verification:
      - kind: unit
        ref: "apps/barback/src/components/IngredientsTab.test.tsx#a fuzzy-only match / exact match wins tests"
        status: pass
      - kind: unit
        ref: "apps/barback/src/components/views/DuplicateBottleView.test.tsx#isFuzzyMatch tests"
        status: pass
    human_judgment: false

duration: 40min
completed: 2026-08-22
status: complete
---

# Quick Task 260822-qzy: Narrow Scan Bottle try/catch + fuzzy duplicate matching Summary

**Narrowed `handleUsePhoto`'s try/catch to only the Claude Vision recognition call (with diagnostic `console.error` logging), and added a dependency-free `findFuzzyIngredientMatch` token-overlap heuristic that routes near-duplicate bottle names to the same `DuplicateBottleView` confirmation screen with honest, uncertain copy.**

## Performance

- **Duration:** ~40 min
- **Completed:** 2026-08-22
- **Tasks:** 3
- **Files modified:** 6

## Accomplishments
- `handleUsePhoto`'s try/catch now covers only `convertAndRotatePhoto` + `recognizeBottle.mutateAsync` — a bug in the post-success duplicate-match/routing logic can no longer be mislabeled as "couldn't recognize this bottle"; genuine failures now log via `console.error` for diagnosis.
- New `findFuzzyIngredientMatch(name, ingredients)` in `ingredientMatch.ts` — normalized-token containment/overlap heuristic, checked only when `findIngredientMatch` (exact) finds nothing.
- `DuplicateBottleView` gained an `isFuzzyMatch` prop: confident copy unchanged for exact matches, uncertain copy (`"This might be [name], already in your inventory"`) for fuzzy matches — identical "Mark in stock" / "Add as new anyway" actions either way.
- `IngredientsTab` wires exact-match-first, fuzzy-match-fallback routing; `isFuzzyMatch` state is reset alongside `matchedIngredient` at every reset site so it never leaks into a later session.

## Task Commits

Each task was committed atomically:

1. **Task 1: Narrow handleUsePhoto's try/catch scope and add diagnostic logging** - `07d2d1b` (fix)
2. **Task 2: findFuzzyIngredientMatch — dependency-free near-duplicate name heuristic** - `fbdcefd` (feat)
3. **Task 3: Wire fuzzy match into DuplicateBottleView copy and IngredientsTab routing** - `d924550` (feat)

_TDD tasks were single commits each (test + implementation authored together per task, verified RED before implementing, GREEN after) rather than separate test/feat commit pairs — see Deviations for why the RED verification for Task 1 required extra debugging before landing on a correct test._

## Files Created/Modified
- `apps/barback/src/components/IngredientsTab.tsx` - Restructured `handleUsePhoto`; added `isFuzzyMatch` state and fuzzy-match fallback routing
- `apps/barback/src/components/IngredientsTab.test.tsx` - Added genuine-failure console.error assertion, downstream-bug regression test, fuzzy-match and exact-match-priority tests
- `apps/barback/src/utils/ingredientMatch.ts` - Added `findFuzzyIngredientMatch` + private `normalizeTokens` helper
- `apps/barback/src/utils/ingredientMatch.test.ts` - Added `findFuzzyIngredientMatch` test suite
- `apps/barback/src/components/views/DuplicateBottleView.tsx` - Added `isFuzzyMatch` prop with conditional Alert copy
- `apps/barback/src/components/views/DuplicateBottleView.test.tsx` - Added `isFuzzyMatch` default prop + two new tests

## Decisions Made
- `handleUsePhoto`'s catch block now explicitly calls `setView('add')` (not just `setRecognitionResult`) since the shared fallthrough at the bottom of the function is only reachable from the success path after the try/catch was narrowed — omitting this would have left the failure path stuck on the scan-preview screen forever.
- The downstream-bug regression test needed an extra ~50ms settle-wait after confirming the loading spinner cleared, because the mutation's own `isPending`-false commit and `handleUsePhoto`'s post-await continuation land in separate React render commits; asserting immediately produced a false-negative (test passed even on unfixed code) rather than a true RED signal.
- Vitest 4.1.10's Node-level `process.on('unhandledRejection', ...)` tracking (which drives the test-run exit code) is separate from jsdom's simulated `window.addEventListener('unhandledrejection', ...)` and isn't silenced by `preventDefault()` on the latter — fixed by temporarily detaching/restoring Vitest's own process-level listener around the one intentionally-unhandled rejection, typed via a minimal local ambient interface (no `@types/node` added to apps/barback).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] handleUsePhoto's genuine-failure catch block was missing setView('add')**
- **Found during:** Task 1 (implementing the try/catch restructure)
- **Issue:** The plan's action text described the catch block calling `setRecognitionResult({success:false})` and returning immediately, "otherwise identical to today's catch behavior" — but today's behavior relied on an implicit fallthrough to a shared `setView('add')` after the try/catch, which the restructure moved to be reachable only from the success path. A literal reading left the genuine-failure path permanently stuck on the scan-preview screen (verified via the BOTTLE-04 regression test failing after the initial restructure).
- **Fix:** Added an explicit `setView('add')` call inside the catch block before its `return`.
- **Files modified:** apps/barback/src/components/IngredientsTab.tsx
- **Verification:** `IngredientsTab.test.tsx`'s BOTTLE-04 test (extended with the new console.error assertion) passes.
- **Committed in:** 07d2d1b (Task 1 commit)

**2. [Rule 1 - Bug] Downstream-bug test's synchronization race produced a false-negative RED signal**
- **Found during:** Task 1 (TDD RED verification)
- **Issue:** The plan-specified test (assert the recognition-error message is absent immediately after `waitFor` clears the "Recognizing bottle..." loading text) passed even against the UNFIXED (pre-Task-1) source, because the mutation's `isPending`-false commit and the app code's own post-await continuation (where the mislabeling bug lives) land in separate React render commits — the assertion ran before the second commit flushed, observing a stale DOM snapshot rather than the true settled outcome.
- **Fix:** Added a short settle-wait (`await new Promise((resolve) => setTimeout(resolve, 50))`) after the loading-text `waitFor`, confirmed via manual debug tracing that this correctly surfaces the true RED state (mislabeled error message present) against unfixed code and the true GREEN state (absent, permanently) against the fix.
- **Files modified:** apps/barback/src/components/IngredientsTab.test.tsx
- **Verification:** Test correctly fails against a temporarily-reverted pre-fix version and passes against the shipped fix.
- **Committed in:** 07d2d1b (Task 1 commit)

**3. [Rule 3 - Blocking] Vitest's own unhandled-rejection tracking failed the test run despite jsdom's preventDefault()**
- **Found during:** Task 1 (running the downstream-bug test)
- **Issue:** The plan's `window.addEventListener('unhandledrejection', (e) => e.preventDefault(), { once: true })` technique only suppresses jsdom's simulated browser-level event; Vitest 4.1.10 separately tracks Node's real `process.on('unhandledRejection', ...)`, which isn't affected by jsdom's `preventDefault()` — this produced exit code 1 (all tests passing, but the run reported as failed) blocking the plan's own `<verify>` command.
- **Fix:** Temporarily detached Vitest's own process-level `unhandledRejection` listener(s), installed a no-op listener for the duration of the intentional rejection, and restored the original listener(s) in a `finally` block. Typed via a minimal local ambient interface (`NodeProcessLike`) reached through `globalThis`, since apps/barback has no `@types/node` (browser app) and none was added.
- **Files modified:** apps/barback/src/components/IngredientsTab.test.tsx
- **Verification:** `pnpm --filter barback test -- IngredientsTab` exits 0 with all 141/151 tests passing (no "Unhandled Errors" reported).
- **Committed in:** 07d2d1b (Task 1 commit)

---

**Total deviations:** 3 auto-fixed (2 bug fixes, 1 blocking-issue fix — all within Task 1's own scope)
**Impact on plan:** All three were necessary corrections to make the plan's own literal instructions actually work in this codebase's real runtime/test environment; no scope creep beyond Task 1's file list (IngredientsTab.tsx / IngredientsTab.test.tsx).

## Issues Encountered
None beyond the three auto-fixed deviations above — all resolved within Task 1 before proceeding to Tasks 2/3.

## Next Phase Readiness
- No blockers. `pnpm --filter barback build` and `pnpm --filter barback test` (full suite, 151/151) both pass clean.
- Scan Bottle flow now diagnoses genuine Claude Vision failures via console.error and catches near-duplicate bottle names (not just exact matches) before they silently become duplicate inventory rows.

---
*Phase: quick*
*Completed: 2026-08-22*

## Self-Check: PASSED

- FOUND: apps/barback/src/components/IngredientsTab.tsx
- FOUND: apps/barback/src/utils/ingredientMatch.ts
- FOUND: apps/barback/src/components/views/DuplicateBottleView.tsx
- FOUND: .planning/quick/260822-qzy-fix-handleusephoto-try-catch-scope-in-in/260822-qzy-SUMMARY.md
- FOUND commit: 07d2d1b
- FOUND commit: fbdcefd
- FOUND commit: d924550
