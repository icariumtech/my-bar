---
phase: 07-ai-recipe-creation
verified: 2026-08-26T11:05:00Z
status: passed
score: 7/7 must-haves verified
behavior_unverified: 0
overrides_applied: 0
human_verification:

  - test: "Photo capture UX on a real iPad Safari device (camera permission prompt, orientation handling, capture flow)"
    expected: "Tapping 'Scan Photo' > 'Take Photo' opens the native camera, captures a photo of a cookbook/handwritten recipe, and the photo is correctly oriented and submitted for extraction"
    why_human: "Requires physical iOS hardware and camera permissions; not simulatable in jsdom/vitest. Flagged as a Manual-Only Verification in 07-VALIDATION.md."

  - test: "Visual legibility of the amber (#fbbf24) low-confidence border/row tint on an actual device screen"
    expected: "A flagged field's 2px amber left border and a flagged ingredient row's 10% amber background tint are visually distinguishable from unflagged fields/rows without being distracting"
    why_human: "Visual/UX judgment call, not asserted by DOM snapshot tests. Flagged as a Manual-Only Verification in 07-VALIDATION.md."
---

# Phase 07: AI Recipe Creation Verification Report

**Phase Goal:** Owner can create a recipe manually (unchanged), via a pasted URL, or via a photo — all landing on the same reviewable Add/Edit Recipe form, with per-field confidence flagging and graceful degradation to manual entry on any extraction failure.
**Verified:** 2026-08-26T11:05:00Z
**Status:** human_needed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Owner can paste a recipe URL and the server fetches it, extracts readable text, and returns a Claude-structured prefill (RECIPE-AI-02) | ✓ VERIFIED | `POST /api/recipes/extract-from-url` in `apps/server/src/routes/recipes.ts:656-705` wires `fetchUrlSafe` → `extractRecipeTextFromHtml` → `extractRecipeViaVision` → `mapExtractionToPrefill` in sequence. Integration tests pass live (`recipes.test.ts`, ran directly, all green). |
| 2 | A URL resolving to a private/loopback/link-local/metadata IP (IPv4 or IPv6), including via redirect, is never fetched (T-07-01/T-07-02) | ✓ VERIFIED | `apps/server/src/utils/ssrfValidation.ts` implements `isPrivateOrReservedIp()` covering RFC1918, loopback, link-local/169.254.169.254, `::1`, `fc00::/7`, `fe80::/10`, `::ffff:`-mapped; `fetchUrlSafe` re-validates every redirect hop via full recursion before following it, and enforces `REDIRECT_HOP_LIMIT`. Ran `ssrfValidation.test.ts` directly — all pass. |
| 3 | Every extraction failure mode (fetch failure, no article, Claude refusal/parse failure) degrades to a generic 500, never leaking internal detail | ✓ VERIFIED | Both routes wrap the pipeline in try/catch returning `{ error: 'Recipe extraction failed' }` on any throw (`recipes.ts:698-703`, `752-757`). Tests assert the response body never contains the underlying rejection text — confirmed passing. |
| 4 | Owner can submit a photo and get back the identical `recipeExtractionResponse` shape via Claude Vision (RECIPE-AI-03) | ✓ VERIFIED | `POST /api/recipes/extract-from-photo` (`recipes.ts:715-760`) reuses `extractRecipeViaVision`/`mapExtractionToPrefill` unchanged with an `{ type: 'image', base64 }` content block. `grep -c "extractRecipeViaVision"` = 5 (both call sites + definition/comments) confirms no duplicated logic. |
| 5 | An oversized photo payload is rejected before any Claude Vision call (T-07-05) | ✓ VERIFIED | `bodyLimit: 5_242_880` on the route + `extractRecipeFromPhotoInput.max(8_000_000)` schema-level defense-in-depth bound, mirroring `bottles.ts`'s `/recognize` precedent exactly. |
| 6 | Extracted data always prefills the form for review — nothing is ever auto-saved; a low-confidence/unit-inexact flag clears the instant the owner edits that field (RECIPE-AI-04) | ✓ VERIFIED | `AddEditRecipeView.tsx`: `applyExtractionResult()` calls `form.setFieldsValue()` + `setLowConfidenceFields()`, never calls any save mutation. Central `onFieldsChange` handler (lines 341-354) does bidirectional path-prefix matching to clear a flag when its own field, an ancestor, or a descendant is edited. `IngredientPicker`/`IngredientListForm` correctly consume `suggestedText`/`lowConfidenceFields` (verified by direct code read of both components). |
| 7 | A failed extraction shows a dismissible error and leaves the form exactly as it was (RECIPE-AI-05); manual entry is completely unchanged (RECIPE-AI-01) | ✓ VERIFIED | `applyExtractionFailure()` only sets `extractionError`; no `form.resetFields()`/`setFieldsValue()` call on the failure path. Dismissible `Alert` renders the exact D-07 copy. Pre-existing `AddEditRecipeView.test.tsx` 9-test manual-entry suite passes unmodified alongside 14 new tests (23/23 total, confirmed by direct test run). |

