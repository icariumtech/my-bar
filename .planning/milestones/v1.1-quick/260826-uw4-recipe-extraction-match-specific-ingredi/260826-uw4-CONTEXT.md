# Quick Task 260826-uw4: Recipe extraction ingredient-level matching + indicator fixes - Context

**Gathered:** 2026-08-26
**Status:** Ready for planning

<domain>
## Task Boundary

Bug report from real usage of a URL/text-pasted recipe ("21st Century" cocktail): "Simple Syrup" and "Lemon Juice" resolved only to their categories (Staples, Juice) as expected for generic items, but "Lillet Blanc" and "White Creme de Cacao" — both genuinely absent from the owner's inventory — got no "Not in inventory" indicator at all, because the extraction/matching pipeline has never attempted to match a SPECIFIC ingredient name against the `ingredients` table; it only ever matches the CATEGORY guess. Separately, the amber low-confidence row highlight (an older, unrelated mechanism from Phase 7) is a full-row background tint the owner wants replaced with a small indicator, matching the visual weight of the new "Not in inventory" badge.

Three related fixes:
1. Extraction pipeline should identify a specific ingredient name per line (distinct from the category guess) and attempt to match it against the owner's actual `ingredients` table.
2. The "Not in inventory" badge (shipped in quick task 260826-ord) must also fire when a specific ingredient name was extracted but doesn't match anything in inventory — even when its category matched fine. Today the badge's condition (`categoryId === undefined`) only detects a failed category match, which is a distinct and narrower condition.
3. Replace the full-row amber low-confidence background tint with a small icon/tag indicator, consistent with the "Not in inventory" badge's visual language.

</domain>

<decisions>
## Implementation Decisions

### Ingredient-name match strictness
- Exact/near-exact matching only (case-insensitive, trim punctuation/whitespace) — same conservative approach already used for category matching (`findCategoryMatch`). Do not attempt fuzzy/typo-tolerant matching; a wrong-guess match to an unrelated bottle is worse than no match (falls back to "not in inventory," which is the safe/correct outcome for an unmatched name anyway).

### Low-confidence indicator style
- Replace the full-row amber background tint with a small icon or tag next to the picker, not a whole-row treatment — matches the "Not in inventory" badge's existing visual weight/placement convention (a small Tag rendered above/beside the row's IngredientPicker, per `IngredientListForm.tsx`'s existing "Not in inventory" Tag implementation).

### Claude's Discretion
- Exact shared-schema shape for carrying the extracted specific-ingredient name (e.g. a new `suggestedIngredientName` field on `extractedRecipeIngredient` in `packages/shared/src/recipeExtraction.ts`, parallel to the existing `suggestedCategoryName`) and whether/how the Claude extraction prompt needs updating to reliably produce a per-line ingredient name distinct from a bare category guess (e.g. "Lillet Blanc" vs. a generic "Simple Syrup"/"Lemon Juice" that may not warrant a specific-ingredient match attempt at all — a generic pantry item shouldn't get flagged as "not in inventory" just because no ingredient is literally named "Simple Syrup").
- Whether ingredient-name matching should be scoped to search only within the already-matched category (if any) or across all ingredients — pick whichever avoids false matches and keeps the change minimal relative to the existing `findCategoryMatch` pattern.
- Exact icon/tag content and styling for the new low-confidence indicator (e.g. reuse antd's `Tag`/`Tooltip`/a small warning icon) — match existing app conventions, distinguishable from the "Not in inventory" Tag's color/wording so the two remain visually distinct signals answering different questions.
- Whether the "Not in inventory" badge's underlying condition needs restructuring (e.g. splitting into two independently-computed booleans — "category unmatched" and "ingredient unmatched" — that both render the same badge, vs. one broader combined condition) — pick whichever keeps `IngredientListForm.tsx` clean and testable.

</decisions>

<specifics>
## Specific Ideas

Real recipe used to surface this bug (useful as a manual test case): "21st Century" — 1 tsp Simple Syrup, 3/4oz Lemon Juice, 1/2oz White Creme de Cacao, 1/2oz Lillet Blanc, 1-1/2oz Gin, top Lychee Foam, Lemon Twist. Expect: Simple Syrup/Lemon Juice resolve to category only, no badge (generic pantry items, not a specific-ingredient case). Lillet Blanc/White Creme de Cacao (assuming absent from inventory): category may or may not match, but the "Not in inventory" badge must appear regardless, since the specific bottle doesn't exist.

</specifics>

<canonical_refs>
## Canonical References

Prior art in this codebase: `apps/server/src/routes/bottles.ts`'s `findCategoryMatch` (the existing case-insensitive exact-match pattern to mirror for ingredient-name matching); `.planning/quick/260826-ord-recipe-ingredient-creation-ux-flag-extra/260826-ord-SUMMARY.md` (the "Not in inventory" badge this task extends/fixes); `.planning/phases/07-ai-recipe-creation/07-03-SUMMARY.md` (the amber low-confidence row-tint mechanism this task replaces the visual treatment of, without changing its underlying confidence/unit-mapping trigger conditions).

</canonical_refs>
