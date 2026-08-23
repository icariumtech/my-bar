---
phase: 08-ai-bottle-web-lookup-verification
plan: 05
subsystem: bottle-backfill
tags: [claude-web-search, structured-output, fastify, react, tdd, reconciliation-ui]

dependency-graph:
  requires:
    - phase: 08-ai-bottle-web-lookup-verification (Plan 08-01)
      provides: webVerifiedFields, parseWebSearchToolBlocks, fetchAndProcessProductPhoto, AnthropicVisionClient interface, messages.create()+tools pattern
    - phase: 08-ai-bottle-web-lookup-verification (Plan 08-02)
      provides: PATCH /api/ingredients/:id field-accepting contract (abv/volume/tastingNotes/notes/productPhoto)
    - phase: 08-ai-bottle-web-lookup-verification (Plan 08-03)
      provides: ReconciliationField.tsx component
  provides:
    - "POST /api/bottles/backfill (read-only text-only web-verification lookup over already-inventoried ingredients)"
    - "verifyBottleViaWebSearch() / buildWebOnlyLookupPrompt()"
    - "useBackfillBottles() hook"
    - "BackfillReviewView.tsx (owner-approved bulk apply, reuses ReconciliationField)"
    - "SettingsTab's 'Look Up Bottles Online' trigger"
  affects: []

tech-stack:
  added: []
  patterns:
    - "Text-only messages.create() call (no image content block) reusing the same tools/output_config/parseWebSearchToolBlocks machinery as the photo-based extraction path — the only structural difference from extractBottleViaVisionAndWeb is the absence of the image block"
    - "Per-item try/catch inside a sequential for...of loop, degrading one row to a fallback shape on failure rather than aborting the batch or failing the whole request (D-03 extended to a bulk endpoint)"
    - "Omit-not-default PATCH construction: a field is only ever included in the patch object when the owner explicitly picked 'web' for it — conditional spread, never an explicit 'set to current value', so unreviewed fields are structurally impossible to touch"

key-files:
  created:
    - apps/barback/src/api/useBackfillBottles.ts
    - apps/barback/src/components/views/BackfillReviewView.tsx
    - apps/barback/src/components/views/BackfillReviewView.test.tsx
  modified:
    - packages/shared/src/bottle.ts
    - apps/server/src/routes/bottles.ts
    - apps/server/src/routes/bottles.test.ts
    - apps/barback/src/components/SettingsTab.tsx
    - apps/barback/src/components/SettingsTab.test.tsx

decisions:
  - "A backfill result whose webVerified is present but with zero fields actually differing from the ingredient's current values is treated the same as the 'no new info' fallback (Label only — no new info found, no Apply button) — the plan's <behavior> text only explicitly specified the two extremes (at-least-one-differing-field vs. !webSearchPerformed/error/undefined); the all-fields-agree case falls between them and rendering an Apply button that would submit an empty PATCH (which the shared ingredientPatch schema's refine() rejects) would be a dead-end UI, so it was folded into the same fallback"
  - "Apply is additionally disabled client-side when the constructed patch object would be empty (no field explicitly picked 'web' and no photo accepted) — a defensive guard against submitting a PATCH that the shared ingredientPatch schema's 'at least one field must be provided' refine() would reject with a 400"
  - "A discovered product photo's accept/skip state defaults to accepted (photoAccepted starts true) — mirrors AddEditIngredientView's Plan 08-03 precedent of always registering a fetched photo for submission by default, with an explicit 'Skip' action to opt out rather than an explicit opt-in"

requirements-completed: [D-01, D-03, D-06, D-07]

coverage:
  - id: D1
    description: "POST /api/bottles/backfill runs a text-only (no photo) web-search verification lookup over already-inventoried ingredients, is read-only against the ingredients table, and never aborts the batch when one ingredient's lookup fails"
    requirement: "D-07/D-03"
    verification:
      - kind: unit
        ref: "apps/server/src/routes/bottles.test.ts#POST /api/bottles/backfill (5 tests: batch results, text-only content array, ingredientIds filtering, per-item failure isolation, read-only DB behavior)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The owner reviews each field-level disagreement (reusing ReconciliationField) and only explicitly-approved fields are ever written, through the existing PATCH /api/ingredients/:id path — never a silent bulk override"
    requirement: "D-01 (bulk scale)"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/views/BackfillReviewView.test.tsx#renders a reconciliation Alert for a differing field and Apply sends only the explicitly-accepted field"
        status: pass
      - kind: unit
        ref: "apps/barback/src/components/views/BackfillReviewView.test.tsx#a result with webSearchPerformed: false renders Label only fallback with no Apply button and no fetch calls"
        status: pass
    human_judgment: false
  - id: D3
    description: "SettingsTab's 'Look Up Bottles Online' button triggers the backfill batch and switches to the review screen on success"
    requirement: "D-07 (trigger)"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/SettingsTab.test.tsx#clicking Look Up Bottles Online POSTs to /api/bottles/backfill and switches away from the menu"
        status: pass
    human_judgment: false

metrics:
  duration: 45min
  completed: 2026-08-23
