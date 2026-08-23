---
phase: 08-ai-bottle-web-lookup-verification
plan: 01
subsystem: bottle-recognition-api
tags: [claude-vision, web-search, structured-output, ssrf-mitigation, drizzle-migration]
dependency-graph:
  requires: []
  provides:
    - extractBottleViaVisionAndWeb()
    - imageProcessing.ts (fetchAndProcessProductPhoto, isFetchableProductPhotoUrl)
    - ingredients table's 5 new nullable columns (abv, volume, tasting_notes, notes, product_photo)
    - recognizeBottleOutput's webVerified/webSearchPerformed/webSearchError/webResultsFound/productPhoto fields
  affects:
    - Plan 08-02 (ingredients.ts route wiring, ingredient CRUD write path for new columns)
    - Plan 08-03 (AddEditIngredientView.tsx reconciliation UI, note field deprecation)
    - Plan 08-05 (backfill using the same extraction pattern)
tech-stack:
  added:
    - sharp@^0.35.3 (regular dependency, apps/server)
  patterns:
    - "messages.create() + tools + output_config in one call (never messages.parse() with tools — SDK does not support it)"
    - "throws, caller degrades: fetchAndProcessProductPhoto never catches its own errors; extractBottleViaVisionAndWeb wraps it in try/catch and continues without a photo"
key-files:
  created:
    - apps/server/src/utils/imageProcessing.ts
    - apps/server/src/utils/imageProcessing.test.ts
  modified:
    - apps/server/src/db/schema.ts
    - apps/server/src/db/test-helpers.ts
    - packages/shared/src/ingredient.ts
    - packages/shared/src/bottle.ts
    - apps/server/src/routes/bottles.ts
    - apps/server/src/routes/bottles.test.ts
    - apps/server/package.json
decisions:
  - "Checkpoint (migration scope) pre-resolved by user before execution: proceed-now — pushed all 5 columns including product_photo via drizzle-kit push, matching D-04/D-06/D-07/D-11"
  - "ingredient shared schema's 5 new fields made .nullable().optional() (not .nullable()-only as the plan literally specified) so ingredients.ts's existing explicit-column select()s (out of this plan's scope, owned by Plan 08-02) don't break tsc's response-type inference"
  - "Anthropic client cast to the narrow AnthropicVisionClient interface at its declaration in the route handler, since passing the real SDK instance through a typed function parameter triggers full structural checking against its generic create() overloads that TS cannot statically reconcile with a narrow test-injectable interface"
  - "sharp mock in bottles.test.ts moved from per-test vi.doMock() to a hoisted top-level vi.mock() since bottlesRoutes is imported statically and transitively resolves the real 'sharp' before any per-test doMock() could take effect"
metrics:
  duration: 65min
  completed: 2026-08-23
status: complete
actuals:
  tokens: 13700
  tasks: 3
  commits: 2
---

# Phase 8 Plan 1: Web-Search-Verified Bottle Recognition Summary

Extended Phase 6's Claude Vision bottle-recognition pipeline with the native `web_search_20250305` tool in the same API call, added the additive ingredients-table/shared-type foundation, and proved the whole reconciliation flow (label read vs. web-verified values, confidence adjustment, product photo fetch) end-to-end with a TDD-driven tracer task.

## What Was Built

**Task 1 (checkpoint:decision)** — Pre-resolved by the user before this execution run: proceed-now, pushing all 5 new nullable columns to the live `ingredients` table via `drizzle-kit push`, including `product_photo`. Matches the already-locked D-04/D-06/D-07/D-11 scope from `08-CONTEXT.md`. No re-prompt was made; this SUMMARY documents the resolution per the plan's own instructions.

**Task 2 ([BLOCKING] migration)** — Added 5 nullable columns (`abv`, `volume`, `tasting_notes`, `notes`, `product_photo`) to the `ingredients` table in `apps/server/src/db/schema.ts`, mirrored them in `test-helpers.ts`'s hand-written `CREATE TABLE`, and pushed to the live dev database at `./data/my-bar.db` — confirmed via a `PRAGMA table_info` query showing all 6 column names (5 new + legacy `note`). Added matching optional fields to `packages/shared/src/ingredient.ts`'s `ingredientInput`/`ingredient` schemas, additive-only — `note` untouched throughout.

