---
phase: quick
plan: 260828-mem
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/barback/src/components/views/AddEditRecipeView.tsx
  - apps/barback/src/components/views/AddEditRecipeView.test.tsx
  - apps/barback/src/components/views/AddEditIngredientView.tsx
  - apps/barback/src/components/views/AddEditIngredientView.test.tsx
autonomous: true
requirements: []

estimate:
  tokens: 45000
  raw_tokens: 45000
  tasks: 2
  confidence: low

must_haves:
  truths:
    - "Typing a recipe name in AddEditRecipeView that matches (trimmed, case-insensitive) an existing recipe's name shows an inline warning below the Name field, live as the owner types — Save remains enabled and works normally."
    - "Typing an ingredient name in AddEditIngredientView that matches (trimmed, case-insensitive) an existing ingredient's name shows an inline warning below the Name field, live as the owner types — Save remains enabled and works normally."
    - "In edit mode, editing a recipe/ingredient without changing its name never warns against itself (the current record's own id is excluded from the match)."
    - "The warning is a plain conditional render below the Form.Item, not a Form.Item `rules` validator — it never sets validateStatus and never blocks onFinish/submit."
  artifacts:
    - apps/barback/src/components/views/AddEditRecipeView.tsx (useRecipes() call, Form.useWatch('name', form), duplicate-name derivation excluding recipe?.id, inline warning render below the name Form.Item)
    - apps/barback/src/components/views/AddEditIngredientView.tsx (useIngredients() call, Form.useWatch('name', form), duplicate-name derivation excluding ingredient?.id, inline warning render below the name Form.Item)
    - apps/barback/src/components/views/AddEditRecipeView.test.tsx (GET /api/recipes stub added; tests for warning-appears, self-exclusion, case-insensitive/trimmed matching)
    - apps/barback/src/components/views/AddEditIngredientView.test.tsx (GET /api/ingredients stub added; tests for warning-appears, self-exclusion, case-insensitive/trimmed matching)
  key_links:
    - "Form.useWatch('name', form) -> re-renders on every keystroke -> trim().toLowerCase() compared against useRecipes()/useIngredients() data (excluding the current record's own id in edit mode) -> conditional Typography.Text below the Name Form.Item, entirely outside the `rules` array so Save/onFinish validation is untouched"
---

<objective>
Add a non-blocking, live inline warning below the Name field in both `AddEditRecipeView.tsx` (recipe name) and `AddEditIngredientView.tsx` (ingredient name) when the typed name matches an existing recipe/ingredient's name. Today there is no duplicate-name detection anywhere in the app — a second row with the same name is silently created.

Purpose: give the owner a heads-up before they accidentally create a near-duplicate recipe or ingredient, without ever blocking the save (per locked decision: this is informational, not validation).

Output: both views call their entity's list-fetch hook (`useRecipes()`/`useIngredients()`), watch the live `name` field value via `Form.useWatch`, and render a small warning line under the Name `Form.Item` when a trimmed/case-insensitive match exists against any OTHER record (excluding the current record's own id in edit mode).
</objective>

<execution_context>
@$HOME/.claude/gsd-core/workflows/execute-plan.md
@$HOME/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@apps/barback/src/components/views/AddEditRecipeView.tsx
@apps/barback/src/components/views/AddEditRecipeView.test.tsx
@apps/barback/src/components/views/AddEditIngredientView.tsx
@apps/barback/src/components/views/AddEditIngredientView.test.tsx
@apps/barback/src/api/useRecipes.ts
@apps/barback/src/api/useIngredients.ts