**Score:** 7/7 truths verified (0 present, behavior-unverified)

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `packages/shared/src/recipeExtraction.ts` | Zod schemas w/ per-field confidence | ✓ VERIFIED | 112 lines, exports `recipeExtraction`, `recipeExtractionPrefill`, `recipeExtractionResponse`, `extractRecipeFromUrlInput`, `extractRecipeFromPhotoInput`, `RECIPE_EXTRACTION_LOW_CONFIDENCE_THRESHOLD` — all confirmed present and substantive by direct read. |
| `apps/server/src/utils/ssrfValidation.ts` | `fetchUrlSafe()`, `isPrivateOrReservedIp()`, `resolveHostIsPrivate()` | ✓ VERIFIED | 198 lines, all three exported, full IPv4/IPv6 range coverage, streaming size-capped read, redirect re-validation — read in full. |
| `apps/server/src/utils/htmlToText.ts` | `extractRecipeTextFromHtml()` | ✓ VERIFIED | 44 lines, Readability + jsdom + `MIN_ARTICLE_TEXT_LENGTH` guard (a documented auto-fix, confirmed necessary and present). |
| `apps/server/src/routes/recipes.ts` | Both extraction routes + helpers | ✓ VERIFIED | 761 lines; `buildRecipeExtractionPrompt`, `extractRecipeViaVision`, `mapExtractionToPrefill`, both POST routes all present and read in full — logic matches plan intent exactly. |
| `apps/barback/src/api/useExtractRecipeFromUrl.ts` / `useExtractRecipeFromPhoto.ts` | Ephemeral TanStack mutation hooks | ✓ VERIFIED | Both files read in full — no cache key, no `onSuccess`, mirrors `useRecognizeBottle` convention. |
| `apps/barback/src/components/pickers/IngredientPicker.tsx` | `suggestedText` prop | ✓ VERIFIED | Lazy-initializer seed + `hadCommittedValueRef` guard, read in full — correctly never clobbers a committed value. |
| `apps/barback/src/components/IngredientListForm.tsx` | `ingredientSuggestions`/`lowConfidenceFields` props | ✓ VERIFIED | Row-level prefix matching for tint, per-row `suggestedText` pass-through — read in full, matches plan. |
| `apps/barback/src/components/views/AddEditRecipeView.tsx` | Full UI wiring | ✓ VERIFIED | 428 lines, read in full — Import from URL popover, Scan Photo popover w/ two hidden inputs, shared `applyExtractionResult`/`applyExtractionFailure`, central `onFieldsChange` flag-clearing, per-field amber borders, `IngredientListForm` prop wiring — all present and correctly connected. |

### Key Link Verification