**Task 3 (tracer, TDD)** — `POST /api/bottles/recognize` now calls `messages.create()` (never `messages.parse()`, which doesn't accept `tools`) with the `web_search_20250305` tool capped at `max_uses: 2`, in the same request as the Vision + structured-output call (D-02). New exported functions in `apps/server/src/routes/bottles.ts`:
- `parseWebSearchToolBlocks()` — distinguishes "search never happened" / "search ran, found nothing" (`content: []`) / "search errored" (`error_code`), never collapsing these into one boolean (D-03).
- `adjustConfidenceForWebVerification()` — raises confidence (capped at 1) when every present web-verified field agrees (case-insensitive, trimmed) with its label counterpart, lowers it when any disagree, leaves it unchanged when no web verification happened.
- `extractBottleViaVisionAndWeb()` — ties it together: builds the prompt, calls Claude, parses tool blocks, adjusts confidence, and best-effort fetches a product photo (never blocking the extraction result on photo-fetch failure, D-03).

New `apps/server/src/utils/imageProcessing.ts`:
- `isFetchableProductPhotoUrl()` — SSRF guard (T-08-01): rejects non-http(s) schemes and localhost/private/link-local IP-literal hosts before any fetch is attempted.
- `fetchAndProcessProductPhoto()` — fetches with a 5s timeout and `Content-Length` pre-check, blurs + recompresses via `sharp` (D-05, so a fetched product photo is never stored as a sharp original), and rejects if the processed output exceeds 500KB (T-08-02). Never catches its own errors — the caller decides whether to degrade.

`packages/shared/src/bottle.ts` gained `webVerifiedFields`, `bottleRecognitionExtraction.webVerified`/`.productPhotoUrl` (with `notes` renamed to `tastingNotes` — an internal Claude-output field never exposed under its old name), and `recognizeBottleOutput`'s additive `abv`/`volume`/`tastingNotes`/`webVerified`/`webSearchPerformed`/`webSearchError`/`webResultsFound`/`productPhoto` fields. The existing `note` field is untouched throughout (Plan 08-03's job to migrate frontend consumers off it).

`buildExtractionPrompt()` now instructs Claude to use web search on ambiguous labels/low label quality, verify against official product info, fetch a product photo URL, and populate `webVerified`/`productPhotoUrl` only when it actually searches and finds something.

`POST /recognize` logs one structured pino event (`event: bottle_recognition`) per call with `webSearchPerformed`, `webSearchError`, `confidence`, `categoryMatched`, and `latencyMs`, per `08-AI-SPEC.md` Section 7's production-monitoring pattern.

## Verification

