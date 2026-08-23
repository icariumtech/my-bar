---
phase: 08-ai-bottle-web-lookup-verification
plan: 04
subsystem: eval-tooling
tags: [eval-harness, live-api, reference-dataset, non-ci]
dependency-graph:
  requires:
    - extractBottleViaVisionAndWeb() (Plan 08-01)
  provides:
    - apps/server/scripts/eval-bottle-lookup.ts (manual live-API eval harness, `pnpm --filter server eval:bottles`)
    - apps/server/scripts/fixtures/bottle-eval-set.json (15-entry placeholder reference-dataset scaffold)
    - apps/server/scripts/fixtures/README.md (owner setup instructions)
  affects: []
tech-stack:
  added: []
  patterns:
    - "Standalone script under apps/server/scripts/, invoked via tsx (same pattern as db:seed), never compiled by the main tsc build (tsconfig's include is scoped to src/ only) and never wired into CI"
    - "AnthropicVisionClient cast via `as unknown as` when the source value has no union member already matching the target interface (contrast with bottles.ts's direct cast from a union type)"
key-files:
  created:
    - apps/server/scripts/eval-bottle-lookup.ts
    - apps/server/scripts/fixtures/bottle-eval-set.json
    - apps/server/scripts/fixtures/README.md
  modified:
    - apps/server/package.json
    - .gitignore
decisions:
  - "garbage-01 (the non-bottle/garbage-photo refusal check) gets expectWebResult: true, per the plan's acceptance criteria wording ('every other entry has expectWebResult: true') — only discontinued-* entries are false"
  - "Added apps/server/scripts/fixtures/photos/ to the root .gitignore proactively (T-08-10 mitigation) even though the directory doesn't exist yet — prevents an accidental future commit of real bottle photos the moment the owner creates it"
metrics:
  duration: 15min
  completed: 2026-08-23
status: complete
actuals:
  tokens: 2814
  tasks: 2
  commits: 2
---

# Phase 8 Plan 4: Bottle Recognition Eval Tooling Summary

Committed the manual, non-CI live-API eval harness and its 15-entry placeholder reference-dataset scaffold that 08-AI-SPEC.md Section 5 designs as this phase's "Eval Tooling" — a script the owner runs by hand against real, self-photographed bottles to sanity-check `extractBottleViaVisionAndWeb()` scan quality before a release.

## What Was Built

**Task 1** — `apps/server/scripts/eval-bottle-lookup.ts`: reads `EvalCase[]` from `scripts/fixtures/bottle-eval-set.json`, then for each case reads the photo file, base64-encodes it, and calls `extractBottleViaVisionAndWeb(client, photoBase64, [])` (the real function from Plan 08-01, imported directly — not a reimplementation). Cases run sequentially via `for...of` + `await` (never `Promise.all`), matching 08-AI-SPEC.md Section 4b's guidance to avoid bursting the live Anthropic API. Each case produces a result row (`nameMatch`, `categoryMatch`, `webSearchPerformed`, `webSearchExpectedButMissing`, `webSearchError`, `confidence`) printed via `console.table()` at the end — the script never auto-scores pass/fail, since per-field value accuracy is explicitly a "Human" measurement in the AI-SPEC's own rubric (the owner compares against the physical bottle). Added `"eval:bottles": "tsx scripts/eval-bottle-lookup.ts"` to `apps/server/package.json`, alongside the existing `db:seed`/`dev` entries that already use `tsx`.

The script imports the real, non-test-injected `getAnthropicClient()` and casts its return value to the route's exported `AnthropicVisionClient` interface via `as unknown as` — `bottles.ts`'s own cast works as a direct `as` because it casts from a union type that already includes `AnthropicVisionClient`; here `getAnthropicClient()` returns the concrete `Anthropic` SDK type with no such union, so a double-cast through `unknown` is required. Verified this compiles cleanly under the repo's exact strict/NodeNext compiler options (manually invoked outside `tsc -p tsconfig.json`, since `tsconfig.json`'s `include` is scoped to `src/` only and never picks up `scripts/` — matching the pre-existing `db:seed` script, which is likewise never type-checked by the main build).

