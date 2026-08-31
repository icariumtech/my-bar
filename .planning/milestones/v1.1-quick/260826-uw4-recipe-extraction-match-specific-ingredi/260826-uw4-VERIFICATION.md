---
phase: quick-260826-uw4
verified: 2026-08-26T22:50:00Z
status: human_needed
score: 5/5 must-haves verified
behavior_unverified: 0
overrides_applied: 0
human_verification:
  - test: "Re-run the 'From Text' recipe extraction with the '21st Century' cocktail (1 tsp Simple Syrup, 3/4oz Lemon Juice, 1/2oz White Creme de Cacao, 1/2oz Lillet Blanc, 1-1/2oz Gin, top Lychee Foam, Lemon Twist) against the owner's real inventory, via a live Claude API call."
    expected: "Simple Syrup and Lemon Juice resolve to their category only, with no 'Not in inventory' badge. Lillet Blanc and White Creme de Cacao (if genuinely absent from inventory) show 'Not in inventory' regardless of whether their category matched. Any flagged low-confidence line shows the small gold 'Low confidence' Tag, not a row-wide amber tint."
    why_human: "Requires a live Claude API call against the owner's actual inventory data and Claude's real-world extraction judgment (which lines it classifies as specific vs. generic) — not reproducible via static code inspection or the existing mocked-Claude-response test suite. The plan itself marks this item 'Manual (deferred, non-blocking)' in its <verification> section."
---

# Quick Task 260826-uw4: Recipe extraction ingredient-level matching + indicator fixes Verification Report

**Task Goal:** Recipe extraction: match specific ingredient names against inventory (not just category), fix "Not in inventory" badge to detect ingredient-level misses, replace amber row highlight with a small low-confidence indicator.
**Verified:** 2026-08-26T22:50:00Z
**Status:** human_needed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | A specific product name (e.g. "Lillet Blanc") with no matching ingredients-table row shows "Not in inventory" even when its category guess matched | ✓ VERIFIED | `IngredientListForm.tsx:132` — `ingredientUnmatched = suggestedIngredientName !== undefined && ingredientId === null` deliberately omits the `categoryId` check. Test: `IngredientListForm.test.tsx:260` "keeps the 'Not in inventory' badge visible when a specific ingredient guess is unmatched, even after the row's category resolves" — passes. Integration test: `AddEditRecipeView.test.tsx:1379` "flags an unmatched specific ingredient name as 'Not in inventory' even when its category matched" — passes. |
| 2 | A specific product name that DOES match an existing ingredient pre-selects that ingredient (categoryId/ingredientId/requiresSpecific all set) with no further owner action | ✓ VERIFIED | `recipes.ts:212-227` `mapExtractionToPrefill`'s `ingredientMatch` branch sets `categoryId`/`suggestedCategoryName` from the matched ingredient's own category, plus `ingredientId`+`requiresSpecific: true`. `AddEditRecipeView.tsx:135-141`/`:164` calls `form.setFieldsValue(data.prefill...)`, which writes straight into `IngredientListForm`'s `categoryId`/`ingredientId`/`requiresSpecific` fields (read via `form.getFieldValue` in the picker render-prop) — no owner interaction required. Integration test `recipes.test.ts:1164` "resolves a specific ingredientName that matches an existing ingredient..." asserts `requiresSpecific: true` and `suggestedIngredientName` undefined — passes. |
| 3 | A generic pantry/prep item (e.g. "Simple Syrup") never gets a false "Not in inventory" badge just because no ingredient is literally named that | ✓ VERIFIED | Prompt (`recipes.ts:85-91`) explicitly instructs Claude to leave `ingredientName` absent for generic lines. `mapExtractionToPrefill` only sets `suggestedIngredientName` when `ingredientNameGuess` is truthy (`recipes.ts:223-227`), and `ingredientUnmatched` only fires when `suggestedIngredientName !== undefined`. Test `recipes.test.ts:1257` "never sets ingredientId or suggestedIngredientName for a generic line with no ingredientName" — passes. Test `IngredientListForm.test.tsx:309` "shows no badge for a generic item (category-only suggestion, no suggestedIngredientName) once its category resolves" — passes. |
| 4 | The pre-existing category-only-mismatch badge (quick 260826-ord) still fires exactly as before, as one of two independent branches | ✓ VERIFIED | `categoryUnmatched` (`IngredientListForm.tsx:130-131`) is byte-identical to the prior condition, renamed. Pre-existing tests `IngredientListForm.test.tsx:203`/`:213` ("shows... for a row with an unresolved extraction suggestion" / "hides... once the row resolves to a matching category") still pass unmodified. |
| 5 | Low-confidence rows show a small "Low confidence" Tag instead of a full-row amber tint; the two badges (Not in inventory / Low confidence) coexist independently, visually distinguishable | ✓ VERIFIED | `IngredientListForm.tsx`'s row wrapper `style` object (lines 99-103) contains only `display`/`gap`/`alignItems` — no `backgroundColor` anywhere in the file (`grep -rn "rgba(251, 191, 36" apps/barback/src/` returns no matches). A `gold` "Low confidence" `Tag` renders independently of the `blue` "Not in inventory" `Tag` (lines 136-151), both gated by independent conditions (`needsCreation` vs. `rowFlagged`). Test `IngredientListForm.test.tsx:249` "never sets an inline backgroundColor on a flagged row's own wrapper element" explicitly asserts `row.style.backgroundColor === ''`. Test `:235` "shows both the 'Low confidence' Tag and the 'Not in inventory' badge together when both apply" — passes. |