- `pnpm --filter @my-bar/server test` — 158/158 tests pass (37 in `bottles.test.ts`, 9 in `imageProcessing.test.ts`, no regressions in the other 10 test files).
- `pnpm --filter @my-bar/server run build` — tsc clean.
- `pnpm -r build` — full monorepo build clean, including all 3 frontend apps that depend on `@my-bar/shared` (no consumer broken by the additive shared-type changes).
- Live database schema check: `PRAGMA table_info(ingredients)` returns `id,name,category_id,note,in_stock,abv,volume,tasting_notes,notes,product_photo` — all 5 new columns plus the untouched legacy `note`.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1/3 - Blocking issue caused by this task's own change] `ingredient` schema fields made `.nullable().optional()` instead of `.nullable()`-only**
- **Found during:** Task 2
- **Issue:** The plan's literal instruction was to mirror `note`'s `.nullable()` pattern for the 5 new `ingredient` response fields. Doing so broke `pnpm --filter @my-bar/server run build`, because `apps/server/src/routes/ingredients.ts` (out of this plan's file scope — Plan 08-02 owns wiring it) uses explicit-column `select()`s that don't project the 5 new columns, and Fastify's `ZodTypeProvider` infers each handler's required return shape from the response schema — a `.nullable()`-only field is still a required key, so TS flagged every `ingredients.ts` route handler's return value as missing properties.
- **Fix:** Made the 5 new `ingredient` fields `.nullable().optional()` instead, so a response that omits them entirely still validates. Zero changes needed to `ingredients.ts`, consistent with this whole plan's additive-only, no-consumer-breaks philosophy.
- **Files modified:** `packages/shared/src/ingredient.ts`
- **Commit:** b82d8ea

**2. [Rule 3 - Blocking issue] Anthropic client cast to `AnthropicVisionClient` at declaration**
- **Found during:** Task 3, GREEN phase
- **Issue:** `pnpm --filter @my-bar/server run build` failed: passing the union-typed `opts.anthropicClient ?? getAnthropicClient()` variable into `extractBottleViaVisionAndWeb(client: AnthropicVisionClient, ...)` triggers a full structural assignability check between the real `Anthropic` SDK class and the narrow test-injectable interface — TS cannot reconcile the SDK's generic, overloaded `create()` signature with the interface's simplified one, even though the real client does return `parsed_output` at runtime when `output_config` is set.
- **Fix:** Added an explicit `as AnthropicVisionClient` cast where the client is resolved, documented inline.
- **Files modified:** `apps/server/src/routes/bottles.ts`
- **Commit:** feb1d17

**3. [Rule 3 - Blocking issue] `bottles.test.ts`'s sharp mock moved from per-test `vi.doMock()` to hoisted `vi.mock()`**
- **Found during:** Task 3, GREEN phase
- **Issue:** `bottlesRoutes` is imported statically at the top of `bottles.test.ts` and transitively imports the real `sharp` package (via `imageProcessing.ts`) at module load time — a per-test `vi.doMock('sharp', ...)` call inside a test body executes too late to affect that already-resolved static import chain, so the "includes a base64 productPhoto" test kept receiving `productPhoto: undefined`.
- **Fix:** Moved the sharp mock to a hoisted, file-level `vi.mock('sharp', ...)` call. Only the one test that actually triggers a photo fetch exercises this mock; all other tests are unaffected.
- **Files modified:** `apps/server/src/routes/bottles.test.ts`
- **Commit:** feb1d17

### Not a deviation, but worth noting

`packages/shared`'s built `dist/` output had to be rebuilt (`pnpm --filter @my-bar/shared run build`) partway through Task 3 — `apps/server` resolves `@my-bar/shared` via its workspace `dist/` output (declared in `package.json`'s `main`/`types` fields), not directly from `src/`, so editing `bottle.ts` alone left the test run against stale compiled output until the rebuild. `dist/` is gitignored, so this required no commit — noted here only because it cost a debugging round-trip during execution.

## Known Stubs

None. The endpoint is a real, production-quality implementation with real `<verify>` coverage — no placeholder data, no hardcoded empty responses.

## Threat Flags

None beyond what the plan's own threat model already covers (T-08-01 through T-08-05, T-08-SC) — all were implemented as specified: SSRF guard before any fetch, output-size cap post-processing, generic 500 with no raw error leakage, both label and web values always present on disagreement (never auto-merged), additive-only migration, and `sharp` already verdicted OK/Approved in `08-RESEARCH.md`'s Package Legitimacy Audit.

## Self-Check: PASSED

- FOUND: apps/server/src/utils/imageProcessing.ts
- FOUND: apps/server/src/utils/imageProcessing.test.ts
- FOUND: apps/server/src/db/schema.ts (modified)
- FOUND: apps/server/src/db/test-helpers.ts (modified)
- FOUND: packages/shared/src/ingredient.ts (modified)
- FOUND: packages/shared/src/bottle.ts (modified)
- FOUND: apps/server/src/routes/bottles.ts (modified)
- FOUND: apps/server/src/routes/bottles.test.ts (modified)
- FOUND commit b82d8ea: feat(08-01): additive ingredients-table migration + shared ingredient contract
- FOUND commit 0f39022: test(08-01): add failing tests for web-search-verified bottle recognition
- FOUND commit feb1d17: feat(08-01): web-search-verified bottle recognition (extractBottleViaVisionAndWeb)

## TDD Gate Compliance

Task 3 (`tdd="true"`) followed the RED/GREEN cycle correctly:
- RED gate: commit `0f39022` (`test(08-01): ...`) — 21/29 `bottles.test.ts` assertions and 9/9 `imageProcessing.test.ts` assertions failed at this commit, confirmed before committing.
- GREEN gate: commit `feb1d17` (`feat(08-01): ...`) — all 158 server tests pass, confirmed after committing.
- No REFACTOR commit was needed — no post-GREEN cleanup changed behavior.