**Task 2** — `apps/server/scripts/fixtures/bottle-eval-set.json`: 15 `EvalCase`-shaped placeholder entries matching AI-SPEC Section 5's exact composition — 5 `clear-*` (happy path), 4 `ambiguous-*` (abbreviated/ambiguous labels), 3 `worn-*` (worn/damaged labels), 2 `discontinued-*` (`expectWebResult: false`, expected zero web results), 1 `garbage-01` (non-bottle refusal check, `expectWebResult: true` per the plan's own acceptance-criteria wording). Every `expected` field is an obviously-placeholder string (`REPLACE_WITH_REAL_NAME` etc.) and every `photoPath` points to a not-yet-existing `scripts/fixtures/photos/<id>.jpg` — no real bottle names or binary photo data committed. `apps/server/scripts/fixtures/README.md` documents the owner's setup flow: photograph 15 real bottles matching the composition, save under `scripts/fixtures/photos/` (added to the root `.gitignore`, T-08-10), fill in real `expected` values, run `pnpm --filter server eval:bottles`.

## Verification

- `pnpm --filter @my-bar/server run build` — tsc clean, no regressions (ran after both tasks).
- Manual strict/NodeNext `tsc --noEmit` check of `eval-bottle-lookup.ts` in isolation (since the main build's `tsconfig.json` doesn't include `scripts/`) — compiles cleanly, no `any`-typed escape beyond the documented `AnthropicVisionClient` cast.
- `grep -n "eval:bottles" apps/server/package.json` — found.
- `grep -n "Promise.all" apps/server/scripts/eval-bottle-lookup.ts` — no matches (sequential processing confirmed).
- `grep -n "eval-bottle-lookup\|eval:bottles" .github/workflows/docker-publish.yml` — no matches (confirmed non-CI).
- `node -e "..."` composition check — 15 total entries; 5 clear/4 ambiguous/3 worn/2 discontinued/1 garbage; all `discontinued-*` have `expectWebResult: false`; every other entry has `expectWebResult: true`.
- `apps/server/scripts/fixtures/README.md` exists, mentions the 15-bottle composition and the `pnpm --filter server eval:bottles` command.
- `git status --porcelain apps/server/scripts/fixtures/` at commit time showed only the two new text files — no binary image files committed.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking issue] `AnthropicVisionClient` cast needed `as unknown as`, not a direct `as`**
- **Found during:** Task 1, manual strict-mode type-check of the new script
- **Issue:** `bottles.ts`'s existing `(opts.anthropicClient ?? getAnthropicClient()) as AnthropicVisionClient` cast works as a direct `as` only because the source expression is a union type that already includes `AnthropicVisionClient` as one branch. This script calls `getAnthropicClient()` directly, which returns the concrete `Anthropic` SDK class with no such union — TypeScript's "insufficient overlap" check (TS2352) rejected a direct cast.
- **Fix:** Cast through `unknown` first (`getAnthropicClient() as unknown as AnthropicVisionClient`), documented inline with the reasoning for the discrepancy from `bottles.ts`'s pattern.
- **Files modified:** `apps/server/scripts/eval-bottle-lookup.ts`
- **Commit:** bfcf987

Or otherwise: no other deviations — plan executed as written, including the `garbage-01` `expectWebResult: true` decision, which follows the plan's own acceptance-criteria wording literally.

## Known Stubs

None that block this plan's goal. The fixture JSON is *intentionally* a placeholder scaffold — that is the plan's explicit deliverable (08-AI-SPEC.md Section 5 states dataset creation is a manual, owner-driven step using their own inventory, not something this plan can commit real data for). `scripts/fixtures/photos/` does not yet exist and is gitignored by design; the owner populates both the photos and the `expected` values before first running `eval:bottles`.

## Threat Flags

None beyond what the plan's own threat model (T-08-10) already covers — implemented as specified: no real bottle photos or binary image data committed, `.gitignore` updated proactively to block a future accidental commit of the photos directory.

## Self-Check: PASSED

- FOUND: apps/server/scripts/eval-bottle-lookup.ts
- FOUND: apps/server/scripts/fixtures/bottle-eval-set.json
- FOUND: apps/server/scripts/fixtures/README.md
- FOUND: apps/server/package.json (modified, `eval:bottles` script present)
- FOUND: .gitignore (modified, `apps/server/scripts/fixtures/photos/` pattern present)
- FOUND commit bfcf987: feat(08-04): eval-bottle-lookup.ts live-API harness
- FOUND commit ffdf73d: feat(08-04): reference-dataset fixture scaffold