**Score:** 5/5 truths verified (0 present, behavior-unverified)

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `packages/shared/src/recipeExtraction.ts` | `ingredientName` on raw extraction; `ingredientId`/`requiresSpecific`/`suggestedIngredientName` on mapped shape | ✓ VERIFIED | All fields present exactly as specified (lines 53, 116-118), with doc comments; `pnpm --filter @my-bar/shared build` (tsc) clean. |
| `apps/server/src/routes/bottles.ts` | `findIngredientMatch` mirroring `findCategoryMatch` | ✓ VERIFIED | Lines 121-127, generic `<T extends { name: string }>`, exact case-insensitive trimmed match. Unit tests at `bottles.test.ts:748-762` pass. |
| `apps/server/src/routes/recipes.ts` | Prompt update + `mapExtractionToPrefill`'s ingredient-name resolution + categoryId override | ✓ VERIFIED | Prompt paragraph at lines 85-91 (contains "specific"/"generic"/"ingredientName"); `mapExtractionToPrefill` (lines 159-231) implements the matched/unmatched/generic branching exactly per plan; all three route handlers (`/extract-from-url`, `/extract-from-photo`, `/extract-from-text`) fetch `existingIngredients` and pass as 4th arg (confirmed via grep at lines 725/748, 793/816, 860/883). |
| `apps/barback/src/components/IngredientListForm.tsx` | `categoryUnmatched`/`ingredientUnmatched`-derived badge; "Low confidence" Tag replacing amber tint | ✓ VERIFIED | Lines 130-151, exactly as specified. |
| `apps/barback/src/components/views/AddEditRecipeView.tsx` | `suggestedIngredientName` threaded through `ingredientSuggestions` | ✓ VERIFIED | Line 280: `suggestedIngredientName: ing.suggestedIngredientName` alongside `suggestedCategoryName`. |

### Key Link Verification

| From | To | Via | Status | Details |
|------|-----|-----|--------|---------|
| Claude's raw `ingredientName` guess (`recipeExtraction.ts`) | `findIngredientMatch` (`bottles.ts`), reused by `recipes.ts`'s `mapExtractionToPrefill` | import + call | ✓ WIRED | `recipes.ts:35` imports `findIngredientMatch` from `./bottles.js`; called at `recipes.ts:208-210`. |
| `extractedRecipeIngredient.ingredientId`/`suggestedIngredientName` | `AddEditRecipeView`'s `ingredientSuggestions` prop | `.map()` derivation | ✓ WIRED | `AddEditRecipeView.tsx:278-281` maps `extractionIngredients` including `suggestedIngredientName`. |
| `ingredientSuggestions` prop | `IngredientListForm`'s `ingredientUnmatched` branch | prop read + boolean derivation | ✓ WIRED | `IngredientListForm.tsx:90,132`. |
| `rowFlagged` (`lowConfidenceFields`, unchanged trigger) | new "Low confidence" Tag render | closure reference | ✓ WIRED | `IngredientListForm.tsx:86-88` (rowFlagged computed once per row) referenced at line 147. |
| `mapExtractionToPrefill`'s ingredient-match success path | `RecipeInput`'s ingredients array via `form.setFieldsValue` | `AddEditRecipeView.tsx` prefill application | ✓ WIRED | `AddEditRecipeView.tsx:160-166` `form.setFieldsValue(data.prefill...)`. |

### Behavioral Spot-Checks / Test Execution

