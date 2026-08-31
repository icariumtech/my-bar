---
phase: quick/260828-mem-warn-non-blocking-when-a-recipe-or-ingre
verified: 2026-08-28T16:30:00Z
status: passed
score: 4/4 must-haves verified
behavior_unverified: 0
overrides_applied: 0
---

# Quick Task 260828-mem: Warn on duplicate recipe/ingredient name — Verification Report

**Task Goal:** Warn (non-blocking) when a recipe or ingredient name matches an existing one, with an inline message under the Name field
**Verified:** 2026-08-28T16:30:00Z
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Typing a recipe name in AddEditRecipeView that matches (trimmed, case-insensitive) an existing recipe's name shows an inline warning below the Name field, live as the owner types — Save remains enabled and works normally | ✓ VERIFIED | `AddEditRecipeView.tsx:293-300` derives `duplicateRecipeName` from `Form.useWatch('name', form)` + `useRecipes()` data with `.trim().toLowerCase()` comparison; rendered at lines 541-548 as a sibling `Typography.Text` immediately after the Name `Form.Item`. Test `'shows a warning when the typed name matches an existing recipe (add mode)'` (line 1565) passes live. |
| 2 | Typing an ingredient name in AddEditIngredientView that matches (trimmed, case-insensitive) an existing ingredient's name shows an inline warning below the Name field, live as the owner types — Save remains enabled and works normally | ✓ VERIFIED | `AddEditIngredientView.tsx:226-235` mirrors the same pattern using `useIngredients()`; rendered at lines 301-308. Test `'shows a warning when the typed name matches an existing ingredient (add mode)'` (line 694) passes live. |
| 3 | In edit mode, editing a recipe/ingredient without changing its name never warns against itself (the current record's own id is excluded from the match) | ✓ VERIFIED | `AddEditRecipeView.tsx:297`: `r.id !== recipe?.id`; `AddEditIngredientView.tsx:231`: `i.id !== ingredient?.id`. Self-exclusion tests (line 1577, line 707) pass live, confirming no warning shows when the record's own unchanged name is loaded. |
| 4 | The warning is a plain conditional render below the Form.Item, not a Form.Item `rules` validator — it never sets validateStatus and never blocks onFinish/submit | ✓ VERIFIED | Grep confirms `duplicateRecipeName`/`duplicateIngredientName` never appear inside `nameRules` or any `rules` array; `validateStatus`/`help` props are absent from both files entirely (0 matches). Both `handleSubmit` functions are unchanged from pre-existing logic and remain wired via `onFinish={handleSubmit}` — no interaction with the duplicate-check derivation. |

**Score:** 4/4 truths verified (0 present, behavior-unverified)

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `apps/barback/src/components/views/AddEditRecipeView.tsx` | `useRecipes()` call, `Form.useWatch('name', form)`, duplicate derivation excluding `recipe?.id`, inline warning below name `Form.Item` | ✓ VERIFIED | All present at lines 61, 293-300, 541-548. `Typography` added to antd import (line 3). |
| `apps/barback/src/components/views/AddEditIngredientView.tsx` | `useIngredients()` call, `Form.useWatch('name', form)`, duplicate derivation excluding `ingredient?.id`, inline warning below name `Form.Item` | ✓ VERIFIED | All present at lines 104, 226-235, 301-308. `Typography` import reused (already present). |
| `apps/barback/src/components/views/AddEditRecipeView.test.tsx` | `GET /api/recipes` stub, tests for warning-appears/self-exclusion/case-insensitive matching | ✓ VERIFIED | `describe('duplicate name warning (quick 260828-mem)', ...)` at line 1564 with 4 tests; all pass. |
| `apps/barback/src/components/views/AddEditIngredientView.test.tsx` | `GET /api/ingredients` stub, tests for warning-appears/self-exclusion/case-insensitive matching | ✓ VERIFIED | `describe('duplicate name warning (quick 260828-mem)', ...)` at line 693 with 4 tests; all pass. |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|----|--------|---------|
| `Form.useWatch('name', form)` | Duplicate warning render | trim/lowercase compare against `useRecipes()`/`useIngredients()` data, self-id excluded | ✓ WIRED | Confirmed by direct code read at both call sites; live typing tests (`fireEvent.change`) exercise the full chain end-to-end and pass. |
| Duplicate warning | `Form.Item rules`/`onFinish` | isolation — must never touch validation/submit path | ✓ VERIFIED ISOLATED | `duplicateRecipeName`/`duplicateIngredientName` grep shows zero references inside `rules`; `validateStatus`/`help` grep returns zero matches in either file; `handleSubmit`/`onFinish` wiring unchanged. |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| AddEditRecipeView + AddEditIngredientView test files | `pnpm --filter @my-bar/barback exec vitest run src/components/views/AddEditRecipeView.test.tsx src/components/views/AddEditIngredientView.test.tsx` | 73/73 passed (2 test files) | ✓ PASS |
| Full barback test suite (regression check) | `pnpm --filter @my-bar/barback test` | 260/260 passed across 27 test files | ✓ PASS |
| Production build | `pnpm --filter @my-bar/barback build` | Clean `tsc --noEmit` + `vite build` (only a pre-existing chunk-size advisory, unrelated to this change) | ✓ PASS |

### Anti-Patterns Found

None. Grep for `TBD|FIXME|XXX|TODO|HACK|PLACEHOLDER|placeholder|coming soon|not yet implemented` across both modified view files returned no matches outside legitimate `Input placeholder=` props (excluded from the search).

### Requirements Coverage

No formal REQUIREMENTS.md IDs are declared for this quick task (`requirements: []` in PLAN frontmatter) — not applicable.

### Human Verification Required

None. All four must-have truths were directly confirmed by reading the modified source (non-blocking wiring, case-insensitive/trimmed matching, edit-mode self-exclusion) and by running the actual test suite and build, not by trusting SUMMARY.md's narrative.

### Gaps Summary

No gaps. Both views implement the warning exactly as specified: live `Form.useWatch`-driven derivation, trimmed/case-insensitive comparison, self-id exclusion in edit mode, and a fully isolated sibling render with zero touchpoints on `rules`/`validateStatus`/`onFinish`. The disclosed Rule 1 deviation in SUMMARY.md (fixing a cache-invalidation race between `AddEditIngredientView`'s new `useIngredients()` observer and `AddEditRecipeView`'s optimistic `setQueryData` on the full-screen ingredient-creation flow) is a test-fixture fix only (`AddEditRecipeView.test.tsx`'s `stubFetch`), does not touch production logic beyond what's already reviewed above, and is confirmed harmless by the full 260/260 passing suite.

---

_Verified: 2026-08-28T16:30:00Z_
_Verifier: Claude (gsd-verifier)_
