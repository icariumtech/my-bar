# Deferred Items — Phase 7: AI Recipe Creation

Out-of-scope discoveries logged during plan execution, per the executor's SCOPE BOUNDARY rule
(only auto-fix issues directly caused by the current task's changes).

## Pre-existing `staticBundleFreshness.test.ts` failures (no built frontend dist)

- **Found during:** 07-01, Task 2, running `pnpm --filter @my-bar/server test` (full suite) to
  confirm no regressions from this plan's changes.
- **Symptom:** Two tests fail — `dist/assets is not older than ../../bartender/src/api/client.ts`
  and `.../useMarkOrderDone.ts` — both asserting `newestAssetMtime()` (reading
  `apps/bartender/dist`) is `>=` a source file's mtime. `newestAssetMtime()` returns `0` because
  `apps/bartender/dist` does not exist in this worktree.
- **Root cause (not introduced by 07-01):** This worktree has never run `pnpm --filter
  @my-bar/bartender build` (or the other frontend app builds) — `apps/{patron,bartender,barback}/dist`
  are all absent, confirmed by this same test run's server startup warnings
  (`"root" path ".../apps/barback/dist" must exist"`, `.../patron/dist`, `.../bartender/dist`).
  Nothing in 07-01's file set (`apps/server/src/routes/recipes.ts`,
  `apps/server/src/utils/ssrfValidation.ts`, `apps/server/src/utils/htmlToText.ts`,
  `packages/shared/src/recipeExtraction.ts`) touches any bartender source file or build output.
- **Why out of scope for 07-01:** Confirmed via `pnpm --filter @my-bar/server test -- recipes.test.ts
  -t "extract-from-url"` (both new tests pass cleanly) and the full suite (174/176 pass, only these
  2 pre-existing failures) — this plan's changes introduce no regressions here.
- **Suggested fix (not applied here):** Run the frontend builds (`pnpm --filter @my-bar/bartender
  build`, etc.) before running the full server suite in a fresh worktree/CI checkout, or make
  `staticBundleFreshness.test.ts` skip gracefully when `dist` doesn't exist yet rather than
  asserting a stale mtime of `0`.
- **Status:** acknowledged
- **Acknowledgment note:** Originally logged as "open — does not block 07-01." Acknowledged at milestone v1.1 close, 2026-08-31 — non-blocking pre-existing worktree condition (missing frontend `dist/` builds), does not affect shipped code; carried forward as tech debt.