| Check | Command | Result | Status |
|-------|---------|--------|--------|
| Shared package typechecks | `pnpm --filter @my-bar/shared build` | clean, no errors | ✓ PASS |
| Server full test suite | `pnpm --filter @my-bar/server test -- bottles.test.ts recipes.test.ts` | 230/230 tests passed (14 files) | ✓ PASS |
| Server build | `pnpm --filter @my-bar/server build` | clean | ✓ PASS |
| Barback full test suite (touched areas) | `pnpm --filter @my-bar/barback test -- IngredientListForm AddEditRecipeView` | 247/247 tests passed (27 files — full suite ran) | ✓ PASS |
| Barback build | `pnpm --filter @my-bar/barback build` | clean, vite build succeeds | ✓ PASS |
| New `findIngredientMatch` unit tests exist and pass | inspected `bottles.test.ts:748-762` | present, exact-match + trim tests | ✓ PASS |
| New `mapExtractionToPrefill` matched/unmatched/generic integration tests exist and pass | inspected `recipes.test.ts:1164,1214,1257` | present, all three cases covered | ✓ PASS |
| New badge-independence tests exist and pass | inspected `IngredientListForm.test.tsx:260,288,309,327` | present | ✓ PASS |
| No amber tint remains in source | `grep -rn "rgba(251, 191, 36" apps/barback/src/` | no matches | ✓ PASS |
| No debt markers in modified files | `grep -nE "TBD|FIXME|XXX|TODO|HACK|PLACEHOLDER"` on all 5 primary files | no matches | ✓ PASS |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|------------|-------------|--------|----------|
| RECIPE-AI-02 | 260826-uw4 (extends Phase 7) | Structured extraction via Zod schema | ✓ SATISFIED | Schema extended with `ingredientName`/`ingredientId`/`requiresSpecific`/`suggestedIngredientName`, still Zod-validated end to end. |
| RECIPE-AI-03 | 260826-uw4 (extends Phase 7) | Claude Vision/text extraction of structured recipe data | ✓ SATISFIED | `buildRecipeExtractionPrompt` updated; `findIngredientMatch` resolution wired into vision (`/extract-from-photo`) and text (`/extract-from-url`, `/extract-from-text`) routes alike. |
| RECIPE-AI-04 | 260826-uw4 (extends Phase 7) | Extracted data prefills form for review before saving | ✓ SATISFIED | `mapExtractionToPrefill`'s new fields flow through `form.setFieldsValue`, still requiring explicit owner Save — no auto-write introduced. |

No orphaned requirements found for this quick task's scope.

### Anti-Patterns Found

None. No debt markers (TBD/FIXME/XXX/TODO/HACK/PLACEHOLDER), no stub returns, no hardcoded empty data flowing to render, no leftover amber-tint code.

### Human Verification Required

### 1. Manual "21st Century" recipe re-extraction against real inventory

**Test:** Re-run the "From Text" recipe extraction with the "21st Century" cocktail (1 tsp Simple Syrup, 3/4oz Lemon Juice, 1/2oz White Creme de Cacao, 1/2oz Lillet Blanc, 1-1/2oz Gin, top Lychee Foam, Lemon Twist) against the owner's real inventory, via a live Claude API call.
**Expected:** Simple Syrup and Lemon Juice resolve to their category only with no "Not in inventory" badge. Lillet Blanc and White Creme de Cacao (assuming genuinely absent from inventory) show "Not in inventory" regardless of category match. Any low-confidence line shows the small gold "Low confidence" Tag, not a row-wide tint.
**Why human:** Requires a live Claude API call and Claude's own real-world specific-vs-generic classification judgment against the owner's actual inventory data — this is exactly the scenario the bug report originated from, and the plan's own `<verification>` section explicitly marks it "Manual (deferred, non-blocking)." Not reproducible via static code inspection or the mocked-Claude-response test suite (which already exercises the matched/unmatched/generic code paths mechanically, but not Claude's actual judgment on real recipe text).

### Gaps Summary

No gaps found. All 5 must-have truths are verified in the actual codebase (not just claimed in SUMMARY.md): the schema change, the new `findIngredientMatch` matching utility, the prompt update, `mapExtractionToPrefill`'s three-way branching (matched/unmatched/generic), the independently-computed `categoryUnmatched`/`ingredientUnmatched` badge branches, and the full removal of the amber row tint in favor of an independent "Low confidence" Tag are all present, correctly wired end-to-end (Claude's raw guess → server-side match → prefill → form → rendered badge), and covered by passing automated tests (230/230 server, 247/247 barback, clean builds across all three affected packages). The only outstanding item is the plan's own pre-declared, non-blocking manual smoke test against a live Claude call and real inventory data, which cannot be automated and was never claimed as automated in the SUMMARY.

---

*Verified: 2026-08-26T22:50:00Z*
*Verifier: Claude (gsd-verifier)*
