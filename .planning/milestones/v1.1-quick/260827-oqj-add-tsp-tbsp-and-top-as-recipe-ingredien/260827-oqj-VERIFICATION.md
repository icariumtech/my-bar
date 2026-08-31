---
phase: quick
verified: 2026-08-27T18:05:00Z
status: passed
score: 5/5 must-haves verified
behavior_unverified: 0
overrides_applied: 0
---

# Quick Task 260827-oqj: Add tsp/tbsp/top as Recipe Ingredient Units Verification Report

**Task Goal:** Add tsp, tbsp, and top as recipe ingredient units; extraction always pairs 'top' with quantity 1
**Verified:** 2026-08-27T18:05:00Z
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | UnitDropdown offers tsp, tbsp, top alongside the existing six units | ✓ VERIFIED | `apps/barback/src/components/UnitDropdown.tsx:5` — `UNIT_OPTIONS` array is `['oz', 'dash', 'splash', 'barspoon', 'muddled', 'part', 'tsp', 'tbsp', 'top']`. New test `AddEditRecipeView.test.tsx:394-427` opens the dropdown and asserts `screen.findByTitle('tbsp')` and `screen.findByTitle('top')` resolve. |
| 2 | A recipe ingredient line saves with unit 'tsp' or 'tbsp' with no validation error | ✓ VERIFIED | `packages/shared/src/recipe.ts:21` — `recipeIngredientInput.unit` enum extended to include `tsp`, `tbsp`, `top`. This is the sole Zod validation gate for POST/PATCH `/api/recipes` (schema.body reuses `recipeInput`/`recipePatch`, both derived from `recipeIngredientInput`). `unit` is stored as a plain `text()` DB column with no CHECK constraint (`apps/server/src/db/schema.ts:80`), so no migration is required. Frontend submit path proven end-to-end by `AddEditRecipeView.test.tsx:394-427` (`capturedBody!.ingredients[0].unit` === `'tsp'`). |
| 3 | Claude extraction of a "top with X" line always produces `unit: 'top'`, `quantity: '1'` | ✓ VERIFIED | Prompt guidance added at `apps/server/src/routes/recipes.ts:98-101` ("Use unit 'top' for a line meaning 'fill to the top'... always pair a 'top' line with quantity exactly '1'..."). Verified present via test `recipes.test.ts:30-36` (asserts prompt contains `'tsp'`, `'tbsp'`, `'top'`). Round-trip through `mapExtractionToPrefill` verified via test `recipes.test.ts:1166-1205` (mocked Claude response with `unit: 'top', quantity: '1'` produces `body.prefill.ingredients[0].unit === 'top'` and `quantity === '1'`). Note: this is prompt-guidance, not schema-enforced (per plan's threat model T-quick-260827-oqj-01, accepted low-severity/cosmetic risk) — verified as designed. |
| 4 | Extraction no longer sets `unitIsInexactMapping` for a literal 'tsp'/'teaspoon' or 'tbsp'/'tablespoon' source line | ✓ VERIFIED | Prompt text at `recipes.ts:94-97` explicitly instructs tsp/tbsp are exact, first-class units — leave `unitIsInexactMapping` false. Verified via test `recipes.test.ts:1126-1164`: mocked extraction with `unit: 'tsp', unitIsInexactMapping: false` produces `lowConfidenceFields` that does not contain `'ingredients.0.unit'`. |
| 5 | A genuinely different source unit (e.g. "1/4 cup") still gets mapped with `unitIsInexactMapping: true`, unchanged | ✓ VERIFIED | `mapExtractionToPrefill`'s flagging logic (`recipes.ts:239-241`, `if (ing.unitIsInexactMapping) { lowConfidenceFields.push(...) }`) is untouched by this plan's diff (confirmed via `git show --stat 770acff` — only prompt text and tests changed in `recipes.ts`/`recipes.test.ts`, no changes to `mapExtractionToPrefill`'s logic). Prompt still instructs the same force-map-to-closest-unit + flag-true behavior for a genuinely different unit (`recipes.ts:92-94`, "e.g. '1/4 cup' mapped to oz"). |

**Score:** 5/5 truths verified (0 present, behavior-unverified)

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `packages/shared/src/recipe.ts` | `recipeIngredientInput.unit` enum includes tsp, tbsp, top | ✓ VERIFIED | Line 21: `z.enum(['oz', 'dash', 'splash', 'barspoon', 'muddled', 'part', 'tsp', 'tbsp', 'top'])` |
| `packages/shared/src/recipeExtraction.ts` | Both `recipeExtractionIngredient.unit` and `extractedRecipeIngredient.unit` enums extended, kept in sync | ✓ VERIFIED | Line 55 and line 120 — both identical 9-item enum literals, character-for-character matching |
| `apps/barback/src/components/UnitDropdown.tsx` | `UNIT_OPTIONS` extended | ✓ VERIFIED | Line 5 — 9-item array, mapped to `{value, label}` options |
| `apps/server/src/routes/recipes.ts` | Prompt lists all 9 units; "top" always pairs with quantity "1"; tsp/tbsp documented as exact | ✓ VERIFIED | Lines 72-73 (allowed-set clause), 92-101 (inexact-mapping paragraph rework) |
| `apps/barback/src/components/views/AddEditRecipeView.test.tsx` | New test proving tsp selectable and submits end-to-end | ✓ VERIFIED | Lines 394-427, passes (see Behavioral Spot-Checks) |
| `apps/server/src/routes/recipes.test.ts` | New tests: prompt content, tsp-exact, top+quantity-1 round-trip | ✓ VERIFIED | Lines 30-36, 1126-1164, 1166-1205, all pass |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|----|--------|---------|
| UnitDropdown's UNIT_OPTIONS | Submitted `recipeIngredientInput.unit` | antd Select → Form.Item → POST body → Zod validation | ✓ WIRED | Test `AddEditRecipeView.test.tsx:394-427` exercises the full chain: selects 'tsp' in the live dropdown, saves, asserts captured POST body carries `unit: 'tsp'`. Since `recipe.ts`'s enum now includes `'tsp'`, the Zod-validated route (`recipeInput`) accepts it without a 400. |
| buildRecipeExtractionPrompt's guidance | mapExtractionToPrefill's prefill output | Claude structured output → `recipeExtractionFormat.parse()` → verbatim quantity/unit pass-through | ✓ WIRED | Test `recipes.test.ts:1166-1205` mocks the Claude response layer directly (bypassing the live API) and proves the full downstream chain (`extractRecipeViaVision` → `parseStructuredOutput` → `mapExtractionToPrefill`) passes `unit: 'top'`, `quantity: '1'` through unchanged to the HTTP response body. |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Frontend: tsp/tbsp/top selectable, tsp submits end-to-end | `pnpm --filter @my-bar/barback test -- AddEditRecipeView` | 27 test files, 249 tests passed | ✓ PASS |
| Backend: prompt content + extraction mapping tests | `pnpm --filter @my-bar/server test -- recipes.test.ts` | 14 test files, 236 tests passed | ✓ PASS |
| Server typecheck across both recipeExtraction.ts enum copies and recipe.ts | `pnpm --filter @my-bar/server build` | Clean (tsc exits 0) | ✓ PASS |

Note: SUMMARY.md reported "234/236 green, 2 pre-existing failures in staticBundleFreshness.test.ts" due to a fresh worktree with no built frontend `dist/` bundles. Re-run at verification time shows 236/236 passing (frontend dist bundles now present from this session's `pnpm --filter @my-bar/barback test` and shared build runs) — no discrepancy, consistent with the documented cause.

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|------------|-------------|--------|----------|
| RECIPE-AI-01 | 260827-oqj | Manual recipe entry unit set | ✓ SATISFIED | Truths 1, 2 |
| RECIPE-AI-02 | 260827-oqj | AI extraction prompt/schema for recipe ingredients | ✓ SATISFIED | Truths 3, 4, 5 |
| RECIPE-AI-04 | 260827-oqj | Extraction confidence/mapping behavior | ✓ SATISFIED | Truths 4, 5 |

### Anti-Patterns Found

None. Scanned all 4 non-test modified source files (`recipe.ts`, `recipeExtraction.ts`, `UnitDropdown.tsx`, `recipes.ts`) for TBD/FIXME/XXX/TODO/HACK/PLACEHOLDER, stub returns, and hardcoded-empty patterns — no matches beyond an unrelated `placeholder="Unit"` antd prop (pre-existing, not a stub marker).

### Human Verification Required

None. All must-haves are verifiable through code inspection and automated tests; this is a schema/prompt-guidance-only change with no visual, real-time, or external-service-dependent behavior beyond what's already covered by mocked Claude-response tests.

### Gaps Summary

None. All 5 derived must-have truths verified against actual code (not SUMMARY claims), all 6 declared artifacts exist and are substantively wired, both key links proven end-to-end via passing tests, all three plan-specified verification commands (`barback test -- AddEditRecipeView`, `server test -- recipes.test.ts`, `server build`) re-run clean at verification time, and both task commits (`7659d85`, `770acff`) confirmed to contain exactly the diffs described.

---

_Verified: 2026-08-27T18:05:00Z_
_Verifier: Claude (gsd-verifier)_
