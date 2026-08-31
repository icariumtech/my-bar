---
status: complete
---

# Quick Task 260826-go7: Busy indicator + cancel for recipe extraction

**Plan:** 260826-go7-PLAN.md
**Tasks:** 1/1 complete
**Commit:** `f47cd00` — feat(quick-260826-go7): add busy indicator + cancel to recipe extraction

## What changed

- `apps/barback/src/components/views/AddEditRecipeView.tsx`:
  - Added antd `Spin` import.
  - Added `extractionAttemptRef`, a monotonic counter bumped on every new extraction attempt and on cancel, compared after each `await` before applying a result — discards any cancelled or superseded response deterministically (a plain boolean cancel flag would not be race-safe if the user starts a second extraction before a cancelled one's response lands).
  - Guarded `handleFetchUrl` and `handlePhotoSelected` with attempt-id checks.
  - Added `handleCancelExtraction`, which calls the active mutation's `reset()` to immediately flip `isPending` back to `false` (client-side "ignore the result" cancellation — no `AbortController`/`AbortSignal` threading through the Fastify route; the in-flight request is left to finish server-side and its response is simply discarded).
  - Added an `isExtracting`-gated busy row (Spin + label + Cancel button) rendered between the Import/Scan button row and the extraction-error `Alert`, shared by both the "Import from URL" and "Scan Photo" flows since they're mutually exclusive.

- `apps/barback/src/components/views/AddEditRecipeView.test.tsx`:
  - Added two new tests covering cancel-then-discard for the URL and photo extraction paths, using the file's existing deferred-fetch-mock pattern.

## Deviation (Rule 1 — bug fix, no production-code impact)

The plan's context assumed `mutation.reset()` triggers a synchronous re-render. Tracing the installed `@tanstack/query-core@5.101.4` source showed the `MutationObserver`'s store-change notification is actually batched via `setTimeout(0)` (`notifyManager`'s `scheduleFn`). Fixed the two new tests to `await waitFor(...)` immediately after clicking Cancel (still strictly before the deferred fetch resolves) instead of asserting synchronously. No production code changed as a result of this — test-only fix.

## Verification

- `pnpm --filter @my-bar/barback test`: 223/223 pass.
- `tsc --noEmit` and `vite build`: clean.
