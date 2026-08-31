---
phase: quick/260827-n4d-fix-ingredientpicker-showing-category-na
verified: 2026-08-27T22:00:36Z
status: passed
score: 6/6 must-haves verified
behavior_unverified: 0
overrides_applied: 0
---

# Quick Task 260827-n4d Verification Report

**Task Goal:** Fix IngredientPicker showing category name instead of specific suggested ingredient name; add a generic-ingredient denylist safety net; bump recipe extraction effort from low to medium for more consistent specific-vs-generic classification.

**Verified:** 2026-08-27T22:00:36Z
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | A row with `categoryId` set but `ingredientId` null and `suggestedText` present shows the specific-product name, not the category name | VERIFIED | `IngredientPicker.tsx` lines 71-73 (useState initializer: `value.ingredientId === null && suggestedText !== undefined ? suggestedText : ''`) and lines 110-132 (useEffect: `ingredientId` branch checked first, then `suggestedText !== undefined` branch, then `categoryId` branch). Test `'shows suggestedText over the auto-matched category name when only categoryId is committed (the bug fix, quick 260827-n4d)'` (IngredientPicker.test.tsx:325-337) asserts combobox shows `'Mezcal'` and explicitly `not.toHaveValue(fixtureCategory.name)`. Ran and passed (full barback suite 248/248). |
| 2 | A row with `ingredientId` set still shows that ingredient's own name, ignoring stale `suggestedText` | VERIFIED | useEffect's first branch (`if (value.ingredientId)`) takes priority unconditionally. Test `'ignores suggestedText once a specific ingredient (ingredientId) is committed'` (IngredientPicker.test.tsx:312-323) renders with `ingredientId: fixtureIngredient.id` + `suggestedText: 'Mezcal'`, asserts combobox shows `fixtureIngredient.name`. Passed. |
| 3 | A row with a manually-chosen `categoryId` and no suggestion still shows the category name | VERIFIED | useEffect's third branch (`else if (value.categoryId)`) fires when `suggestedText === undefined`. Pre-existing coverage in IngredientPicker.test.tsx retained/passing; also exercised via `IngredientListForm.test.tsx` in the full suite run. |
| 4 | A generic bar-prep term on the denylist never gets `suggestedIngredientName` / the "Not in inventory" badge, regardless of Claude's raw output | VERIFIED | `recipes.ts` lines 163-186 define `GENERIC_INGREDIENT_DENYLIST` (16 terms: simple syrup, lemon/lime/orange juice variants, ice, soda/club soda, tonic water/tonic, egg white/whites/yolk/yolks) and `isGenericIngredientName()`. Line 261: `ingredientNameGuess && !isGenericIngredientName(ingredientNameGuess)` gates the `suggestedIngredientName` assignment. Test `"never sets suggestedIngredientName for a denylisted generic term..."` (recipes.test.ts:1296-1337) mocks Claude returning `ingredientName: 'Simple Syrup'`, asserts `suggestedIngredientName` is `undefined` while `categoryId` still resolves. Ran and passed (233/233 server suite). Badge wiring confirmed: `IngredientListForm.tsx:132` computes `ingredientUnmatched = suggestedIngredientName !== undefined && ingredientId === null` — since the field is never set for denylisted terms, the badge cannot fire. |
| 5 | A denylisted term the owner genuinely stocks under that literal name still resolves to a real match | VERIFIED | Denylist check (line 261) sits inside the `ingredientMatch ? ... : ingredientNameGuess && !isGenericIngredientName(...) ? ...` ternary — only reached when `ingredientMatch` is falsy, i.e. `findIngredientMatch` (which runs unconditionally above, line 244-246) is the first-tried path. Test `'still resolves a denylisted term to a real match if the owner genuinely stocks it (quick 260827-n4d)'` (recipes.test.ts:1339-1384) seeds an ingredient literally named "Simple Syrup", asserts `ingredientId` equals the seeded id and `requiresSpecific` is `true`. Passed. |
| 6 | `extractRecipeViaVision` runs with `output_config.effort: 'medium'`; `bottles.ts`'s `effort: 'low'` call sites untouched | VERIFIED | `recipes.ts:137` sets `effort: 'medium'`. `bottles.ts` still has 3 occurrences of `effort: 'low'` (lines 219, 421, 536) — grep-confirmed untouched. Test `"calls Claude with output_config.effort set to 'medium'"` (recipes.test.ts:1117-1153) asserts `create.mock.calls[0][0].output_config.effort` equals `'medium'`. Passed. `pnpm --filter @my-bar/server build` ran clean. |

