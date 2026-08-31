---
phase: quick
plan: 260827-v2f
subsystem: recipe-ai-extraction
tags: [ai-prompt, recipe-extraction, confidence-scoring]
dependency-graph:
  requires: []
  provides:
    - "buildRecipeExtractionPrompt confidence guidance for 'top' unit lines"
  affects:
    - apps/server/src/routes/recipes.ts
tech-stack:
  added: []
  patterns:
    - "TDD RED/GREEN cycle for prompt-content assertions (test string presence, not model behavior)"
key-files:
  created: []
  modified:
    - apps/server/src/routes/recipes.ts
    - apps/server/src/routes/recipes.test.ts
decisions:
  - "Appended new confidence-guidance sentences directly to the end of the existing confidence-scoring paragraph (before its trailing \\n\\n) rather than as a separate paragraph, keeping the guidance co-located with the other confidence-scoring instructions Claude reads together."
metrics:
  duration: 6min
  completed: 2026-08-27
status: complete
actuals:
  tokens: 1800
  tasks: 1
  commits: 2
---

# Phase quick Plan 260827-v2f: Extraction prompt clarify top-unit confidence Summary

Added a clarifying instruction to `buildRecipeExtractionPrompt`'s confidence-scoring paragraph telling Claude that using unit "top" (a line with no discrete measured quantity) is not by itself a reason to lower that ingredient's per-ingredient confidence score — closing the gap left by the prior quick task (260827-oqj), which only fixed `unitIsInexactMapping` and left the independent `confidence` field still spuriously low on "top" lines like "Top Lychee Foam" on the live 21st Century recipe.

## What Was Built

`buildRecipeExtractionPrompt` (`apps/server/src/routes/recipes.ts`) now appends the following to the end of its confidence-scoring paragraph, immediately after the existing "score honestly rather than guessing confidently" sentence:

> Using unit "top" is not by itself a reason to lower an ingredient's confidence score: per-ingredient confidence should reflect how certain you are about WHICH ingredient is named, not whether the line has a discrete measured quantity. A "top" line naming an unambiguous, clearly-identified ingredient should receive the same confidence as any other clearly-named ingredient.

No other paragraph (unit-mapping guidance, base-spirit denylist classification, existing-categories suffix) was touched — verified by re-reading the full diff before commit, and by the pre-existing 64 tests in `recipes.test.ts` continuing to pass unchanged.

A new test, `clarifies that using unit "top" is not by itself a reason to lower confidence (quick 260827-v2f)`, was added to the `buildRecipeExtractionPrompt` describe block in `recipes.test.ts`, asserting the returned prompt contains the three key phrases from the new guidance.

## Task Commits

| Task | Type | Commit | Description |
|------|------|--------|-------------|
| 1 (RED) | test | 13612d0 | Added failing test asserting the new confidence guidance text is present |
| 1 (GREEN) | feat | 8628996 | Added the guidance sentences to the confidence-scoring paragraph |

## TDD Gate Compliance

- RED gate: `13612d0` (`test(quick-260827-v2f): ...`) — test added and confirmed failing before implementation.
- GREEN gate: `8628996` (`feat(quick-260827-v2f): ...`) — implementation added, test confirmed passing (65/65 in `recipes.test.ts`).
- REFACTOR gate: not applicable — no refactor was needed after GREEN.

## Deviations from Plan

None - plan executed exactly as written. One single-sentence-group addition to the confidence-scoring paragraph; no other prompt text or mapping logic touched.

### Out-of-Scope Discovery (not fixed, logged only)

`pnpm --filter @my-bar/server test` (full suite) shows 2 pre-existing failures in `src/staticBundleFreshness.test.ts` (`dist/assets is not older than .../bartender/src/api/client.ts` and `.../useMarkOrderDone.ts`). Root cause: this fresh git worktree has never run a frontend build, so `apps/bartender/dist` does not exist (`newestAssetMtime()` returns 0). This is an environment artifact of the isolated worktree, unrelated to this plan's file scope (`apps/server/src/routes/recipes.ts`/`recipes.test.ts`) and pre-existing before this plan's changes — out of scope per the scope-boundary rule, not auto-fixed. `recipes.test.ts` itself passes fully (65/65), and the rest of the suite (13/14 files) passes cleanly.

## Self-Check: PASSED

- FOUND: apps/server/src/routes/recipes.ts (confidence-scoring paragraph updated)
- FOUND: apps/server/src/routes/recipes.test.ts (new test added)
- FOUND: commit 13612d0 (test/RED)
- FOUND: commit 8628996 (feat/GREEN)
