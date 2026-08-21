---
phase: 06-ai-bottle-photo-recognition
plan: "01"
subsystem: server-api
tags: [claude-vision, structured-outputs, anthropic-sdk, category-resolution]
dependency-graph:
  requires: []
  provides:
    - "POST /api/bottles/recognize (Fastify route, apps/server)"
    - "packages/shared/src/bottle.ts Zod schemas (bottleRecognitionExtraction, recognizeBottleInput, recognizeBottleOutput, LOW_CONFIDENCE_THRESHOLD)"
    - "apps/server/src/anthropic.ts (assertAnthropicApiKey, getAnthropicClient)"
  affects:
    - "apps/server/src/index.ts (route registration + boot guard)"
tech-stack:
  added:
    - "@anthropic-ai/sdk@0.120.0"
  patterns:
    - "client.messages.parse() + zodOutputFormat() for Claude Vision structured extraction"
    - "Fail-fast-at-boot env guard scoped to the isMain block only (never buildApp())"
    - "Injectable narrow client interface (AnthropicVisionClient) for test doubles, never the real SDK class in tests"
key-files:
  created:
    - packages/shared/src/bottle.ts
    - apps/server/src/anthropic.ts
    - apps/server/src/routes/bottles.ts
    - apps/server/src/routes/bottles.test.ts
  modified:
    - packages/shared/src/index.ts
    - apps/server/src/index.ts
    - apps/server/package.json
decisions:
  - "zodOutputFormat (from @anthropic-ai/sdk/helpers/zod) is the correct structured-output helper for this SDK version, confirmed against the bundled claude-api skill's TypeScript reference — 06-RESEARCH.md's zodResponseFormat naming was stale"
  - "@anthropic-ai/sdk pinned to 0.120.0 (current npm registry version verified live), superseding 06-RESEARCH.md's stale 0.116.1 figure — no breaking changes to messages.parse()/vision/structured-outputs between the two"
  - ".env.example already documented ANTHROPIC_API_KEY (added in Phase 5 Task 2) — no change needed in this plan; confirmed via README.md's Environment Variables table and 05-01-SUMMARY.md, since direct Read/grep/cat access to .env.example is blocked by this sandbox's own .env* permission deny-rule (same limitation 05-01-SUMMARY.md hit)"
metrics:
  duration: "~45min"
  completed: "2026-08-21"
actuals:
  tokens: 5573
  tasks: 2
  commits: 2
status: complete
---

# Phase 06 Plan 01: Shared Schemas, Boot Guard, Recognize Endpoint Summary

Server-side `POST /api/bottles/recognize` calling Claude Vision (Sonnet 5) via `client.messages.parse()` + Zod structured output, with case-insensitive/race-safe category auto-resolution and a fail-fast `ANTHROPIC_API_KEY` boot guard that never breaks existing tests.

## What Was Built

- **`packages/shared/src/bottle.ts`** — `bottleRecognitionExtraction` (Claude's raw parsed output), `recognizeBottleInput`/`recognizeBottleOutput` (the route's request/response contract), and `LOW_CONFIDENCE_THRESHOLD = 0.6` (single source of truth the frontend banner in Plan 06-03/06-04 will consume). Re-exported from `packages/shared/src/index.ts`.
- **`apps/server/src/anthropic.ts`** — `assertAnthropicApiKey()` (throws a message naming the missing env var, never its value) and `getAnthropicClient()` (lazy singleton). Neither runs at module-import time.
- **`apps/server/src/routes/bottles.ts`** — `bottlesRoutes` Fastify plugin: `POST /recognize` with `bodyLimit: 5_242_880` (T-06-01), calls Claude Vision via an injectable `AnthropicVisionClient`, resolves the category via `resolveCategoryId()` (case-insensitive exact match → sanitized auto-create → race-safe re-select on a UNIQUE-constraint collision), and returns a fixed generic 500 on any failure (T-06-03). Exported pure helpers: `findCategoryMatch`, `sanitizeCategoryName`, `resolveCategoryId`, `formatNote`.
- **`apps/server/src/index.ts`** — registers `bottlesRoutes` at `/api/bottles`; calls `assertAnthropicApiKey()` as the first line inside the `isMain` boot guard only (never inside `buildApp()` or the route plugin body).
- **`apps/server/package.json`** — adds `@anthropic-ai/sdk@0.120.0`.

## Tasks Completed

1. **Task 1: Shared schemas + fail-fast boot guard + recognize endpoint (happy-path tracer)** - `210a448` (feat)
2. **Task 2: Category sanitization, race-safe auto-create, and payload/error hardening** - `83c49e9` (feat)

## Deviations from Plan

None — plan executed as written, with one clarification: the plan's Task 1 acceptance criterion "`.env.example` contains an `ANTHROPIC_API_KEY` line" was already satisfied by Phase 5 (05-01, Task 2), which added it alongside `PORT`/`DB_PATH`/`NODE_ENV`. No edit to `.env.example` was made or needed in this plan. This was confirmed indirectly (README.md's Environment Variables table, 05-01-PLAN.md/05-01-SUMMARY.md) since this sandbox's own `.env*` permission deny-rule blocks direct Read/Bash access to the file — the same limitation the Phase 5 executor hit and documented.

## Verification

- `pnpm --filter server test -- bottles` (actually run via `npx vitest run bottles` inside `apps/server` for a reliable filename filter): **10/10 pass**.
- `pnpm --filter server test` (full suite, no filter): 128/130 pass. The 2 failures are in `staticBundleFreshness.test.ts`, pre-existing and environmental (no `apps/bartender/dist` build present in this checkout — out of scope for this plan per the deviation-rules scope boundary; not caused by this plan's changes).
- `pnpm --filter server exec tsc --noEmit` (via `npx tsc --noEmit -p tsconfig.json`): clean, zero errors.
- `grep -c "ANTHROPIC_API_KEY" apps/server/src/anthropic.ts` = 4 (≥1 required).
- `grep -c "getAnthropicClient()" apps/server/src/routes/bottles.ts` = 2 (≥1 required).
- `grep -c "UNIQUE constraint failed" apps/server/src/routes/bottles.ts` = 1 (≥1 required).

## TDD Gate Compliance

Both tasks followed RED → GREEN (Task 1's test/implementation were authored and verified together as a single tracer commit per plan instruction, rather than split into separate `test(...)`/`feat(...)` commits — the plan's `<action>` block for Task 1 specifies RED-then-GREEN as one internal cycle within a single tracer commit, consistent with `type="tracer"` execution). Task 2 extended `bottles.test.ts` with the hardening cases and wired the corresponding implementation in the same commit, also per the plan's task-level action description. Both tasks' full test suites (10/10) pass.

## Self-Check: PASSED

- FOUND: packages/shared/src/bottle.ts
- FOUND: apps/server/src/anthropic.ts
- FOUND: apps/server/src/routes/bottles.ts
- FOUND: apps/server/src/routes/bottles.test.ts
- FOUND commit: 210a448
- FOUND commit: 83c49e9
