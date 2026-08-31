---
phase: quick-260827-p93
verified: 2026-08-27T18:30:00Z
status: passed
score: 5/5 must-haves verified
behavior_unverified: 0
overrides_applied: 0
---

# Quick Task 260827-p93: Recipe Extraction Always Attempts Specific Matching — Verification Report

**Task Goal:** Recipe extraction: always attempt specific-ingredient matching for every line except bare base-spirit/category terms (Gin, Vodka, Bourbon, Rye, etc.); remove the broad generic-item denylist that wrongly exempted syrups/juices/mixers from matching.

**Verified:** 2026-08-27
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Every ingredient line attempted for specific matching EXCEPT a bare base-spirit/liquor-category term | ✓ VERIFIED | `apps/server/src/routes/recipes.ts:85-95` — rewritten prompt paragraph instructs Claude to set `ingredientName` on every line except a line that is ONLY a bare base-spirit/liquor-category term (Gin, Vodka, Rum, Tequila, Bourbon, Rye, Scotch, Whiskey, Sweet Vermouth, Dry Vermouth, Triple Sec listed as examples). `BASE_SPIRIT_DENYLIST` (lines 180-196) contains exactly 15 bare spirit/category terms and nothing else. |
| 2 | Simple Syrup, Lemon Juice, and other syrups/juices/bitters/liqueurs/mixers now attempt specific matching (match pre-selects, miss sets `suggestedIngredientName`) | ✓ VERIFIED | `isBaseSpiritTerm('Simple Syrup')` / `isBaseSpiritTerm('Lemon Juice')` both `false` (test `recipes.test.ts:54-57`, passing). Integration test `recipes.test.ts:1406-1447` ("sets suggestedIngredientName for Simple Syrup when unmatched") asserts `suggestedIngredientName === 'Simple Syrup'` on a miss — passing. Integration test `recipes.test.ts:1449-1494` ("resolves Simple Syrup to a real ingredient match...") asserts `ingredientId`/`requiresSpecific: true` on a hit — passing. |
| 3 | A bare base-spirit term never gets `ingredientId`/`suggestedIngredientName` set, even if Claude mistakenly supplies an `ingredientName` for it — server-side denylist backstop suppresses it deterministically | ✓ VERIFIED | `recipes.ts:277` — `ingredientNameGuess && !isBaseSpiritTerm(ingredientNameGuess) ? {suggestedIngredientName: ...} : {}`, gated in the miss branch only. Integration test `recipes.test.ts:1496-1537` ("never sets suggestedIngredientName for a bare base-spirit term (e.g. 'Bourbon')...") mocks Claude supplying `ingredientName: 'Bourbon'` against instructions, asserts both `ingredientId` and `suggestedIngredientName` are `undefined` — passing. |
| 4 | Prompt's classification paragraph frames the decision as "is this line ONLY a bare base-spirit/category term"; Simple Syrup/Lemon Juice no longer appear anywhere in the prompt as exempt/generic examples | ✓ VERIFIED | Read full `buildRecipeExtractionPrompt` body (`recipes.ts:69-119`) directly — the literal substrings `'Simple Syrup'` and `'Lemon Juice'` do not appear anywhere in the returned prompt string (they appear only in a code *comment* above the unrelated `BASE_SPIRIT_DENYLIST` declaration at lines 164-165, which is not part of the prompt text sent to Claude). Test `recipes.test.ts:30-35` asserts `prompt.not.toContain('Simple Syrup')` / `.not.toContain('Lemon Juice')` — passing. Paragraph explicitly reads "does this line name ONLY a bare base-spirit or liquor-category term" (line 85). |
| 5 | A denylisted bare-spirit term the owner genuinely stocks under that literal name still resolves to a real match — denylist only gates the miss-path, never `findIngredientMatch` itself | ✓ VERIFIED | `recipes.ts:264-279` — ternary structure checks `ingredientMatch` (from `findIngredientMatch`, unconditional) FIRST; `isBaseSpiritTerm` is only consulted in the `else` branch when there was no match. This is structurally guaranteed regardless of term. Mechanism identically re-proven for "Simple Syrup" by test `recipes.test.ts:1449-1494` (same code path a bare-spirit term like "Gin" would take if genuinely stocked); architecture decision #3 in the plan explicitly keeps this ternary "byte-for-byte" unchanged from 260827-n4d, which is preserved. |

