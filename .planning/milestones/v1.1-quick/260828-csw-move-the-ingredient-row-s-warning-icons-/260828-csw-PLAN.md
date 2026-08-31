---
phase: quick
plan: 260828-csw
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/barback/src/components/IngredientListForm.tsx
  - apps/barback/src/components/IngredientListForm.test.tsx
autonomous: true
requirements: []

estimate:
  tokens: 20000
  raw_tokens: 14000
  tasks: 1
  confidence: high

must_haves:
  truths:
    - "When a row has a 'Not in inventory' and/or 'Low confidence' icon, the icon(s) render to the LEFT of the IngredientPicker on the same horizontal line, not stacked above it."
    - "When a row has neither icon, the IngredientPicker occupies the full row width exactly as before (no leftover gap)."
  artifacts:
    - apps/barback/src/components/IngredientListForm.tsx
  key_links:
    - "The new flex-row wrapper lives INSIDE the existing ingredient-picker-col-{index} div (which stays flex:1.5) — it does not change that outer div's own flex sizing, only what's rendered inside it."
---

<objective>
Move the ingredient row's "Not in inventory"/"Low confidence" warning icons from stacking ABOVE the IngredientPicker to sitting to its LEFT, on the same row.

Purpose: The icons currently render as a block-level sibling row above the picker inside a `<>...</>` fragment, pushing the picker down and wasting vertical space. Moving them to the left, inline with the picker, is a pure layout fix with no behavior change.

Output: `IngredientListForm.tsx`'s per-row render-prop wraps the icon badges div and `<IngredientPicker>` in a shared flex-row container instead of a plain fragment; a test confirms the icon(s) and picker share one row.
</objective>

<execution_context>
@$HOME/.claude/gsd-core/workflows/execute-plan.md
@$HOME/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@apps/barback/src/components/IngredientListForm.tsx
@apps/barback/src/components/IngredientListForm.test.tsx
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: Wrap warning icons + IngredientPicker in a horizontal flex row</name>
  <files>apps/barback/src/components/IngredientListForm.tsx, apps/barback/src/components/IngredientListForm.test.tsx</files>
  <behavior>
    - Test: when both `needsCreation` and `rowFlagged` are true (via `ingredientSuggestions` + `lowConfidenceFields` props), a new `data-testid="ingredient-picker-row-{index}"` wrapper has `style.display === 'flex'`, and that wrapper contains (via jest-dom `toContainElement`) both icon `role="img"` elements AND the row's `combobox`, proving they are siblings in one row rather than a stacked block above it.
    - Test: when neither `needsCreation` nor `rowFlagged` is true (no props passed, matching the existing "renders exactly as today" case), the `ingredient-picker-row-0` wrapper has exactly one child element (only the picker's own wrapper — no empty icons div taking up a gap).
  </behavior>
  <action>
    In `IngredientListForm.tsx`'s per-row `Form.Item noStyle shouldUpdate` render-prop (the function currently returning a `<>...</>` fragment around the conditional icons `<div style={{ display: 'flex', gap: 6, marginBottom: 4 }}>` and `<IngredientPicker>`), replace the outer fragment with a `<div data-testid={`ingredient-picker-row-${field.name}`} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>`. Keep the inner icons `<div style={{ display: 'flex', gap: 6 }}>` (drop `marginBottom: 4` — no longer needed once the icons sit beside the picker instead of above it) and its `needsCreation && (...)` / `rowFlagged && (...)` children, Tooltip wrappers, aria-labels, and icon colors completely unchanged — only remove the now-redundant `marginBottom`. The conditional `{(needsCreation || rowFlagged) && (...)}` gate around the icons div stays exactly as-is, so when neither is true the icons div renders nothing at all (no empty-gap sibling). Wrap `<IngredientPicker>` itself in a new `<div style={{ flex: 1 }}>` so it fills the remaining row width beside the icons (IngredientPicker's root AutoComplete is width:100% of its own immediate parent, so this wrapper — not IngredientPicker.tsx — is what needs `flex: 1`; do not modify IngredientPicker.tsx). Do not touch the existing outer `ingredient-picker-col-${field.name}` div (stays `flex: 1.5, margin: 0`) — this new flex row lives inside it, replacing only the fragment.

    Add the two behavior tests above to `IngredientListForm.test.tsx` as a new `describe('warning icons row layout (quick 260828-csw)', ...)` block, following this file's existing `renderInForm`/`stubFetch` helper pattern used throughout the suite.
  </action>
  <verify>
    <automated>pnpm --filter @my-bar/barback test -- IngredientListForm.test.tsx</automated>
  </verify>
  <done>Both new tests pass, and the full existing IngredientListForm.test.tsx suite (including the "row layout (quick 260827-vi7)" flex-ratio test and all badge-visibility tests) still passes unmodified.</done>
</task>

</tasks>

<verification>
Run `pnpm --filter @my-bar/barback test -- IngredientListForm.test.tsx` — all tests pass, including the two new layout tests and every pre-existing test in the file (badge visibility/priority, onRequestCreateIngredient wiring, flex-ratio row layout).
</verification>

<success_criteria>
- Warning icon(s) render immediately to the left of the IngredientPicker, vertically centered, on one row — never stacked above it.
- A row with no warning icons shows the picker at full row width, with no leftover gap.
- No visual/behavioral change to the Tooltip text, aria-labels, icon components, or icon colors.
- No change to the outer `ingredient-picker-col-{index}` div's own `flex: 1.5` sizing.
</success_criteria>

<output>
Create `.planning/quick/260828-csw-move-the-ingredient-row-s-warning-icons-/260828-csw-SUMMARY.md` when done
</output>
