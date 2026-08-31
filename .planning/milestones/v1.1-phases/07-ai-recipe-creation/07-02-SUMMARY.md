---
phase: 07-ai-recipe-creation
plan: 02
subsystem: api
tags: [claude-api, zod, fastify, recipe-extraction, tanstack-query]

requires:
  - phase: 07-ai-recipe-creation (plan 01)
    provides: "extractRecipeViaVision()/mapExtractionToPrefill()/buildRecipeExtractionPrompt(), recipeExtraction/recipeExtractionResponse Zod schemas, AnthropicVisionClient interface reuse"

provides:
  - "POST /api/recipes/extract-from-photo — photo-based recipe extraction reusing Plan 07-01's extraction/mapping functions unchanged"
  - "apps/barback/src/api/useExtractRecipeFromUrl.ts: useExtractRecipeFromUrl() TanStack mutation hook"
  - "apps/barback/src/api/useExtractRecipeFromPhoto.ts: useExtractRecipeFromPhoto() TanStack mutation hook"

affects: [07-04-frontend-recipe-creation-ui]

actuals:
  tokens: 2754
  tasks: 2
  commits: 3

tech-stack:
  added: []
  patterns:
    - "Photo-extraction route is a thin sibling of the URL route — same extractRecipeViaVision()/mapExtractionToPrefill() call, only the content block type differs ({ type: 'image', base64 } vs { type: 'text', text })"
    - "bodyLimit + Zod .max() double-bound is defense-in-depth, not two independently reachable checks — a payload large enough to trip the Zod .max(8_000_000) bound is always ALSO large enough to trip the smaller bodyLimit (5_242_880 bytes) first, so the Zod bound's own correctness is verified as a schema-level unit test, not an HTTP-level '400 not 413' integration test"

key-files:
  created:
    - apps/barback/src/api/useExtractRecipeFromUrl.ts
    - apps/barback/src/api/useExtractRecipeFromPhoto.ts
  modified:
    - apps/server/src/routes/recipes.ts
    - apps/server/src/routes/recipes.test.ts

key-decisions:
  - "The plan's acceptance criterion 'a >8,000,000-character photo string is rejected with 400' is unreachable via app.inject() because bodyLimit (5,242,880 bytes) is smaller than the Zod .max(8_000_000) character bound — any payload that large always trips bodyLimit's 413 first. This is the exact same arrangement bottle.ts's recognizeBottleInput already has (its own inline comment calls the Zod bound 'a defense-in-depth secondary limit'). Verified the Zod bound directly via extractRecipeFromPhotoInput.safeParse() instead of asserting an unreachable HTTP-level 400."

requirements-completed: [RECIPE-AI-03, RECIPE-AI-04]

coverage:
  - id: D1
    description: "POST /api/recipes/extract-from-photo returns the same recipeExtractionResponse shape as /extract-from-url for an equivalent mocked extraction, via Claude Vision"
    requirement: "RECIPE-AI-03"
    verification:
      - kind: integration
        ref: "apps/server/src/routes/recipes.test.ts#POST /api/recipes/extract-from-photo > returns 200 with a recipeExtractionResponse-shaped body identical in shape to the URL path"
        status: pass
    human_judgment: false
  - id: D2
    description: "An oversized photo payload is rejected before any Claude Vision call is made — bodyLimit (413) at the HTTP layer, Zod .max(8_000_000) (schema-level, defense-in-depth) below it"
    requirement: "RECIPE-AI-04"
    verification:
      - kind: integration
        ref: "apps/server/src/routes/recipes.test.ts#POST /api/recipes/extract-from-photo > returns 413 when the request body exceeds the configured bodyLimit, before Zod validation ever runs"
        status: pass
      - kind: unit
        ref: "apps/server/src/routes/recipes.test.ts#POST /api/recipes/extract-from-photo > rejects a >8,000,000-character photo string at the Zod schema level (defense-in-depth, mirrors recognizeBottleInput)"
        status: pass
  - id: D3
    description: "Anthropic client rejection or refusal (stop_reason: 'refusal') degrades to a generic 500 with no leaked detail, matching /extract-from-url's convention"
    requirement: "RECIPE-AI-04"
    verification:
      - kind: integration
        ref: "apps/server/src/routes/recipes.test.ts#POST /api/recipes/extract-from-photo > returns a generic 500 (never leaking detail) when the Anthropic client rejects"
        status: pass
      - kind: integration
        ref: "apps/server/src/routes/recipes.test.ts#POST /api/recipes/extract-from-photo > returns a generic 500 when Claude refuses (stop_reason: refusal)"
        status: pass
  - id: D4
    description: "The frontend has typed, ephemeral (non-cached) mutation hooks for both extraction paths, matching useRecognizeBottle.ts's existing pattern exactly"
    requirement: "RECIPE-AI-03"
    verification:
      - kind: static-check
        ref: "cd apps/barback && tsc -p tsconfig.json --noEmit (pass, no new errors); pnpm --filter @my-bar/barback build (pass)"
        status: pass
    human_judgment: false