Locked decisions (260828-mem-CONTEXT.md, no numbered D-IDs in this quick task's context — cited by name below):
- "Warning presentation": inline text directly under the Name field, updating live as the owner types — NOT a top-of-form Alert banner (that pattern is reserved for AI-extraction confidence warnings — `confidenceWarning` Alert in AddEditIngredientView.tsx, `extractionError`/lowConfidenceFields Alert/border treatment in AddEditRecipeView.tsx — and must not be reused/conflated here).
- "Non-blocking": Save must work normally even while the warning shows. This is NOT an antd Form.Item `rules` validator and NOT a `validateStatus` pattern (no precedent for that in this codebase) — a plain conditionally-rendered element below the Form.Item, entirely outside Form validation.
- "Name comparison": case-insensitive, trimmed exact match, mirroring `findCategoryMatch`/`findIngredientMatch` in `apps/server/src/routes/bottles.ts` (`.trim().toLowerCase()` both sides). No fuzzy/substring matching.
- "Edit-mode exclusion": when editing without changing the name, must not warn against itself — exclude the current record's own id (`recipe?.id` / `ingredient?.id`) from the comparison list.
- "Data source": neither view currently calls `useRecipes()`/`useIngredients()` — add the call in each view (both are TanStack Query hooks keyed `['recipes']`/`['ingredients']`, deduping against other mounted consumers rather than firing a new round-trip in most flows).
- Client-side only — no server-side check, no DB unique constraint, no schema change.
- Claude's discretion (exercised in this plan): exact wording is `A recipe named "{name}" already exists` / `An ingredient named "{name}" already exists`; visual treatment is `Typography.Text type="warning"` (lightweight, matches this app's existing antd usage; AddEditIngredientView.tsx already imports `Typography` for its "Your own notes" secondary-text line — reuse that import there, and add `Typography` to AddEditRecipeView.tsx's antd import, which does not import it yet).

`apps/server/src/routes/bottles.ts` findCategoryMatch/findIngredientMatch (~line 106-127): the `.trim().toLowerCase()` convention this plan mirrors client-side — do not import server code into the client, just replicate the same two-line comparison inline in each view.

Neither test file currently stubs a GET for the entity the new hook call will fetch: `AddEditRecipeView.test.tsx`'s `stubFetch` has no `'/api/recipes' && method === 'GET'` branch, and `AddEditIngredientView.test.tsx`'s `stubFetch` has no `'/api/ingredients' && method === 'GET'` branch at all (only `POST`/`PATCH`/`DELETE` for ingredients). Both must be added or the new `useRecipes()`/`useIngredients()` call's initial fetch rejects with "Unhandled fetch in test" and breaks every existing test in each file, not just new ones.
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: Live duplicate-name warning in AddEditRecipeView</name>
  <files>apps/barback/src/components/views/AddEditRecipeView.tsx, apps/barback/src/components/views/AddEditRecipeView.test.tsx</files>
  <behavior>
    - Test: in add mode (no `recipe` prop), with `useRecipes()` returning a list that includes a recipe named "Old Fashioned", typing "Old Fashioned" into the Name field shows warning text containing both "Old Fashioned" and "already exists" below the Name field.
    - Test: in edit mode (`recipe` prop = a fixture whose own name is already in the `useRecipes()`-returned list, e.g. because the fixture itself is one of the list entries), loading the form with that recipe's own name pre-filled and unchanged shows NO warning text (self-exclusion via the recipe's own id).
    - Test: in add mode, typing a name that differs only by case and surrounding whitespace from an existing recipe's name (e.g. "  OLD FASHIONED  " against an existing "Old Fashioned") still shows the warning (case-insensitive, trimmed match).
    - Test: in add mode, typing a name that matches no existing recipe shows no warning.
  </behavior>
  <action>
    In `apps/barback/src/components/views/AddEditRecipeView.tsx`: add `Typography` to the existing antd import line (`import { Alert, Button, Form, Input, Popover, Spin, Typography } from 'antd'`). Import `useRecipes` from `'../../api/useRecipes.js'` alongside the existing `useCreateRecipe, useUpdateRecipe` import. Call `const { data: existingRecipes } = useRecipes()` near the other hook calls at the top of the component. Add `const watchedName = Form.useWatch('name', form)` (the `form` instance already exists via `Form.useForm<RecipeInput>()` above). Derive a duplicate match: trim `watchedName`, and if non-empty, find the first entry in `existingRecipes` (default to `[]` when undefined) whose `id !== recipe?.id` and whose own `name.trim().toLowerCase()` equals the watched name's trimmed-lowercased value; store as `duplicateRecipeName` (the matched entry's `name`, or `undefined`). Immediately after the closing `</Form.Item>` of the `name` Form.Item (the one with `rules={nameRules}` around line 514-521) and before the `ingredients` Form.Item, add: `{duplicateRecipeName && (<Typography.Text type="warning" style={{ display: 'block', marginTop: -12, marginBottom: 16 }}>A recipe named "{duplicateRecipeName}" already exists</Typography.Text>)}`. Do not add this element into the `name` Form.Item's `rules` array, and do not set the Form.Item's `validateStatus`/`help` props — it is a fully separate sibling render, matching the locked "not a Form validateStatus pattern" decision. Do not touch `nameRules`, `handleSubmit`, or any other validation/submit logic.

    In `apps/barback/src/components/views/AddEditRecipeView.test.tsx`: add a `'/api/recipes' && method === 'GET'` branch to `stubFetch`'s `fetchMock` (place it near the existing `/api/categories`/`/api/ingredients` GET branches) returning a small fixture array — add a new `const fixtureOtherRecipe: Recipe = { ...fixtureRecipeResponse, id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', name: 'Old Fashioned' }` near the existing recipe fixtures, and have the new GET branch return `[fixtureRecipeResponse, fixtureOtherRecipe]` by default (accept an optional parameter on `stubFetch` only if genuinely needed — a fixed two-item list is sufficient for all four new tests below since `fixtureRecipeResponse` itself, name "Test Cocktail", already exists as this file's edit-mode fixture and doubles as the self-exclusion test's own record). Add the four behavior-described tests in a new `describe('duplicate name warning (quick 260828-mem)', ...)` block: (1) add mode, type "Old Fashioned" via `fireEvent.change(screen.getByLabelText('Recipe Name'), { target: { value: 'Old Fashioned' } })`, then `await screen.findByText(/Old Fashioned.*already exists/)`; (2) edit mode with `recipe: fixtureRecipeResponse` (name "Test Cocktail", already present unchanged in the list — no typing needed since the form pre-fills it via the existing mount effect), assert `await waitFor(() => expect(screen.queryByText(/already exists/)).not.toBeInTheDocument())`; (3) add mode, type `'  OLD FASHIONED  '`, assert the warning still appears; (4) add mode, type "Brand New Drink", assert `screen.queryByText(/already exists/)` stays absent. Do not modify any existing test's assertions or the existing `fetchMock`'s other branches.

    Critical follow-on fix (checker-flagged blocker): this file does NOT only use the shared `stubFetch` helper — it also has 10 separate inline local `const fetchMock = vi.fn((url: string, init?: RequestInit) => { ... })` closures defined directly inside individual `it(...)` blocks, each built by hand (not delegating to `stubFetch`) so it can control one specific in-flight/failure scenario. Confirm the exact count/locations first: `grep -n "vi.fn((url: string, init?: RequestInit)" apps/barback/src/components/views/AddEditRecipeView.test.tsx` must return exactly 11 matches — 1 inside the `stubFetch` function definition (already covered above) and 10 standalone ones inside individual tests (as of this plan's authoring, at line numbers ~447, 675, 722, 773, 893, 939, 984, 1032, 1116, 1157 — treat these as a starting index, not ground truth; always re-grep before editing since line numbers shift). Once `AddEditRecipeView.tsx` calls `useRecipes()` unconditionally on mount (this task's own change), every one of these 10 local mocks must also handle `GET /api/recipes` or its test will fail with "Unhandled fetch in test: GET /api/recipes" the instant the component mounts — this applies even to tests that have nothing to do with duplicate-name detection. Fix: in each of the 10 local `fetchMock` closures, insert a new branch `if (url === '/api/recipes' && method === 'GET') { return Promise.resolve({ ok: true, status: 200, json: async () => [] } as Response) }` — an empty array is sufficient since none of these 10 pre-existing tests exercise duplicate-name matching. Every one of the 10 closures already contains an `if (url === '/api/tags' && method === 'GET') { ... }` branch immediately followed by either another `if (...)` branch or the closure's final `return Promise.reject(new Error(\`Unhandled fetch in test: ${method} ${url}\`))` line — insert the new `/api/recipes` GET branch right after that `/api/tags` GET branch's closing `}` in all 10 places. Do not alter any of these 10 closures' existing branches, return shapes, or the tests' existing assertions — this is purely an additive branch so the new unconditional `useRecipes()` mount call resolves instead of rejecting. Re-run the full file's test suite (not just the 4 new tests) to confirm all 10 previously-passing tests using these local mocks still pass after this addition.
  </action>
  <verify>
    <automated>cd /home/gjohnson/src/my-bar && pnpm --filter @my-bar/barback test -- AddEditRecipeView</automated>
  </verify>
  <done>All 4 new duplicate-warning tests pass; every pre-existing AddEditRecipeView.test.tsx test still passes, including all 10 tests whose local inline `fetchMock` closures needed a new `/api/recipes` GET branch added (the new unconditional `useRecipes()` call in AddEditRecipeView.tsx does not break any existing flow, shared-helper-based or inline-mock-based); `pnpm --filter @my-bar/barback build` is clean.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Live duplicate-name warning in AddEditIngredientView</name>
  <files>apps/barback/src/components/views/AddEditIngredientView.tsx, apps/barback/src/components/views/AddEditIngredientView.test.tsx</files>
  <behavior>
    - Test: in add mode (no `ingredient` prop), with `useIngredients()` returning a list that includes an ingredient named "Bacardi Superior", typing "Bacardi Superior" into the Name field shows warning text containing both "Bacardi Superior" and "already exists" below the Name field.
    - Test: in edit mode (`ingredient` prop = a fixture whose own name is already in the `useIngredients()`-returned list), loading the form with that ingredient's own name pre-filled and unchanged shows NO warning text (self-exclusion via the ingredient's own id).
    - Test: in add mode, typing a name that differs only by case and surrounding whitespace from an existing ingredient's name still shows the warning (case-insensitive, trimmed match).
    - Test: in add mode, typing a name that matches no existing ingredient shows no warning.
  </behavior>
  <action>
    In `apps/barback/src/components/views/AddEditIngredientView.tsx`: `Typography` is already imported from antd (line 2) — no import change needed there. Import `useIngredients` from `'../../api/useIngredients.js'` alongside the existing `useCreateIngredient, useDeleteIngredient, useUpdateIngredient` import. Call `const { data: existingIngredients } = useIngredients()` near the other hook calls at the top of the component. Add `const watchedName = Form.useWatch('name', form)`. Derive a duplicate match exactly mirroring Task 1's logic: trim `watchedName`, and if non-empty, find the first entry in `existingIngredients` (default `[]`) whose `id !== ingredient?.id` and whose own `name.trim().toLowerCase()` equals the watched name's trimmed-lowercased value; store as `duplicateIngredientName`. Immediately after the closing `</Form.Item>` of the `name` Form.Item (around line 271-273, the one with `rules={nameRules}`) and before the `categoryId` Form.Item, add: `{duplicateIngredientName && (<Typography.Text type="warning" style={{ display: 'block', marginTop: -12, marginBottom: 16 }}>An ingredient named "{duplicateIngredientName}" already exists</Typography.Text>)}`. Do not add this into `rules`/`validateStatus`/`help` — a fully separate sibling render, same as Task 1. Do not touch `nameRules`, `handleSubmit`, or the existing `confidenceWarning` Alert (a different, unrelated warning surface per the locked decision — do not merge them).

    In `apps/barback/src/components/views/AddEditIngredientView.test.tsx`: add a `'/api/ingredients' && method === 'GET'` branch to `stubFetch`'s `fetchMock` (this GET branch does not currently exist at all in this file — only `POST`/`PATCH`/`DELETE` do) returning `[FIXTURE_INGREDIENT_RESPONSE, FIXTURE_INGREDIENT_WITH_PHOTO]` (both fixtures already defined in this file, names "Bacardi Superior" and "Averna"). Add the four behavior-described tests in a new `describe('duplicate name warning (quick 260828-mem)', ...)` block: (1) add mode, `fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Bacardi Superior' } })`, then `await screen.findByText(/Bacardi Superior.*already exists/)`; (2) edit mode with `ingredient: FIXTURE_INGREDIENT_WITH_PHOTO` (name "Averna", already present unchanged in the list — pre-filled via the existing mount effect, no typing needed), assert `await waitFor(() => expect(screen.queryByText(/already exists/)).not.toBeInTheDocument())`; (3) add mode, type `'  bacardi superior  '`, assert the warning still appears; (4) add mode, type "Totally New Ingredient", assert `screen.queryByText(/already exists/)` stays absent. Do not modify any existing test's assertions or the existing `fetchMock`'s other branches.
  </action>
  <verify>
    <automated>cd /home/gjohnson/src/my-bar && pnpm --filter @my-bar/barback test -- AddEditIngredientView</automated>
  </verify>
  <done>All 4 new duplicate-warning tests pass; every pre-existing AddEditIngredientView.test.tsx test still passes (the new GET /api/ingredients stub does not break any existing flow); `pnpm --filter @my-bar/barback build` is clean.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| N/A | Purely client-side UX addition. No new network endpoint, no new server-side code, no schema change. Both views already have access to the recipe/ingredient lists via other already-mounted consumers (`RecipeList.tsx`/`IngredientList.tsx`) sharing the same TanStack Query cache keys — this plan does not introduce a new trust boundary or a new class of data reaching the client. |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-quick-260828-mem-01 | Information Disclosure | Inline duplicate-name warning text | low | accept | The warning text echoes back an existing recipe/ingredient's own name — data already visible on the Barback list screens the owner is already looking at (no auth boundary on this LAN-only, no-login app per CLAUDE.md's Access model). No new information is exposed beyond what `RecipeList.tsx`/`IngredientList.tsx` already render. |

No new threats beyond the existing Barback CRUD surface — this plan adds no server-reachable code path at all.
</threat_model>

<verification>
1. Automated: `pnpm --filter @my-bar/barback test -- AddEditRecipeView` — all tests pass (pre-existing + 4 new).
2. Automated: `pnpm --filter @my-bar/barback test -- AddEditIngredientView` — all tests pass (pre-existing + 4 new).
3. Automated: `pnpm --filter @my-bar/barback test` (full suite) — no regression elsewhere.
4. Automated: `pnpm --filter @my-bar/barback build` — clean `tsc --noEmit` + `vite build`.
</verification>

<success_criteria>
- Typing a recipe/ingredient name that matches an existing one (trimmed, case-insensitive) shows a live inline warning below the Name field in both views.
- The warning never appears for a record's own unchanged name in edit mode.
- Save/submit is never blocked by the warning — no `rules`/`validateStatus` involvement.
- No regression to any existing AddEditRecipeView/AddEditIngredientView behavior (extraction flows, prefill, delete, reconciliation fields, etc.).
</success_criteria>

<output>
Create `.planning/quick/260828-mem-warn-non-blocking-when-a-recipe-or-ingre/260828-mem-SUMMARY.md` when done
</output>