**Score:** 6/6 truths verified (0 present, behavior-unverified)

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `apps/barback/src/components/pickers/IngredientPicker.tsx` | Three-tier priority (ingredientId > suggestedText > categoryId > empty) in useState initializer and useEffect | VERIFIED | Confirmed by direct read; matches plan's exact prescribed logic plus an additional Rule-1 fix (suggestedSyncKeyRef guard, documented below). |
| `apps/barback/src/components/pickers/IngredientPicker.test.tsx` | Renamed/updated committed test + new bug-scenario test | VERIFIED | Both present at lines 312 and 325, exercising the exact scenarios described. |
| `apps/barback/src/components/views/AddEditRecipeView.test.tsx` | Corrected stale assertion (`Lillet Blanc` instead of category name) | VERIFIED | Line 1422: `expect(rowCombobox).toHaveValue('Lillet Blanc')`. |
| `apps/server/src/routes/recipes.ts` | `GENERIC_INGREDIENT_DENYLIST`/`isGenericIngredientName` gating `suggestedIngredientName`; `effort: 'medium'` | VERIFIED | Confirmed by direct read at lines 137, 163-186, 261. |
| `apps/server/src/routes/recipes.test.ts` | Denylist-suppression test, denylisted-but-stocked-match test, effort assertion test | VERIFIED | All three present and passing (lines 1117, 1296, 1339). |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|----|--------|---------|
| `IngredientListForm`'s `pickerSuggestedText` | `IngredientPicker`'s `suggestedText` prop | `pickerSuggestedText = suggestedIngredientName ?? suggestedCategoryName` (IngredientListForm.tsx:94), passed as `suggestedText={pickerSuggestedText}` (line 154) | WIRED | Confirmed by grep + read of IngredientListForm.tsx. |
| Claude's raw `ingredientName` guess | `mapExtractionToPrefill`'s denylist gate | `!isGenericIngredientName(ingredientNameGuess)` condition (recipes.ts:261) | WIRED | Confirmed by direct read; gate only affects `suggestedIngredientName`, never `ingredientMatch`/`categoryMatch` resolution above it. |
| `suggestedIngredientName` (or its absence) | `ingredientUnmatched` badge | `ingredientUnmatched = suggestedIngredientName !== undefined && ingredientId === null` (IngredientListForm.tsx:132) | WIRED | Denylisted terms never set `suggestedIngredientName`, so the badge condition is structurally false for them. |
| `extractRecipeViaVision`'s `client.messages.create` | `output_config.effort` | `effort: 'medium'` literal (recipes.ts:137) | WIRED | Confirmed by direct read and passing assertion test. |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Barback picker/recipe-form suite | `pnpm --filter @my-bar/barback test -- IngredientPicker AddEditRecipeView` (ran full 27-file suite) | 248/248 passed | PASS |
| Server recipes route suite | `pnpm --filter @my-bar/server test -- recipes.test.ts` (ran full 14-file suite) | 233/233 passed | PASS |
| Server build | `pnpm --filter @my-bar/server build` | clean, no errors | PASS |
| `bottles.ts` effort sites untouched | `grep -n "effort" apps/server/src/routes/bottles.ts` | 3 occurrences, all `'low'` | PASS |

### Anti-Patterns Found

None. Scanned all 5 modified files for `TBD|FIXME|XXX|TODO|HACK|PLACEHOLDER` — zero matches.

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|--------------|--------|----------|
| RECIPE-AI-02 | 260827-n4d-PLAN.md | URL-based recipe extraction | SATISFIED | Route unaffected in shape; hardened by denylist + effort bump, both exercised by extract-from-url tests. |
| RECIPE-AI-03 | 260827-n4d-PLAN.md | Photo-based recipe extraction | SATISFIED | Shares `extractRecipeViaVision`/`mapExtractionToPrefill` — same fix applies uniformly (no route-specific logic bypasses the shared functions). |
| RECIPE-AI-04 | 260827-n4d-PLAN.md | Suggested-ingredient prefill / review-before-save | SATISFIED | IngredientPicker fix directly addresses this requirement's display correctness; badge/denylist interaction confirmed wired. |

### Deviation Review (Rule 1 auto-fix disclosed in SUMMARY.md)

The SUMMARY discloses one deviation: a `suggestedSyncKeyRef` guard added around the new `suggestedText` useEffect branch, to prevent it from re-firing (and stomping active typing) on every background TanStack Query refetch. Verified directly in `IngredientPicker.tsx` lines 79-87 and 117-122 — the guard compares a `${categoryId} ${suggestedText}` key against the last-applied one before calling `setSearch`. This is a defensive addition, not a scope change to the three-tier priority itself, and the full barback suite (including the two `IngredientListForm.test.tsx` tests the SUMMARY says would otherwise regress) passes. No concern.

### Human Verification Required

None — all must-haves resolved to VERIFIED via direct code read plus passing automated tests exercising the exact scenarios. The plan's own verification step 4 (manual re-run of "21st Century" extraction against real inventory) is explicitly deferred/non-blocking per the plan text itself, mirroring the same deferred item from the prior quick task 260826-uw4 — not a gap in this task's scope.

### Gaps Summary

No gaps found. All 6 must-have truths, all 5 artifacts, and all 4 key links verified directly against the codebase (not just SUMMARY claims). All automated test suites and the build pass.

---

_Verified: 2026-08-27T22:00:36Z_
_Verifier: Claude (gsd-verifier)_