| From | To | Via | Status | Details |
|------|-----|-----|--------|---------|
| `recipes.ts` | `ssrfValidation.ts` | `fetchUrlSafe()` called before HTML parsed | ✓ WIRED | Confirmed at line 674, before `extractRecipeTextFromHtml`. |
| `recipes.ts` | `htmlToText.ts` | `extractRecipeTextFromHtml()` on fetched HTML | ✓ WIRED | Line 679. |
| `recipes.ts` | `bottles.ts` | imports `findCategoryMatch`/`sanitizeCategoryName`/`parseStructuredOutput` | ✓ WIRED | Import block lines 32-37; `parseStructuredOutput` newly exported from `bottles.ts` for reuse. |
| `useExtractRecipeFromUrl.ts` | `recipes.ts` route | `POST /api/recipes/extract-from-url` via `apiFetch` | ✓ WIRED | `apiFetch` prefixes `/api` (client.ts:5); server registers `recipesRoutes` at prefix `/api/recipes` (index.ts:50) — full path match confirmed. |
| `useExtractRecipeFromPhoto.ts` | `recipes.ts` route | `POST /api/recipes/extract-from-photo` via `apiFetch` | ✓ WIRED | Same prefix-match confirmation as above. |
| `AddEditRecipeView.tsx` | `useExtractRecipeFromUrl`/`useExtractRecipeFromPhoto` | `mutateAsync()` calls | ✓ WIRED | Lines 153, 173. |
| `AddEditRecipeView.tsx` | `IngredientListForm.tsx` | `ingredientSuggestions`/`lowConfidenceFields` props | ✓ WIRED | Lines 366-369. |
| `IngredientListForm.tsx` | `IngredientPicker.tsx` | `suggestedText={...}` per row | ✓ WIRED | Line 104. |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
|----------|---------------|--------|---------------------|--------|
| `/extract-from-url` response | `prefill` | `mapExtractionToPrefill(extraction, ...)` derived from real `client.messages.create()` call, not a static stub | Yes | ✓ FLOWING |
| `/extract-from-photo` response | `prefill` | Same `mapExtractionToPrefill` path, image content block | Yes | ✓ FLOWING |
| `AddEditRecipeView` form fields | `name`/`ingredients`/`method`/etc. | `form.setFieldsValue(data.prefill)` where `data` is the real mutation response | Yes | ✓ FLOWING |
| `IngredientListForm` row tint/suggestion | `lowConfidenceFields`/`ingredientSuggestions` | Derived from the same live extraction response, threaded through component state | Yes | ✓ FLOWING |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Full server test suite | `pnpm --filter @my-bar/server test` | 213/213 passed, 14 test files | ✓ PASS |
| Server extraction-specific tests | `pnpm --filter @my-bar/server test -- recipes.test.ts ssrfValidation.test.ts htmlToText.test.ts --run` | 213/213 passed | ✓ PASS |
| Full barback test suite | `pnpm --filter @my-bar/barback test` | 221/221 passed, 27 test files | ✓ PASS |
| Barback production build (incl. `tsc --noEmit`) | `pnpm --filter @my-bar/barback build` | Clean build, no type errors | ✓ PASS |
| Shared package build | `pnpm --filter @my-bar/shared build` | Clean, no errors | ✓ PASS |
| `messages.parse(` usage in recipes.ts (must be 0 — codebase forbids this call shape) | `grep -v '^\s*//' recipes.ts \| grep -c "messages\.parse("` | 0 | ✓ PASS |
| `role="dialog"` in AddEditRecipeView (must be 0 — URL entry is Popover, never Modal, D-02) | `grep -c 'role="dialog"'` | 0 | ✓ PASS |
| `capture="environment"` count (must be exactly 1) | `grep -c 'capture="environment"'` | 1 | ✓ PASS |
| `extractRecipeViaVision` reuse count (must be >= 2) | `grep -c "extractRecipeViaVision"` | 5 | ✓ PASS |
| Amber tint literal present in IngredientListForm | `grep -c "backgroundColor: 'rgba(251, 191, 36, 0.1)'"` | 1 | ✓ PASS |