**Score:** 5/5 truths verified (0 present, behavior-unverified)

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `apps/server/src/routes/recipes.ts` | Rewritten classification paragraph; `BASE_SPIRIT_DENYLIST`/`isBaseSpiritTerm` replacing `GENERIC_INGREDIENT_DENYLIST`/`isGenericIngredientName`; ternary gated on `!isBaseSpiritTerm` | ✓ VERIFIED | Confirmed by direct read (lines 69-282). No remaining references to `isGenericIngredientName`/`GENERIC_INGREDIENT_DENYLIST` anywhere in `apps/` or `packages/` source (only a stale comment string inside the *comment text* referencing the old name for historical context, and a pre-existing `dist/` build artifact that will be regenerated). |
| `apps/server/src/routes/recipes.test.ts` | Updated `buildRecipeExtractionPrompt` tests; inverted/retitled Simple Syrup tests; new Bourbon backstop test | ✓ VERIFIED | All confirmed present and passing (lines 21-57, 1406-1537). |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|----|--------|---------|
| Claude's raw `ingredientName` guess | `mapExtractionToPrefill`'s `suggestedIngredientName` | `isBaseSpiritTerm` gate (miss-path only) | ✓ WIRED | `recipes.ts:259-279` |
| `suggestedIngredientName` | `IngredientListForm`'s "Not in inventory" badge | `ingredientUnmatched = suggestedIngredientName !== undefined && ingredientId === null` | ✓ WIRED | `apps/barback/src/components/IngredientListForm.tsx:132-138` — mechanism unchanged, now correctly fires for syrups/juices/mixers since `suggestedIngredientName` is set for these terms more often than before. |
| `buildRecipeExtractionPrompt`'s rewritten paragraph | Claude's per-run `ingredientName` omission decision | prompt instruction text | ✓ WIRED (prompt-side; behavior not independently re-verifiable without a live Claude call — deferred manual verification per plan) | `recipes.ts:85-95` |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| `recipes.test.ts` full file (240 tests across suite, including all recipes.ts tests) passes | `pnpm --filter @my-bar/server test -- recipes.test.ts` | `Test Files 14 passed (14)`, `Tests 240 passed (240)` | ✓ PASS |
| Server TypeScript build is clean | `pnpm --filter @my-bar/server build` | No errors, exits 0 | ✓ PASS |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|------------|-------------|--------|----------|
| RECIPE-AI-02 | 260827-p93 | Owner can paste a recipe URL for structured extraction | ✓ SATISFIED (pre-existing, unaffected by this narrow correction — extraction pipeline itself unchanged, only classification logic) | `recipes.ts` extract-from-url route, unchanged by this plan |
| RECIPE-AI-03 | 260827-p93 | Owner can photograph a recipe for Claude Vision extraction | ✓ SATISFIED (pre-existing, unaffected) | `extractRecipeViaVision`, unchanged by this plan |
| RECIPE-AI-04 | 260827-p93 | Extracted data prefills the recipe form for review before saving | ✓ SATISFIED | `mapExtractionToPrefill` still returns a prefill object for review; this plan only widens what attempts specific matching within that prefill, never auto-saves |

### Anti-Patterns Found

None. Scanned `recipes.ts` and `recipes.test.ts` for TBD/FIXME/XXX/TODO/HACK/PLACEHOLDER markers and stub patterns — none found in the modified regions. The only occurrence of the old denylist name (`GENERIC_INGREDIENT_DENYLIST`) remaining in the codebase is inside an explanatory code comment (recipes.ts:164) documenting what this plan replaced — not a functional stub or leftover implementation.

### Human Verification Required

None required to pass this quick task's must-haves — all five truths are verified by direct code reading and passing automated tests. One item remains explicitly deferred per the plan's own verification section (non-blocking, matches the pattern of prior related quick tasks 260826-uw4/260827-n4d):

### 1. Live "21st Century" recipe re-extraction against real inventory

**Test:** Re-run the "21st Century" recipe extraction (1 tsp Simple Syrup, 3/4oz Lemon Juice, 1/2oz White Creme de Cacao, 1/2oz Lillet Blanc, 1-1/2oz Gin, Top Lychee Foam, Lemon Twist) via From Text against the owner's live inventory.
**Expected:** Simple Syrup and Lemon Juice attempt specific matching (flagged "Not in inventory" if the owner doesn't stock ingredients by those exact names, matched if present); "Gin" alone stays category-only with no badge.
**Why human:** Requires a live Claude API call with real, non-deterministic model output against the owner's actual inventory data — cannot be verified via static code/test inspection. Explicitly deferred as non-blocking by the plan itself (mirrors 260826-uw4 and 260827-n4d's own deferred verification items).

### Gaps Summary

No gaps found. All five must-have truths, both required artifacts, and all key links are verified directly against the codebase (not merely SUMMARY claims). The prompt text was read in full and confirmed to contain no "Simple Syrup"/"Lemon Juice" substrings; the `BASE_SPIRIT_DENYLIST` was confirmed to contain only the 15 documented bare spirit/category terms with none of the previously-wrongly-denylisted syrups/juices/mixers; the ternary gating structure was confirmed unchanged in shape, with the denylist check strictly downstream of `findIngredientMatch`. The full `recipes.test.ts` suite (240 tests) passes and the server build is clean, independently re-run by this verifier rather than trusting the SUMMARY's reported numbers.

---

*Verified: 2026-08-27*
*Verifier: Claude (gsd-verifier)*