duration: 20min
completed: 2026-08-26
status: complete
---

# Phase 07 Plan 02: Photo Recipe Extraction + Frontend Hooks Summary

**Added `POST /api/recipes/extract-from-photo` (reusing Plan 07-01's extraction/mapping/prompt functions unchanged, with an image content block) and typed `useExtractRecipeFromUrl()`/`useExtractRecipeFromPhoto()` TanStack mutation hooks for Plan 07-04's UI to call directly.**

## Performance

- **Duration:** ~20 min
- **Tasks:** 2 (Task 1 TDD RED→GREEN, Task 2 auto)
- **Files modified:** 4 (2 created, 2 modified)

## Accomplishments

- `POST /api/recipes/extract-from-photo` — a thin sibling of `/extract-from-url`: same `bodyLimit: 5_242_880` + `extractRecipeFromPhotoInput`'s `.max(8_000_000)` double-bound as `bottles.ts`'s `/recognize` (T-07-05), same generic-500-on-any-failure convention (T-07-04 reused), and calls the exact SAME `extractRecipeViaVision()`/`mapExtractionToPrefill()` functions Plan 07-01 wrote — confirmed via `grep -c "extractRecipeViaVision" apps/server/src/routes/recipes.ts` returning 5 (both routes plus the function definition/doc comments), satisfying the plan's "no duplicated extraction logic" acceptance criterion.
- `useExtractRecipeFromUrl()` and `useExtractRecipeFromPhoto()` — typed, ephemeral TanStack mutation hooks in `apps/barback/src/api/`, mirroring `useRecognizeBottle.ts`'s exact shape (no cache key, no `onSuccess` invalidation, consumed directly from `mutateAsync()`'s return value).

## Task Commits

Each task was committed atomically:

1. **Task 1: POST /api/recipes/extract-from-photo** — RED `4adda7c` (`test(07-02): add failing tests for POST /extract-from-photo`), GREEN `8d44476` (`feat(07-02): POST /api/recipes/extract-from-photo`)
2. **Task 2: Frontend extraction mutation hooks** — `5fbee21` (`feat(07-02): add useExtractRecipeFromUrl/useExtractRecipeFromPhoto hooks`)

_TDD task produced a separate test → feat commit pair per this codebase's convention._

## Files Created/Modified

- `apps/server/src/routes/recipes.ts` — added `POST /extract-from-photo` route (imports `extractRecipeFromPhotoInput`)
- `apps/server/src/routes/recipes.test.ts` — new `describe('POST /api/recipes/extract-from-photo')` block: happy path, bodyLimit 413, Zod-bound schema unit test, Anthropic-reject 500, refusal 500
- `apps/barback/src/api/useExtractRecipeFromUrl.ts` — new file, `useExtractRecipeFromUrl()` mutation hook
- `apps/barback/src/api/useExtractRecipeFromPhoto.ts` — new file, `useExtractRecipeFromPhoto()` mutation hook

## Decisions Made