status: complete
actuals:
  tokens: 8982
  tasks: 2
  commits: 4
---

# Phase 8 Plan 5: Backfill Bottle Lookup — Read-Only Batch Endpoint + Owner-Approved Review UI Summary

Closed out D-07: a manual, owner-triggered backfill pass that runs a text-only (no photo) web-search verification lookup over already-inventoried ingredients, and a review screen — reusing Plan 08-03's `ReconciliationField` — where the owner approves each field before anything is written, mirroring D-01's "never silent override" at bulk scale.

## What Was Built

**Task 1 (TDD)** — `packages/shared/src/bottle.ts` gained `webOnlyVerificationExtraction`, `backfillBottlesInput`, `backfillBottleResult`, and `backfillBottlesOutput` (reusing `webVerifiedFields`, not redefining it). `apps/server/src/routes/bottles.ts` gained:
- `buildWebOnlyLookupPrompt(name, category)` — asks Claude to web-search-verify an already-known bottle identity and populate `webVerified`/`productPhotoUrl` only when it finds something useful.
- `verifyBottleViaWebSearch(client, name, category, logger)` — the same `messages.create()` + `tools: [web_search_20250305]` + `zodOutputFormat` pattern as `extractBottleViaVisionAndWeb`, but with a text-only `content` array (no image block) — the one structural difference. A refusal or missing parse degrades to "nothing found" rather than throwing, since a refusal on a text-only verification prompt should never fail a whole batch item.
- `POST /api/bottles/backfill` — reads all ingredients (or the given `ingredientIds`) joined with their category name, calls `verifyBottleViaWebSearch` once per ingredient sequentially (never `Promise.all`, matching 08-AI-SPEC.md Section 4b's cost/rate-limit rationale), and wraps each call in a try/catch that pushes a `webSearchPerformed: false` fallback row on failure rather than aborting the batch or failing the whole request. The route never calls `db.update(ingredients)`/`db.insert(ingredients)` — confirmed by a `grep` showing zero matches in the file.

**Task 2 (TDD)** — `apps/barback/src/api/useBackfillBottles.ts`: a `useMutation` POSTing to `/bottles/backfill`, mirroring `useRecognizeBottle.ts`'s exact ephemeral (no cache invalidation) pattern. `apps/barback/src/components/views/BackfillReviewView.tsx`: for each result with a matching `Ingredient`, a `BackfillReviewRow` subcomponent renders one `ReconciliationField` per differing field (name/abv/volume/tastingNotes) with local per-row `useState` choice tracking; "Apply" calls `useUpdateIngredient`'s `mutateAsync` with a patch object built by conditional spread — a field is only ever included when the owner explicitly picked "web" for it, so unreviewed fields are structurally impossible to touch (never "included but set to the current value"). A discovered product photo renders with "Use this photo"/"Skip" buttons (defaults to accepted). A result with no new info (not performed, errored, or `webVerified` undefined — or present but every field agrees) renders a plain "Label only — no new info found" fallback with no Apply button. `apps/barback/src/components/SettingsTab.tsx` extended its `view` union with `'backfill-review'` and added a third menu button, "Look Up Bottles Online", styled identically to the existing Categories/Glassware buttons, that triggers `useBackfillBottles().mutate()` and switches views on success.

## Task Commits

Each task followed TDD RED → GREEN:

1. **Task 1 RED: failing tests for POST /api/bottles/backfill** — `77d00ab` (test)
2. **Task 1 GREEN: verifyBottleViaWebSearch() + POST /api/bottles/backfill** — `b3d333f` (feat)
3. **Task 2 RED: failing tests for BackfillReviewView + SettingsTab trigger** — `e6cfa55` (test)
4. **Task 2 GREEN: BackfillReviewView + SettingsTab trigger** — `3faac49` (feat)

_No REFACTOR commits were needed — each GREEN implementation required no post-hoc cleanup._

## Verification

- `pnpm --filter @my-bar/server test routes/bottles.test.ts` — 34/34 pass (29 pre-existing + 5 new backfill tests).
- `pnpm --filter @my-bar/server run build` — tsc clean.
- `pnpm --filter @my-bar/barback test` — 178/178 pass, full suite, no regressions.
- `pnpm --filter @my-bar/barback run build` — tsc + vite build clean.
- `pnpm -r build` — full monorepo build clean across all 5 workspace projects (shared, server, barback, bartender, patron) — the first point in Phase 8 a full monorepo build could be meaningfully checked end-to-end, since this is the last plan touching `bottles.ts`/`bottle.ts`.
- `grep -n "db.update(ingredients)\|db.insert(ingredients)" apps/server/src/routes/bottles.ts` — zero matches, confirming the backfill route adds no write paths.

Pre-existing, unrelated failures (2, in `apps/server/src/staticBundleFreshness.test.ts`, about the bartender frontend's `dist/` staleness) appear in the full `@my-bar/server` suite run but are out of this plan's file scope — same issue already noted in Plan 08-02's SUMMARY, caused by no frontend build having run yet in a fresh worktree at that point in the checkout sequence.

## Files Created/Modified

- `packages/shared/src/bottle.ts` — `webOnlyVerificationExtraction`/`backfillBottlesInput`/`backfillBottleResult`/`backfillBottlesOutput` schemas + inferred types
- `apps/server/src/routes/bottles.ts` — `buildWebOnlyLookupPrompt`, `verifyBottleViaWebSearch`, `POST /backfill` route registration
- `apps/server/src/routes/bottles.test.ts` — 5 new tests under `describe('POST /api/bottles/backfill', ...)`
- `apps/barback/src/api/useBackfillBottles.ts` — new ephemeral mutation hook
- `apps/barback/src/components/views/BackfillReviewView.tsx` — new review screen + `BackfillReviewRow` subcomponent + `hasNewInfo`/`fieldDiffers` helpers
- `apps/barback/src/components/views/BackfillReviewView.test.tsx` — 2 new tests
- `apps/barback/src/components/SettingsTab.tsx` — `'backfill-review'` view branch + "Look Up Bottles Online" button
- `apps/barback/src/components/SettingsTab.test.tsx` — extended fetch stub + 1 new test

## Deviations from Plan

### Auto-fixed Issues

None — no bugs or blocking issues were encountered requiring Rule 1/3 fixes.

**1. [Rule 2 - filling underspecified behavior] "No differing field" case folded into the Label-only fallback**
- **Found during:** Task 2 implementation
- **Issue:** The plan's `<behavior>` clause explicitly covers two cases — "at least one differing field" (reconciliation row) and "`!webSearchPerformed || webSearchError || webVerified` undefined" (Label-only fallback) — but not the case where `webSearchPerformed` is true, no error, `webVerified` is present, yet every present field happens to already match the ingredient's current value (nothing to reconcile). Rendering a reconciliation row with an Apply button in that case would let the owner submit an empty PATCH body, which `packages/shared/src/ingredient.ts`'s `ingredientPatch` schema rejects via its `.refine()` ("At least one field must be provided") — a guaranteed 400 with no useful action for the owner to take.
- **Fix:** A shared `hasNewInfo(result, ingredient)` helper folds this case into the same "Label only — no new info found" fallback used for the two explicitly-specified cases, keeping the row-level render decision and the header's "N of M ingredients have new info" summary count in agreement.
- **Files modified:** `apps/barback/src/components/views/BackfillReviewView.tsx`
- **Commit:** `3faac49`

### Not a deviation, but worth noting

Client-side, the "Apply" button is additionally disabled when the constructed patch object would be empty (owner opened the row but picked no field and skipped/had no photo) — a defensive guard against the same empty-PATCH 400 described above, applied at the UI layer rather than only relying on the fallback-row logic to prevent it.

## Known Stubs

None. Both the backend endpoint and the frontend review screen are real, production-quality implementations with real `<verify>` coverage — no placeholder data, no hardcoded empty responses.

## Threat Flags

None beyond what the plan's own threat model already covers (T-08-11, T-08-12) — both implemented exactly as specified: the backfill route never writes to `ingredients` (confirmed via grep), and every write flows through the existing owner-confirmed `PATCH /api/ingredients/:id` path, one explicitly-approved field at a time.

## Self-Check: PASSED

- FOUND: packages/shared/src/bottle.ts (modified)
- FOUND: apps/server/src/routes/bottles.ts (modified)
- FOUND: apps/server/src/routes/bottles.test.ts (modified)
- FOUND: apps/barback/src/api/useBackfillBottles.ts
- FOUND: apps/barback/src/components/views/BackfillReviewView.tsx
- FOUND: apps/barback/src/components/views/BackfillReviewView.test.tsx
- FOUND: apps/barback/src/components/SettingsTab.tsx (modified)
- FOUND: apps/barback/src/components/SettingsTab.test.tsx (modified)
- FOUND commit 77d00ab: test(08-05): add failing tests for POST /api/bottles/backfill
- FOUND commit b3d333f: feat(08-05): verifyBottleViaWebSearch() + POST /api/bottles/backfill
- FOUND commit e6cfa55: test(08-05): add failing tests for BackfillReviewView + SettingsTab trigger
- FOUND commit 3faac49: feat(08-05): BackfillReviewView + SettingsTab "Look Up Bottles Online" trigger

## TDD Gate Compliance

Both tasks (`tdd="true"`) followed the RED/GREEN cycle correctly:
- Task 1 RED gate: commit `77d00ab` — 4/5 new backfill tests failed (404, route did not yet exist), confirmed before committing; 30 pre-existing tests still passed.
- Task 1 GREEN gate: commit `b3d333f` — all 34/34 `bottles.test.ts` tests pass, confirmed after committing.
- Task 2 RED gate: commit `e6cfa55` — `BackfillReviewView.test.tsx` failed to import the not-yet-existing component; `SettingsTab.test.tsx`'s new test failed to find the not-yet-existing button, confirmed before committing.
- Task 2 GREEN gate: commit `3faac49` — all 4/4 new/extended tests pass, confirmed after committing; full `@my-bar/barback` suite (178/178) also confirmed green.
- No REFACTOR commits were needed for either task.

---
*Phase: 08-ai-bottle-web-lookup-verification*
*Completed: 2026-08-23*