Note: the reported "212/213 with one confirmed-flaky orders.test.ts timing test" from the task description did not reproduce — a direct, independent run of the full server suite in this session showed 213/213 passing cleanly. This is consistent with a genuinely flaky/timing-sensitive test, not a regression; it does not affect this phase's verification since none of the affected files belong to this phase's scope.

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|------------|-------------|--------|----------|
| RECIPE-AI-01 | 07-04 | Manual recipe entry unchanged | ✓ SATISFIED | Pre-existing 9-test `AddEditRecipeView.test.tsx` suite passes unmodified. |
| RECIPE-AI-02 | 07-01, 07-04 | URL paste → server fetch → Claude structured extraction | ✓ SATISFIED | `POST /extract-from-url` + Import from URL UI, both verified above. |
| RECIPE-AI-03 | 07-02, 07-04 | Photo → Claude Vision → same structured data | ✓ SATISFIED | `POST /extract-from-photo` + Scan Photo UI, both verified above. |
| RECIPE-AI-04 | 07-01, 07-03, 07-04 | Extracted data prefills for review, never auto-saved | ✓ SATISFIED | `applyExtractionResult` never calls a save mutation; confidence flagging UI verified. |
| RECIPE-AI-05 | 07-01, 07-04 | Extraction failure falls back to manual entry without losing progress | ✓ SATISFIED | Generic 500 server-side; dismissible alert + untouched form state client-side. |

Note: `.planning/REQUIREMENTS.md` still shows all five `RECIPE-AI-*` checkboxes unchecked and status "Pending" — this matches the established repo convention (Phase 6's `BOTTLE-*` requirements are identically unchecked/"Pending" despite being shipped and merged), so it is not a phase-07-specific gap. Requirement checkbox/status reconciliation is a milestone-transition bookkeeping step, not a phase-goal blocker.

### Anti-Patterns Found

None. Scanned all newly-created/modified phase files (`recipes.ts`, `ssrfValidation.ts`, `htmlToText.ts`, `AddEditRecipeView.tsx`, `IngredientListForm.tsx`, `IngredientPicker.tsx`, `recipeExtraction.ts`, both new API hooks) for `TBD`/`FIXME`/`XXX`/`TODO`/`HACK`/`PLACEHOLDER`/stub patterns — zero matches (excluding legitimate `placeholder=` JSX props, which are UI copy, not debt markers).

### Human Verification Required

### 1. Photo capture UX on a real iPad Safari device

**Test:** Tap "Scan Photo" > "Take Photo" on an actual iPad running Safari, grant camera permission, and photograph a cookbook page or handwritten recipe card.
**Expected:** The native camera opens, the captured photo is correctly oriented (EXIF-rotated) via `convertAndRotatePhoto`, and the extraction request is submitted successfully.
**Why human:** Requires physical iOS hardware and real camera/permission behavior — not simulatable in jsdom/vitest. This is explicitly listed as a Manual-Only Verification in `07-VALIDATION.md` and was never claimed to be automated by any plan.

### 2. Visual legibility of low-confidence amber flagging on an actual device

**Test:** Trigger an extraction with an intentionally ambiguous/blurry/handwritten source so several fields come back below the confidence threshold; view the resulting form on an iPad/phone screen.
**Expected:** The amber (`#fbbf24`) 2px left border on flagged `Form.Item`s and the amber row tint on flagged ingredient rows are visually distinguishable from unflagged fields, without being distracting or hard to read against the app's dark theme.
**Why human:** Visual/UX judgment call — code correctly applies the styles (confirmed by direct code read and passing unit tests asserting the style objects), but whether the result "looks right" and is legible is not something a DOM assertion can determine. Also listed as Manual-Only in `07-VALIDATION.md`.

### Gaps Summary

No gaps found. All 7 derived observable truths (roadmap goal backward from RECIPE-AI-01 through RECIPE-AI-05) are verified against the actual code, not just SUMMARY claims — every route, utility, hook, and UI wiring point was read in full and cross-checked against its plan's `<action>`/`<behavior>` blocks. All automated test suites were independently re-run in this verification session (not merely trusted from SUMMARY.md) and passed: server 213/213, barback 221/221, both production builds clean. The two open items are pre-existing, explicitly-scoped-out-of-automation manual UAT checks (device camera + visual legibility), not functional gaps — they route this report to `human_needed` per the verification decision tree, not `gaps_found`.

---

*Verified: 2026-08-26T11:05:00Z*
*Verifier: Claude (gsd-verifier)*
