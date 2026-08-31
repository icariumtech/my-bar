# Quick Task 260826-ord: Recipe ingredient-creation UX: flag extracted ingredients/categories that don't exist in the DB yet, and replace the inline mini-form with a full-screen Add Ingredient flow that returns to the in-progress recipe on save - Context

**Gathered:** 2026-08-26
**Status:** Ready for planning

<domain>
## Task Boundary

Two related additions to the recipe-creation flow in apps/barback:

1. When AI recipe extraction (URL/photo/text) produces an ingredient or category with no matching DB record, show a distinct "needs creation" indicator — separate from the existing amber low-confidence row tint (`packages/shared/src/recipeExtraction.ts`'s `lowConfidenceFields`/`RECIPE_EXTRACTION_LOW_CONFIDENCE_THRESHOLD` mechanism). Today this condition is only implicit (an absent `categoryId` plus `suggestedCategoryName` populated into the picker's uncommitted search text) — there is no dedicated flag or visual signal for it.

2. Replace `IngredientPicker.tsx`'s current inline mini-form (name/category/in-stock only, via `CREATE_INGREDIENT_VALUE` sentinel + `creating` state, lines ~217-300) with a full-screen `AddEditIngredientView` flow when creating a new ingredient mid-recipe, returning to the in-progress recipe on save. `IngredientPicker` is used exclusively via `IngredientListForm`, which is used exclusively for recipe ingredient lines — so this change is naturally scoped to the recipe-creation context with no risk of touching other ingredient-selection flows in the app.

</domain>

<decisions>
## Implementation Decisions

### Missing-item visual indicator
- Use a badge/tag on the row (e.g. "New" or "Not in inventory") next to the picker, distinct from the existing amber low-confidence row tint. Do not just recolor the existing tint mechanism — this needs to read as a different kind of signal from "low confidence."

### Category creation scope
- Leave category creation as the existing one-click inline create (`CREATE_CATEGORY_VALUE` sentinel, `useCreateCategory`) — unchanged. Only ingredient creation moves to the full-screen flow. Categories are just a name; a full form adds no value there.

### Return-to-recipe behavior
- When the full-screen Add Ingredient flow saves and returns to the recipe, the specific row that triggered the flow must have the newly created ingredient auto-filled/selected — the owner should never need to re-open the picker and re-select what they just created.

### Claude's Discretion
- Exact architecture for preserving the in-progress recipe Form's state across the full-screen navigation (e.g. keeping `AddEditRecipeView` mounted underneath while `AddEditIngredientView` renders on top as a `RecipesTab`-local view-state addition, vs. lifting form values to state) — pick whichever keeps the existing `RecipesTab`/`IngredientsTab` view-state architecture (local `useState<'list'|'add'|'detail'|...>` per tab, no router) cleanest and avoids introducing cross-tab shared state in `App.tsx`.
- Exact shape/wording of the "needs creation" badge/tag (text, icon, placement) — match existing antd Tag/Badge conventions already used elsewhere in the app (e.g. the "Verified online"/"Label only" source-honesty badge from Phase 8, `deriveVerificationBadgeLabel` pattern in `AddEditIngredientView.tsx`).
- Whether the full-screen `AddEditIngredientView` invoked from mid-recipe should carry over the `suggestedCategoryName`/typed search text as a prefill (recommended: yes, prefill the name field from what the owner typed in the picker, and category from `suggestedCategoryName` if present) — pick whatever avoids the owner re-typing what they already entered in the picker's search box.
- Whether creating a new category from within this full-screen ingredient form (if the desired category doesn't exist yet either) should reuse `AddEditIngredientView`'s own existing `CategoryPicker` inline-create (already built in, per Phase 8/prior work) rather than adding anything new — yes, reuse as-is, no new category-creation mechanism needed here.

</decisions>

<specifics>
## Specific Ideas

No specific mockups or examples beyond the decisions above — open to standard antd-based implementation matching existing app conventions (Spin/Tag/Alert patterns already used in `AddEditRecipeView.tsx`, `AddEditIngredientView.tsx`, `ReconciliationField.tsx`).

</specifics>

<canonical_refs>
## Canonical References

No external specs — requirements fully captured in decisions above. Relevant prior-art in this codebase: `.planning/phases/07-ai-recipe-creation/07-UI-SPEC.md` (extraction UI conventions), `.planning/phases/08-ai-bottle-web-lookup-verification/08-CONTEXT.md` D-10 (source-honesty badge precedent for the new "needs creation" badge's styling approach).

</canonical_refs>
