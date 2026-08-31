# Quick Task 260828-mem: Warn on duplicate recipe/ingredient name - Context

**Gathered:** 2026-08-28
**Status:** Ready for planning

<domain>
## Task Boundary

Warn (non-blocking) the owner when a recipe or ingredient name they're entering matches an existing one. Currently there is no duplicate-name detection anywhere — no DB unique constraint on `recipes.name`/`ingredients.name`, no server-side check, no client-side check. A duplicate is silently allowed today (inserts a second row with the same name).

Two forms need this:
- `apps/barback/src/components/views/AddEditRecipeView.tsx` — recipe `name` field
- `apps/barback/src/components/views/AddEditIngredientView.tsx` — ingredient `name` field

</domain>

<decisions>
## Implementation Decisions

### Warning presentation
- Inline text directly under the Name field, updating live as the owner types — not a top-of-form Alert banner (that pattern is already used for AI-extraction confidence warnings and shouldn't be conflated with this unrelated signal).
- Non-blocking: Save must still work normally even when the warning is showing. This is a heads-up, not validation that prevents submission.

### Claude's Discretion
- Exact wording (e.g. "A recipe named '{name}' already exists" / "An ingredient named '{name}' already exists").
- Exact visual treatment of the inline warning text (color, icon, antd component — e.g. a small `Typography.Text type="warning"` or similar lightweight element consistent with existing antd usage in this app; this is NOT an antd Form.Item validateStatus pattern since no precedent exists for that in this codebase per investigation — a simple non-form-validation element rendered conditionally below the Form.Item is fine).
- Name comparison: case-insensitive, trimmed exact match — following this project's established convention from `findCategoryMatch`/`findIngredientMatch` in `apps/server/src/routes/bottles.ts` (`.trim().toLowerCase()` on both sides).
- Edit-mode exclusion: when editing an existing recipe/ingredient without changing its name, must not warn against itself — exclude the current record's own id from the comparison list (both views already distinguish add/edit mode via an optional `recipe`/`ingredient` prop with `.id` available in edit mode).
- Data source: neither view currently calls `useRecipes()`/`useIngredients()` — add the call in each view. Since both are TanStack Query hooks keyed on `['recipes']`/`['ingredients']`, this dedupes against other already-mounted consumers (e.g. `RecipeList.tsx`, `IngredientList.tsx`) rather than firing a genuinely new network round-trip in most navigation flows.
- This is client-side only — no server-side duplicate check, no DB unique constraint, no schema change. Purely a UI heads-up using data already available (or cheaply fetchable) client-side.

</decisions>

<specifics>
## Specific Ideas

No mockups — a small, self-contained warning-text addition to two existing forms.

</specifics>

<canonical_refs>
## Canonical References

`apps/barback/src/components/views/AddEditIngredientView.tsx`'s `confidenceWarning` Alert (the closest existing "non-blocking warning" precedent in this codebase, though a different UI shape per the locked decision above); `apps/server/src/routes/bottles.ts`'s `findCategoryMatch`/`findIngredientMatch` (the established trim/lowercase name-comparison convention to follow).

</canonical_refs>
