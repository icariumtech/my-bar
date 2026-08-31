---
status: complete
phase: 07-ai-recipe-creation
source: [07-01-SUMMARY.md, 07-02-SUMMARY.md, 07-03-SUMMARY.md, 07-04-SUMMARY.md]
started: 2026-08-29T16:03:00Z
updated: 2026-08-29T16:12:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Cold Start Smoke Test
expected: Kill any running server/service. Clear ephemeral state (temp DBs, caches, lock files). Start the application from scratch. Server boots without errors, any seed/migration completes, and a primary query (health check, homepage load, or basic API call) returns live data.
result: pass

### 2. URL recipe extraction (D1)
expected: Owner-supplied recipe URL is fetched, extracted to readable text, and sent to Claude for structured extraction, returning a form-ready prefill via POST /api/recipes/extract-from-url
result: pass
source: automated
coverage_id: D1

### 3. Per-field confidence flagging on URL extraction (D2)
expected: Per-field confidence flagging - unmatched category, below-threshold ingredient confidence, and inexact unit mapping are all surfaced via lowConfidenceFields without failing the whole extraction
result: pass
source: automated
coverage_id: D2

### 4. URL extraction failure modes degrade safely (D3)
expected: Every URL-extraction failure mode (SSRF-blocked host, fetch failure, no article found, Claude refusal/rejection) degrades to a generic 500 with no leaked internal error detail, so the owner falls back to manual entry
result: pass
source: automated
coverage_id: D3

### 5. SSRF validation blocks private/reserved ranges (D4)
expected: SSRF validation blocks every documented private/reserved/metadata IPv4 and IPv6 range, including via redirect, and never buffers an oversized response body
result: pass
source: automated
coverage_id: D4

### 6. Photo recipe extraction returns same shape as URL (D1)
expected: POST /api/recipes/extract-from-photo returns the same recipeExtractionResponse shape as /extract-from-url for an equivalent mocked extraction, via Claude Vision
result: pass
source: automated
coverage_id: D1

### 7. Oversized photo payload is rejected (D2)
expected: An oversized photo payload is rejected before any Claude Vision call is made - bodyLimit (413) at the HTTP layer, Zod .max(8_000_000) (schema-level, defense-in-depth) below it. (Covered by passing automated integration/unit tests; flagged for human confirmation because the SUMMARY's coverage entry was missing its human_judgment flag.)
result: pass

### 8. Anthropic rejection/refusal on photo path degrades safely (D3)
expected: Anthropic client rejection or refusal (stop_reason 'refusal') degrades to a generic 500 with no leaked detail, matching /extract-from-url's convention. (Covered by passing automated integration tests; flagged for human confirmation because the SUMMARY's coverage entry was missing its human_judgment flag.)
result: pass

### 9. Frontend extraction hooks are typed and ephemeral (D4)
expected: The frontend has typed, ephemeral (non-cached) mutation hooks for both extraction paths, matching useRecognizeBottle.ts's existing pattern exactly - re-running an extraction always makes a fresh call rather than serving a stale cached result. (Covered by passing tsc/build static checks; flagged for human confirmation because the SUMMARY's coverage entry used a non-standard verification kind.)
result: pass

### 10. IngredientPicker suggestedText prefill (D1)
expected: IngredientPicker accepts an optional suggestedText prop that prefills the search combobox as uncommitted text only when nothing is committed, mirroring CategoryPicker's existing suggestedText fix exactly
result: pass
source: automated
coverage_id: D1

### 11. IngredientListForm low-confidence row tinting (D2)
expected: IngredientListForm accepts ingredientSuggestions/lowConfidenceFields props, passes per-row suggestedCategoryName to IngredientPicker, and tints the whole ingredient row amber when the row or any of its sub-fields is flagged low-confidence - with zero visual change when the props are omitted
result: pass
source: automated
coverage_id: D2

### 12. Manual recipe entry unchanged (D1)
expected: Manual recipe entry is completely unchanged - the full pre-existing AddEditRecipeView.test.tsx suite (9 tests) still passes unmodified
result: pass
source: automated
coverage_id: D1

### 13. Import from URL via popover
expected: Import from URL is a Popover-triggered action on the Add Recipe form (never a Modal); a successful extraction prefills name/ingredients/method and the Fetch button is a no-op on an empty/whitespace URL
result: pass

### 14. Scan Photo via camera/library
expected: Scan Photo offers Take Photo / Choose from Library via two always-mounted hidden inputs (exactly one capture=environment, never toggled dynamically); a selected photo runs through rotation/conversion then the photo-extraction call and prefills the form identically to the URL path
result: pass

### 15. Low-confidence fields clear on edit (D4)
expected: Extracted data always prefills the form for review - nothing is ever auto-saved; Save Recipe still submits through the existing path; per-field low-confidence flags (amber left border on Recipe Name/Method/Garnish, row tint on ingredient rows) clear the moment the owner edits that field
result: pass
source: automated
coverage_id: D4

### 16. Failed extraction shows dismissible alert without losing progress (D5)
expected: A failed extraction (URL or photo) shows a dismissible "Couldn't extract recipe" alert with the exact expected body copy and leaves the form exactly as it was - no progress lost
result: pass
source: automated
coverage_id: D5

## Summary

total: 16
passed: 16
issues: 0
pending: 0
skipped: 0

## Gaps

[none yet]