- **[Rule 1 - Bug] Adjusted the plan's literal 8,000,000-char-photo test from an HTTP-level "400, not 413" assertion to a schema-level unit test.** The plan's `<behavior>` asked for a test where a `photo` field longer than 8,000,000 characters is rejected with 400 by `extractRecipeFromPhotoInput`'s Zod bound "before any Claude call." In practice, any payload with an 8,000,001-character `photo` field is also well over 5,242,880 bytes, so Fastify's `bodyLimit` always intercepts it first with a 413 — the Zod `.max(8_000_000)` bound can never actually fire through the HTTP layer while `bodyLimit` stays smaller than it. This is the exact same arrangement `bottle.ts`'s `recognizeBottleInput` already has today (its own inline comment: "a defense-in-depth secondary limit"), and `bottles.test.ts` likewise has no HTTP-level test that reaches this specific Zod bound — only the bodyLimit 413 test exists there. Fixed by testing `extractRecipeFromPhotoInput.safeParse()` directly (schema-level), which does exercise the real bound, rather than asserting an HTTP-level outcome that is provably unreachable given the current bodyLimit configuration.
  - **Files modified:** `apps/server/src/routes/recipes.test.ts`
  - **Committed in:** `8d44476`

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Plan's literal "reject with 400" test for the 8M-char photo case was unreachable via the HTTP route**
- **Found during:** Task 1, running the RED test suite
- **Issue:** `bodyLimit: 5_242_880` always intercepts an 8,000,001-character `photo` payload before Zod validation ever runs (the payload's byte size necessarily exceeds bodyLimit before it can exceed the character-count Zod bound at 8,000,000, since bodyLimit is the smaller number) — the test as originally written asserted an outcome (400) the code can never actually produce through `app.inject()`.
- **Fix:** Replaced the HTTP-level assertion with a direct `extractRecipeFromPhotoInput.safeParse()` schema-level unit test, which does exercise the Zod bound itself. The bodyLimit's own 413 behavior remains covered by its own dedicated test.
- **Files modified:** `apps/server/src/routes/recipes.test.ts`
- **Commit:** `8d44476`

---

**Total deviations:** 1 auto-fixed (bug — an unreachable test assertion, not a code defect)
**Impact on plan:** No scope creep — both bounds (bodyLimit and the Zod `.max()`) are implemented exactly as the plan specified (T-07-05); only the *test's* assertion level was corrected to match what the code can actually produce.

## Issues Encountered

- **Pre-existing, unrelated test failures (not from this plan):** `src/staticBundleFreshness.test.ts` fails 2/2 in this worktree because `apps/{patron,bartender,barback}/dist` were never built here — already documented in `.planning/phases/07-ai-recipe-creation/deferred-items.md` by Plan 07-01. Confirmed unrelated: `pnpm --filter @my-bar/server test` shows 211/213 passing, with the only 2 failures being these same pre-existing ones; every test this plan added or touched passes cleanly.

## User Setup Required

None — no external service configuration required (reuses the existing `ANTHROPIC_API_KEY` server-side env var and the Anthropic client resolution already wired in Plan 07-01/Phase 6).

## Next Phase Readiness

- Plan 07-04 (frontend recipe creation UI) can call `useExtractRecipeFromUrl()` and `useExtractRecipeFromPhoto()` directly — both hooks are typed against `RecipeExtractionResponse` and follow the exact ephemeral-mutation convention `AddEditRecipeView.tsx` will need for its "Import from URL"/"Scan Photo" actions (D-01/D-02).
- Both extraction endpoints (`/extract-from-url`, `/extract-from-photo`) now share 100% of their extraction/mapping/prompt logic — any future prompt or confidence-flagging change (e.g. Plan 07-03 or beyond) only needs to touch `buildRecipeExtractionPrompt()`/`mapExtractionToPrefill()` once.
- No blockers.

---
*Phase: 07-ai-recipe-creation*
*Completed: 2026-08-26*

## Self-Check: PASSED

All created/modified files confirmed present on disk (`apps/server/src/routes/recipes.ts`,
`apps/server/src/routes/recipes.test.ts`, `apps/barback/src/api/useExtractRecipeFromUrl.ts`,
`apps/barback/src/api/useExtractRecipeFromPhoto.ts`). All three task commits (`4adda7c`, `8d44476`,
`5fbee21`) confirmed present in `git log --oneline --all`.
