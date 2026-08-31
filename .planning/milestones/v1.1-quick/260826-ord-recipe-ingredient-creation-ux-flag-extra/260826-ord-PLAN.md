---
phase: quick
plan: 260826-ord
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/barback/src/components/IngredientListForm.tsx
  - apps/barback/src/components/IngredientListForm.test.tsx
  - apps/barback/src/components/pickers/IngredientPicker.tsx
  - apps/barback/src/components/pickers/IngredientPicker.test.tsx
  - apps/barback/src/components/views/AddEditIngredientView.tsx
  - apps/barback/src/components/views/AddEditIngredientView.test.tsx
  - apps/barback/src/components/views/AddEditRecipeView.tsx
  - apps/barback/src/components/views/AddEditRecipeView.test.tsx
autonomous: true
requirements: [RECIPE-AI-04, RECIPE-AI-05]

must_haves:
  truths:
    - Recipe ingredient rows populated by AI extraction with an unmatched category show a distinct "Not in inventory" badge, separate from the amber low-confidence tint, until the owner creates or selects a match (per CONTEXT.md's "Missing-item visual indicator" decision)
    - Selecting "+ Add new ingredient" in a recipe ingredient row's picker opens a full-screen Add Ingredient view (AddEditIngredientView), never the old inline mini-form
    - The full-screen form is prefilled with whatever the owner typed in the row's picker (Name) and, when present, the row's extraction-suggested category name (as an uncommitted Category suggestion)
    - Returning from the full-screen Add Ingredient view — via Back or Save — never loses any already-entered recipe field (name, other ingredient rows, method steps, glassware, garnish, description, tags)
    - Saving the full-screen form auto-selects the newly created ingredient (categoryId + ingredientId + requiresSpecific true) on the exact row that triggered creation, with no further owner action
    - Category creation stays the existing one-click inline "+ Add new category" flow, completely unaffected by this change
  artifacts:
    - apps/barback/src/components/IngredientListForm.tsx (renders the "Not in inventory" Tag per uncommitted+suggested row; forwards each row's `onRequestCreateIngredient(rowIndex, name, suggestedCategoryName)` request to its IngredientPicker's callback)
    - apps/barback/src/components/pickers/IngredientPicker.tsx (inline creation sub-form and its useCreateIngredient/useToggleStock calls removed; "+ Add new ingredient" now calls the required `onRequestCreateIngredient(name)` prop instead of opening local `creating` state)
    - apps/barback/src/components/views/AddEditRecipeView.tsx (`creatingIngredientFor` state + an early-return that swaps the whole view to AddEditIngredientView while the recipe `Form.useForm()` instance survives untouched; `onSaved` writes the triggering row's categoryId/ingredientId/requiresSpecific and optimistically appends to the `['ingredients']` query cache)
    - apps/barback/src/components/views/AddEditIngredientView.tsx (new optional `onSaved?: (ingredient: Ingredient) => void` prop, fired with the created record right before `onBack`, create-mode only)
  key_links:
    - "IngredientPicker's '+ Add new ingredient' select -> onRequestCreateIngredient(trimmed) -> IngredientListForm's per-row closure (adds rowIndex + suggestedText) -> AddEditRecipeView.handleRequestCreateIngredient -> creatingIngredientFor state -> early return renders AddEditIngredientView prefilled/suggestedCategoryName"
    - "AddEditIngredientView.handleSubmit's create path -> createIngredient.mutateAsync -> onSaved(created) -> AddEditRecipeView writes ['ingredients', rowIndex, {categoryId, ingredientId, requiresSpecific: true}] via form.setFieldValue + queryClient.setQueryData(['ingredients'], ...) -> onBack() clears creatingIngredientFor -> Form/IngredientListForm remount showing the row already resolved"
    - "form = Form.useForm() is created once per AddEditRecipeView mount and is independent of which JSX branch the component currently returns -> the conditional early-return to AddEditIngredientView never loses any value already in the recipe form's store"
---

<objective>
Two related additions to the recipe ingredient-creation flow in `apps/barback` (quick task 260826-ord): (1) a distinct "Not in inventory" badge on a recipe ingredient row whose AI-extracted category has no match in the database yet, separate from the existing amber low-confidence tint; and (2) replacing `IngredientPicker`'s inline mini-form for creating a new ingredient with a full-screen `AddEditIngredientView` flow that returns to the in-progress recipe with that exact row auto-filled.

Purpose: today an unmatched extraction category is only implicitly visible (an absent `categoryId` plus a suggested name quietly seeded into the picker's search box) and creating a new ingredient mid-recipe opens a cramped 3-field inline form (name/category/in-stock) instead of the app's real, full-featured ingredient form — this closes both gaps using patterns and components that already exist elsewhere in the app (the Phase 8 verification-badge Tag convention, and `AddEditIngredientView` itself, already reused as-is by `IngredientsTab`).

Output: `IngredientListForm` renders a row-level "Not in inventory" `Tag`; `IngredientPicker` no longer owns ingredient creation at all (only category creation, unchanged); `AddEditRecipeView` gains a full-screen ingredient-creation sub-view that keeps the recipe `Form` instance alive underneath and auto-resolves the triggering row on save.
</objective>

<execution_context>
@$HOME/.claude/gsd-core/workflows/execute-plan.md
@$HOME/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@apps/barback/src/components/pickers/IngredientPicker.tsx
@apps/barback/src/components/pickers/IngredientPicker.test.tsx
@apps/barback/src/components/IngredientListForm.tsx
@apps/barback/src/components/IngredientListForm.test.tsx
@apps/barback/src/components/views/AddEditRecipeView.tsx
@apps/barback/src/components/views/AddEditRecipeView.test.tsx
@apps/barback/src/components/views/AddEditIngredientView.tsx
@apps/barback/src/components/views/AddEditIngredientView.test.tsx
@apps/barback/src/components/IngredientsTab.tsx
@packages/shared/src/recipeExtraction.ts

Architecture decision (resolves CONTEXT.md's "Claude's Discretion" item on preserving Form state across the full-screen navigation): rather than adding a new view state to `RecipesTab.tsx`, the full-screen swap lives entirely inside `AddEditRecipeView` itself, as a local `creatingIngredientFor` state plus a conditional early return. `AddEditRecipeView` never unmounts during this — only the JSX it returns changes — so the `form` object returned by its own `Form.useForm()` call (a hook whose internal store is tied to the calling component's mount lifecycle, not to whether the `<Form>` JSX is currently rendered) keeps every already-typed value intact the whole time the full-screen ingredient form is shown on top. This avoids introducing cross-component view-state coordination in `RecipesTab.tsx` for a screen swap that only ever needs to talk to `AddEditRecipeView`'s own `form` instance.

`extractedRecipeIngredient` (`packages/shared/src/recipeExtraction.ts`) already carries `suggestedCategoryName` unconditionally (matched or not) and `categoryId` only when matched — the "needs creation" condition for a row is derived client-side as `suggestedText !== undefined && categoryId === undefined && ingredientId === null` (nothing committed yet, but an extraction suggestion exists). No shared-schema or server-side change is needed for the badge; this is the simpler of the two options CONTEXT.md left to discretion.

`AddEditIngredientView` is reused completely unmodified in its own form/validation/category-creation behavior — only a new optional `onSaved` callback is added, fired right before its existing `onBack()` call. `IngredientsTab.tsx`'s own usage (no `onSaved` passed) is unaffected.
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: "Not in inventory" badge for unresolved extraction-suggested rows</name>
  <files>apps/barback/src/components/IngredientListForm.tsx, apps/barback/src/components/IngredientListForm.test.tsx</files>
  <behavior>
    - A row whose `ingredientSuggestions[field.name].suggestedCategoryName` is present AND whose live `categoryId` is `undefined` AND `ingredientId` is `null` renders a `Tag` reading "Not in inventory" immediately above that row's `IngredientPicker`.
    - The badge disappears the instant the row's `categoryId`/`ingredientId` becomes set (the owner selects the suggested category, a different category, or a specific ingredient) — recomputed live from the same `shouldUpdate` render-prop the row already reads its picker value from.
    - A row with no `ingredientSuggestions` entry (a manually added row, or an index beyond the last extraction's ingredient count) never shows the badge, regardless of its committed state.
    - The badge and the existing amber low-confidence row tint are fully independent — a row can show both, either, or neither, since they answer different questions ("is this category still unresolved" vs "is Claude's confidence in this line low").
  </behavior>
  <action>
    In `apps/barback/src/components/IngredientListForm.tsx`, add `Tag` to the existing `antd` import. Inside the `Form.List` row map, within the existing `<Form.Item noStyle shouldUpdate key={`${field.key}-picker`}>` render-prop (the one already reading `categoryId`/`ingredientId`/`requiresSpecific` via `form.getFieldValue` and rendering `IngredientPicker`), add `const needsCreation = suggestedText !== undefined && categoryId === undefined && ingredientId === null` right after those three `form.getFieldValue` reads (`suggestedText` is already computed once per row, above `fields.map`, from `ingredientSuggestions?.[field.name]?.suggestedCategoryName`). Change the render-prop's returned JSX from a bare `<IngredientPicker .../>` to a fragment containing, first, a conditional `<Tag color="blue" style={{ marginBottom: 4 }}>Not in inventory</Tag>` gated on `needsCreation`, then the existing `<IngredientPicker .../>` unchanged. Do not touch the row's own `rowFlagged`/amber-`backgroundColor` logic — per CONTEXT.md's locked decision this badge must read as a distinct kind of signal from low confidence, so the two stay fully independent code paths.

    In `apps/barback/src/components/IngredientListForm.test.tsx`, extend the existing `describe('ingredientSuggestions / lowConfidenceFields ...)` block with four cases: (1) `renderInForm({ ingredientSuggestions: [{ suggestedCategoryName: 'Mezcal' }] })`, click "Add Ingredient", and assert `screen.getByText('Not in inventory')` is present once the row's combobox mounts; (2) the same setup but with the suggestion set to `fixtureCategory.name` (`'Rum'`, so an exact-match dropdown option exists), open the row's picker (`fireEvent.mouseDown` its combobox) and click the option titled `'Rum'`, then assert `screen.queryByText('Not in inventory')` is absent afterward; (3) amend the existing "renders exactly as today when neither prop is passed" test to additionally assert `screen.queryByText('Not in inventory')` is not in the document; (4) a case combining `ingredientSuggestions: [{ suggestedCategoryName: 'Mezcal' }]` with `lowConfidenceFields: ['ingredients.0']`, asserting BOTH the row's amber `backgroundColor` style AND the "Not in inventory" text are present simultaneously — proving the two signals coexist without either overriding the other.
  </action>
  <verify>
    <automated>cd /home/gjohnson/src/my-bar && pnpm --filter @my-bar/barback test -- IngredientListForm</automated>
  </verify>
  <done>All pre-existing IngredientListForm.test.tsx tests plus the 3 new + 1 amended case pass; the badge renders only for a row with an unresolved extraction suggestion, never for a manually-added or already-resolved row.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: IngredientPicker delegates ingredient creation to the caller</name>
  <files>apps/barback/src/components/pickers/IngredientPicker.tsx, apps/barback/src/components/pickers/IngredientPicker.test.tsx, apps/barback/src/components/IngredientListForm.tsx, apps/barback/src/components/IngredientListForm.test.tsx</files>
  <behavior>
    - Selecting "+ Add new ingredient" in `IngredientPicker` calls a new required prop `onRequestCreateIngredient(name: string)` with the trimmed typed text, and renders nothing else — no inline sub-form, no nested `CategoryPicker`, no in-stock `Switch`, no `Create`/`Cancel` buttons.
    - `IngredientPicker` never calls `useCreateIngredient`/`useToggleStock` itself anymore; ingredient creation is fully delegated to whatever the caller does with `onRequestCreateIngredient`.
    - The existing "+ Add new category" one-click flow (`CREATE_CATEGORY_VALUE`/`useCreateCategory`) is completely unchanged — category creation stays inline, per CONTEXT.md's locked decision.
    - `IngredientListForm` forwards each row's create request through a new optional `onRequestCreateIngredient?: (rowIndex: number, name: string, suggestedCategoryName: string | undefined) => void` prop, called with that row's `field.name` index, the typed name, and the row's own `suggestedText` (may be `undefined`).
  </behavior>
  <action>
    In `apps/barback/src/components/pickers/IngredientPicker.tsx`: remove the `Button` and `Switch` imports from `antd` (no longer used anywhere in this file) and remove the `CategoryPicker` import entirely (it was only used by the old inline sub-form). Trim the `useIngredients.js` import down to just `useIngredients` (drop `useCreateIngredient`/`useToggleStock`). Remove the `createIngredient`/`toggleStock` hook calls, the `creating`/`newIngredientCategoryId`/`newIngredientInStock` state, and the `handleCreateCancel`/`handleCreateConfirm` functions entirely. Add `onRequestCreateIngredient: (name: string) => void` to `IngredientPickerProps` as a required field (this component's sole consumer, `IngredientListForm`, always supplies one), with a doc comment noting it replaces the old inline `creating` sub-flow and hands off to a full-screen `AddEditIngredientView` elsewhere (quick 260826-ord). In `handleSelect`, replace the `CREATE_INGREDIENT_VALUE` branch's body (currently `setCreateError(null); setCreating({ name: trimmed })`) with a single `onRequestCreateIngredient(trimmed)` call. Delete the entire `{creating && (...)}` JSX block. Change the create-error render condition from `{!creating && createError && (...)}` to `{createError && (...)}` (the guard against the now-deleted sub-form's own error display is no longer needed).

    In `apps/barback/src/components/pickers/IngredientPicker.test.tsx`: add `onRequestCreateIngredient = vi.fn()` as a fourth parameter to the `renderPicker` helper, pass it through to `<IngredientPicker .../>`, and include it in the returned object alongside `onChange`. Add `onRequestCreateIngredient={vi.fn()}` to the one standalone `rerender(...)` call inside the "selecting an ingredient option..." test (it constructs `<IngredientPicker>` directly, not via `renderPicker`). Delete the entire `describe('inline ingredient creation (D-29)', ...)` block (the five tests exercising the removed sub-form) and the now-unused `clickFreshestTitle` helper plus its explanatory comment (it existed solely to disambiguate the old sub-form's nested `CategoryPicker` dropdown, which no longer exists — confirm it is not referenced by the still-present `describe('inline category creation', ...)` block before deleting). Replace the deleted block with `describe('ingredient creation delegates to the caller (quick 260826-ord)', ...)` containing two tests: (1) type a non-matching name, click `'+ Add new ingredient "..."'`, and assert `onRequestCreateIngredient` was called with exactly that typed name, and that no `'New ingredient:'` text or `'Create'` button ever appears; (2) repeat, using `stubFetch({ onCreateIngredient })`, and assert `onCreateIngredient` is never called and no `POST /api/ingredients` request is ever made. Leave `describe('inline category creation', ...)` untouched.

    In `apps/barback/src/components/IngredientListForm.tsx`: add `onRequestCreateIngredient?: (rowIndex: number, name: string, suggestedCategoryName: string | undefined) => void` to `IngredientListFormProps`, destructure it, and pass `onRequestCreateIngredient={(name) => onRequestCreateIngredient?.(field.name, name, suggestedText)}` to each row's `<IngredientPicker>` — this always supplies `IngredientPicker`'s now-required prop (the arrow function itself is unconditionally defined even when the outer optional prop is not supplied), matching this file's documented "optional, additive-only props" convention.

    In `apps/barback/src/components/IngredientListForm.test.tsx`: add `describe('onRequestCreateIngredient wiring (quick 260826-ord)', ...)` with two tests: (1) render with an `onRequestCreateIngredient` spy and no `ingredientSuggestions`, add a row, type a non-matching name into its picker, click `'+ Add new ingredient "..."'`, and assert the spy was called with `(0, '<typed name>', undefined)`; (2) render with `ingredientSuggestions: [{ suggestedCategoryName: 'Rum' }]` (reusing `fixtureCategory.name` so the seeded search text is deterministic) and the same spy, add a row (its combobox is pre-seeded `'Rum'` from `suggestedText`), open the dropdown and click `'+ Add new ingredient "Rum"'` directly with no typing needed, and assert the spy was called with `(0, 'Rum', 'Rum')`.
  </action>
  <verify>
    <automated>cd /home/gjohnson/src/my-bar && pnpm --filter @my-bar/barback test -- IngredientPicker IngredientListForm</automated>
  </verify>
  <done>IngredientPicker.tsx contains no inline creation sub-form and no ingredient-creation mutation calls; all IngredientPicker.test.tsx and IngredientListForm.test.tsx tests pass; the pre-existing inline category-creation tests are unchanged and still pass.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 3: Full-screen Add Ingredient flow with auto-fill-on-return in AddEditRecipeView</name>
  <files>apps/barback/src/components/views/AddEditIngredientView.tsx, apps/barback/src/components/views/AddEditIngredientView.test.tsx, apps/barback/src/components/views/AddEditRecipeView.tsx, apps/barback/src/components/views/AddEditRecipeView.test.tsx</files>
  <behavior>
    - `AddEditIngredientView` gains an optional `onSaved?: (ingredient: Ingredient) => void` prop, called with the newly created `Ingredient` immediately after a successful create-mode submit (never in edit mode), before `onBack()`.
    - In `AddEditRecipeView`, selecting "+ Add new ingredient" on any ingredient row swaps the entire view to a full-screen `AddEditIngredientView`; the recipe `Form` unmounts from the DOM but its `form` instance is untouched, since `AddEditRecipeView` itself never unmounts, only conditionally changes what it returns.
    - The full-screen form's Name field is prefilled with whatever text the owner had typed in that row's picker; if the row carried an extraction `suggestedCategoryName`, the full-screen form's Category field shows that as an uncommitted suggestion (the same mechanism `AddEditIngredientView` already uses for bottle-scan suggestions).
    - Tapping "Back" on the full-screen form (no save) returns to the exact same in-progress recipe with every previously-filled field intact and that row still unresolved.
    - Tapping "Save Changes" creates the ingredient, then returns to the recipe with that exact row's `categoryId`/`ingredientId` set to the new ingredient (and `requiresSpecific: true`) — the owner never re-opens the picker to select what they just created.
  </behavior>
  <action>
    In `apps/barback/src/components/views/AddEditIngredientView.tsx`: add `onSaved?: (ingredient: Ingredient) => void` to `AddEditIngredientViewProps`, with a doc comment noting it fires only on a successful create (never update), right before `onBack` — added for quick 260826-ord's full-screen recipe-ingredient-creation flow. In `handleSubmit`'s create-path `else` branch, capture the mutation's result (`const created = await createIngredient.mutateAsync(values)`) and call `onSaved?.(created)` immediately after, before the shared `form.resetFields(); onBack()` lines that already run for both branches.

    In `apps/barback/src/components/views/AddEditIngredientView.test.tsx`: add `onSaved?: (ingredient: Ingredient) => void` to `renderView`'s inline props type. Add two tests: (1) mirror the existing "submitting a valid new ingredient..." test's exact steps with an `onSaved` spy passed in, asserting the spy is called with `FIXTURE_INGREDIENT_RESPONSE` and `onBack` still fires; (2) submit an edit to `FIXTURE_INGREDIENT_WITH_PHOTO` with an `onSaved` spy passed in, asserting the spy is never called even though `onBack` still fires.

    In `apps/barback/src/components/views/AddEditRecipeView.tsx`: add `Ingredient` to the existing `import type { Recipe, RecipeExtractionResponse, RecipeInput } from '@my-bar/shared'` line. Add `import { useQueryClient } from '@tanstack/react-query'` and `import { AddEditIngredientView } from './AddEditIngredientView.js'`. Call `const queryClient = useQueryClient()` and add `const [creatingIngredientFor, setCreatingIngredientFor] = useState<{ rowIndex: number; name: string; suggestedCategoryName: string | undefined } | undefined>()` alongside the component's other `useState` declarations. Add `function handleRequestCreateIngredient(rowIndex: number, name: string, suggestedCategoryName: string | undefined) { setCreatingIngredientFor({ rowIndex, name, suggestedCategoryName }) }` and pass `onRequestCreateIngredient={handleRequestCreateIngredient}` to the existing `<IngredientListForm>` element. Immediately before the component's final `return (<div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>...)` statement, add an early return: `if (creatingIngredientFor) { return <AddEditIngredientView onBack={() => setCreatingIngredientFor(undefined)} prefilled={{ name: creatingIngredientFor.name }} suggestedCategoryName={creatingIngredientFor.suggestedCategoryName} onSaved={(created) => { form.setFieldValue(['ingredients', creatingIngredientFor.rowIndex, 'categoryId'], created.categoryId); form.setFieldValue(['ingredients', creatingIngredientFor.rowIndex, 'ingredientId'], created.id); form.setFieldValue(['ingredients', creatingIngredientFor.rowIndex, 'requiresSpecific'], true); queryClient.setQueryData<Ingredient[]>(['ingredients'], (old) => old ? [...old, created] : [created]) }} /> }`. Precede this with a comment explaining that `form` (from `Form.useForm()`, called once per `AddEditRecipeView` mount) is untouched by this early return since `AddEditRecipeView` itself never unmounts — only its returned JSX temporarily swaps to the full-screen ingredient form and back — and that the `queryClient.setQueryData` call is a local, optimistic cache append so the row's `IngredientPicker` shows the new ingredient's name immediately on remount, ahead of `useCreateIngredient`'s own `onSettled` invalidation reconciling it to server truth moments later.

    In `apps/barback/src/components/views/AddEditRecipeView.test.tsx`: add `import userEvent from '@testing-library/user-event'`. Add a `POST /api/ingredients` branch to the shared `stubFetch` function, echoing back the request body's `name`/`categoryId` with a fixed new id and `fixtureCategory.name` as `categoryName` (mirrors `IngredientPicker.test.tsx`'s own create-ingredient stub shape). Add `describe('full-screen ingredient creation from a recipe row (quick 260826-ord)', ...)` with three tests: (1) after `fillBaseRecipe`, click "Add Ingredient" to create a second row, type a non-matching name into that row's picker (recompute `screen.getAllByRole('combobox')` after adding the row — per this file's documented combobox-order convention the new row's picker is the third combobox), click its `'+ Add new ingredient "..."'` option, assert the view swapped to a `heading` named `'Add Ingredient'` with the `'Name'` field showing the typed text and `'Recipe Name'` no longer present, then click `'Back'` and assert the recipe's own name (`'Test Cocktail'`) and row 0's committed category are still shown, and the new row's combobox is still empty; (2) repeat the same setup but, instead of clicking Back, select an existing category in the full-screen form's `CategoryPicker` and click `'Save Changes'`, then assert the view returns to the recipe with the new row's combobox showing the created ingredient's name and its `'Must be this specific ingredient'` checkbox checked, while row 0 and the recipe name are unchanged; (3) build a second `RecipeExtractionResponse` fixture whose single ingredient has no `categoryId` (only `suggestedCategoryName: 'Mezcal'`), pass it via `stubFetch`'s existing `urlExtractionResponse` override, run the "From URL" flow, wait for the ingredient row to mount (`waitForIngredientPickerDataLoaded`), assert the row shows the `'Not in inventory'` badge and its combobox reads `'Mezcal'`, then open `'+ Add new ingredient "Mezcal"'` and assert the full-screen form's `'Name'` field AND its `CategoryPicker` combobox both read `'Mezcal'`.
  </action>
  <verify>
    <automated>cd /home/gjohnson/src/my-bar && pnpm --filter @my-bar/barback test -- AddEditIngredientView AddEditRecipeView</automated>
  </verify>
  <done>All three new AddEditRecipeView.test.tsx tests and both new AddEditIngredientView.test.tsx tests pass; the full pre-existing suite in both files still passes; `pnpm --filter @my-bar/barback build` is clean.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| N/A | Pure client-side UX refactor. No new server routes, no new network endpoint, no change to any request/response schema. Both endpoints this flow drives (`POST /api/ingredients`, `POST /api/categories`) already existed and were already reachable — with identical validation — from the old inline mini-form. |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-quick-260826-ord-01 | Tampering | `queryClient.setQueryData(['ingredients'], ...)` optimistic cache append in `AddEditRecipeView.tsx` | low | accept | Purely a local read-cache convenience so the auto-filled row shows the new ingredient's name without a flicker; `useCreateIngredient`'s own `onSettled` invalidation still refetches and reconciles to server truth moments later. Never treated as the source of truth for makeable/inventory calculations (those remain computed server-side, per this project's core value), and never persisted beyond the in-memory query cache. |

No new threats beyond Phase 7's/`IngredientsTab`'s existing threat models — this plan adds no new server-reachable surface, it only reorganizes which client component drives two already-existing, already-validated endpoints.
</threat_model>

<verification>
1. Automated: `pnpm --filter @my-bar/barback test` (full suite) — all pre-existing tests plus every new/amended test from Tasks 1-3 pass, no regressions.
2. Automated: `pnpm --filter @my-bar/barback build` — clean `tsc --noEmit` + `vite build`.
3. Manual (deferred to next live-usage check, not blocking): on an iPad, extracting a recipe whose ingredient category doesn't match anything in inventory shows the "Not in inventory" badge on that row; tapping "+ Add new ingredient" anywhere opens a full-screen form (never the old cramped inline one); saving it returns to the recipe with that row already resolved to the new ingredient.
</verification>

<success_criteria>
- Ingredient rows with an unresolved AI-extraction category suggestion show a distinct "Not in inventory" badge, never conflated with the amber low-confidence tint.
- `IngredientPicker`'s inline mini-form for creating an ingredient is gone; "+ Add new ingredient" always opens the full-screen `AddEditIngredientView`.
- Category creation (the one-click inline "+ Add new category" flow) is completely unchanged.
- Navigating to the full-screen Add Ingredient view and back (via Back or Save) never loses any already-entered recipe field.
- Saving the full-screen form auto-selects the newly created ingredient on the exact row that requested it, with no further owner action.
</success_criteria>

<output>
Create `.planning/quick/260826-ord-recipe-ingredient-creation-ux-flag-extra/260826-ord-SUMMARY.md` when done
</output>
