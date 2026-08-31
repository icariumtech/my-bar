# Quick Task 260827-vi7: Recipe ingredient row polish - Context

**Gathered:** 2026-08-27
**Status:** Ready for planning

<domain>
## Task Boundary

Three UI simplifications to the recipe ingredient row (`apps/barback/src/components/IngredientListForm.tsx` and `apps/barback/src/components/pickers/IngredientPicker.tsx`):

1. Replace the text `Tag` badges ("Not in inventory" / blue, "Low confidence" / gold) with small icon-only warning indicators — red for "not in inventory", yellow for "low confidence" — instead of text.
2. Narrow the unit dropdown's column width and give that space to the ingredient picker's combobox, which currently reads too narrow relative to how much text it needs to show (category/ingredient names).
3. Remove the "Must be this specific ingredient" checkbox in `IngredientPicker.tsx` entirely. When a specific ingredient is selected, `requiresSpecific` is always `true` going forward (matching the pattern the server-side auto-match extraction path already uses). If the owner wants a category-level (substitutable) line, they simply don't pick a specific ingredient — they leave the row at category-only.

</domain>

<decisions>
## Implementation Decisions

### Icon badges
- Icon-only, no text label in the row itself. Use `@ant-design/icons` (already a dependency), following this app's existing icon-import convention (named imports, no wrapper component). `MakeableStatusBadge.tsx` already uses `WarningOutlined` for a similar tri-state status signal — reasonable precedent to check for consistency, though the exact icon choice is left to implementation.
- Preserve the original text ("Not in inventory" / "Low confidence") as an accessible label — e.g. a `Tooltip` on hover/focus and an `aria-label` or `title`, so the meaning isn't lost for someone who can't rely on color alone. This wasn't explicitly requested but is a reasonable minimum-bar accessibility default; use judgment on the exact mechanism (Tooltip is antd's standard pattern, already available).
- Red for "not in inventory", yellow/gold for "low confidence" — keep them visually distinct colors as they are today (blue → red is a real color change; gold stays gold/yellow).

### Row layout
- Reduce `UnitDropdown`'s flex-basis and increase the `IngredientPicker` wrapper's flex-basis correspondingly, so the picker (which needs to show longer ingredient/category names) gets more of the row's width and the unit dropdown (short values like "oz", "dash", "tsp") gets less. Current ratio is picker:qty:unit = `1 : 0.5 : 0.75`. Exact new ratio is left to implementation judgment — the goal is a visibly narrower unit column and a visibly wider picker, not a precise pixel target.

### Removing the `requiresSpecific` checkbox
- Confirmed and accepted consequence: this removes the only UI path to the "specific ingredient selected but substitutable" state (`ingredientId` set + `requiresSpecific: false`), which currently drives the makeable engine's yellow "substitution available" status (`apps/server/src/services/makeableEngine.ts`) and the recipe-name-display fallback logic (`RecipeDetailView.tsx`, `RecipeDetail.tsx`, `RecipeCard.tsx`). The owner's stated workflow going forward: if a line doesn't need a specific ingredient, leave it at category-only (no `ingredientId`) rather than picking one and marking it substitutable. This is an accepted, deliberate simplification — do not attempt to preserve the tri-state distinction some other way.
- When a specific ingredient is selected in `IngredientPicker`, always set `requiresSpecific: true` (as it already does at selection time) with no way to toggle it afterward. Remove the `Checkbox` import/JSX, `handleCheckboxChange`, and the associated doc comment describing the checkbox.
- Do NOT change the makeable engine itself (`makeableEngine.ts`) — its `requiresSpecific`-driven branching stays as-is; it simply becomes unreachable via new UI-created rows going forward. Existing recipe data with `requiresSpecific: false` + a set `ingredientId` (from before this change) continues to work exactly as today — no backfill/migration.
- Existing tests exercising the checkbox (`IngredientPicker.test.tsx`'s uncheck test) and any other test fixtures pairing `ingredientId` with `requiresSpecific: false` that specifically test the picker's own UI behavior should be removed/updated; fixtures elsewhere (makeable engine tests, display-name tests) that test the *consumption* of this existing data combination should NOT be changed — that behavior must remain correct for old data.

### Claude's Discretion
- Exact icon components and their sizes/colors (matching antd/existing app conventions).
- Exact new flex ratios for the row layout.
- Exact Tooltip/accessible-label wording and placement.

</decisions>

<specifics>
## Specific Ideas

No mockups — small, self-contained polish items. Reference recipe used throughout this whole thread ("21st Century") remains a good manual smoke-test case for the icon/badge visual change.

</specifics>

<canonical_refs>
## Canonical References

`apps/barback/src/components/MakeableStatusBadge.tsx` (existing icon-based tri-state status precedent — `CheckCircleOutlined`/`CloseCircleOutlined`/`WarningOutlined`); `.planning/quick/260826-ord-recipe-ingredient-creation-ux-flag-extra/` and `.planning/quick/260827-n4d-fix-ingredientpicker-showing-category-na/` (where the current Tag-based badges and picker priority logic were built — unaffected by the icon-only visual change, only rendering changes); `packages/shared/src/recipe.ts` comment on `requiresSpecific`'s default/role (documents the field's current semantics, to be updated if the removed-checkbox comment references it).

</canonical_refs>
