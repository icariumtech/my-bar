---
phase: quick
plan: 260826-oqx
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/patron/src/components/RecipeDetail.tsx
  - apps/patron/src/components/RecipeDetail.test.tsx
  - apps/patron/src/components/RecipeCard.tsx
  - apps/patron/src/components/RecipeCard.test.tsx
  - apps/barback/src/components/views/RecipeDetailView.tsx
  - apps/barback/src/components/views/RecipeDetailView.test.tsx
autonomous: true
requirements: [MATCH-05, PATR-02, BARBACK-02]

must_haves:
  truths:
    - "On the Patron recipe detail screen, a locked ingredient line (requiresSpecific=true, ingredientName non-null) shows the specific ingredient's name, not its category name"
    - "On the Patron recipe browse card's comma-joined ingredient summary, the same locked-vs-category rule applies per line"
    - "On the Barback recipe detail screen, each ingredient line's quantity/unit-prefixed name applies the same locked-vs-category rule"
    - "A line with requiresSpecific=false, or with a null ingredientName (e.g. the specific ingredient was later deleted/unset), always falls back to the category name — never 'undefined', never blank"
    - "No backend/schema changes are made — loadRecipe already returns both categoryName and ingredientName per line; only frontend consumption of those existing fields changes"
  artifacts:
    - apps/patron/src/components/RecipeDetail.tsx (ingredient <li> renders ingredientName when locked, categoryName otherwise)
    - apps/patron/src/components/RecipeCard.tsx (comma-joined ingredient summary applies the same rule)
    - apps/barback/src/components/views/RecipeDetailView.tsx (per-line `${quantity} ${unit} ${name}` string applies the same rule)
    - apps/patron/src/components/RecipeDetail.test.tsx, apps/patron/src/components/RecipeCard.test.tsx, apps/barback/src/components/views/RecipeDetailView.test.tsx (each covers locked-name-shown, unlocked-falls-back, and null-name-falls-back cases)
  key_links:
    - "RecipeIngredient.requiresSpecific && RecipeIngredient.ingredientName (both already returned by GET /api/recipes/:id via loadRecipe) -> ingredient-line display substitution in RecipeDetail.tsx/RecipeCard.tsx/RecipeDetailView.tsx -> apps/bartender's RecipesTab/OrdersTab/RecipeOrOrderDetail already apply an equivalent `ingredientName ?? categoryName` substitution and need no change"
---

<objective>
Fix a display bug in both apps/patron and apps/barback: recipe ingredient lines always render the ingredient's `categoryName`, never the specific `ingredientName`, even when a line's `requiresSpecific` flag is true and a specific ingredient is set. The API (`loadRecipe` in `apps/server/src/routes/recipes.ts`) already returns both fields per line — this is a pure frontend fix, no backend/schema change.

Purpose: make the recipe detail (and Patron's list-card summary) actually show which specific bottle a locked ingredient line requires, instead of always collapsing it to the broader category — the information is already computed and returned, it just isn't being read.

Output: `apps/patron/src/components/RecipeDetail.tsx`, `apps/patron/src/components/RecipeCard.tsx`, and `apps/barback/src/components/views/RecipeDetailView.tsx` each substitute `ingredientName` for `categoryName` when a line is locked (`requiresSpecific === true && ingredientName != null`), falling back to `categoryName` in every other case (requiresSpecific false, or ingredientName null). Test coverage added/updated for both branches in each affected component.

Scope note: `apps/bartender`'s three ingredient-line render sites (`RecipesTab.tsx`, `OrdersTab.tsx`, `RecipeOrOrderDetail.tsx`) already read `ing.ingredientName ?? ing.categoryName` — they do not exhibit this bug (they already prefer the specific name over the category name whenever one exists) and are intentionally left unchanged. `apps/barback/src/components/views/RecipeDetailView.tsx` line ~59's yellow-substitution caption already correctly reads `ing.ingredientName` too — only its Ingredients-list `<List.Item>` render (line ~84) has the bug.
</objective>

<execution_context>
@$HOME/.claude/gsd-core/workflows/execute-plan.md
@$HOME/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@apps/patron/src/components/RecipeDetail.tsx
@apps/patron/src/components/RecipeDetail.test.tsx
@apps/patron/src/components/RecipeCard.tsx
@apps/barback/src/components/views/RecipeDetailView.tsx
@apps/barback/src/components/views/RecipeDetailView.test.tsx
@packages/shared/src/recipe.ts

`RecipeIngredient` (packages/shared/src/recipe.ts) already carries everything needed for the fix: `requiresSpecific: boolean`, `ingredientId: string | null` (unused by the display fix — display keys off `requiresSpecific`/`ingredientName` only), `categoryName: string`, `ingredientName: string | null`. Per the D-30 comment on that file: `requiresSpecific` defaults to true; a line with no `ingredientId` behaves as a plain category match regardless of the flag's value, and in every real case where `ingredientId` is null, `ingredientName` is also null. The exact display rule (already correct in `apps/bartender`'s three render sites and in the yellow-caption text at `apps/barback/.../RecipeDetailView.tsx:59`) is: show `ingredientName` only when `requiresSpecific === true && ingredientName` is truthy; otherwise show `categoryName`.

`apps/patron/src/components/RecipeCard.tsx:48` (`recipe.ingredients.map((i) => i.categoryName).join(', ')`) is a second, previously-undetected occurrence of the identical categoryName-only bug in Patron's recipe browse list — its own inline comment ("D-38: ingredient names without amounts") already documents the *intended* behavior (specific names), so only the implementation is wrong, not the comment. No other render site in `apps/patron` or `apps/barback` touches `categoryName`/`ingredientName` for a recipe-ingredient display line (`apps/barback/src/components/RecipeRow.tsx` and `RecipesTab.tsx` only render the recipe name + status badge, not ingredient lines; `IngredientPicker.tsx`/`IngredientListForm.tsx` are edit-form pickers, not read-only recipe display, and are out of scope).
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: Fix Patron ingredient-name display (RecipeDetail + RecipeCard)</name>
  <files>apps/patron/src/components/RecipeDetail.tsx, apps/patron/src/components/RecipeDetail.test.tsx, apps/patron/src/components/RecipeCard.tsx, apps/patron/src/components/RecipeCard.test.tsx</files>
  <behavior>
    - RecipeDetail's Ingredients list: a line with `requiresSpecific: true` and a non-null `ingredientName` renders that ingredient name (not the category name).
    - RecipeDetail's Ingredients list: a line with `requiresSpecific: false` renders the category name, even when `ingredientName` is non-null.
    - RecipeDetail's Ingredients list: a line with `requiresSpecific: true` and a null `ingredientName` renders the category name (never "undefined", never blank).
    - RecipeCard's comma-joined ingredient summary applies the identical per-line rule, so a card with one locked line and one plain-category line shows a mix of the specific name and the category name in the same joined string.
  </behavior>
  <action>
    In `apps/patron/src/components/RecipeDetail.tsx`, inside the `<ul>` mapping over `recipe.ingredients` (the `<li key={i.id}>{i.categoryName}</li>` block, currently around line 149-153), change the rendered expression to a ternary: show `i.ingredientName` when `i.requiresSpecific` is true and `i.ingredientName` is non-null, otherwise show `i.categoryName`. Update the comment immediately above the list (currently "Only the category name is ever shown") to describe the new locked-vs-category rule instead, and update the top-of-file D-39 comment block's claim that "ingredient lines show category names only, same as the card" to reflect that both now show the specific name when a line is locked (per quick task 260826-oqx) — keep the rest of that comment's content (full tag list, missing-ingredient detail only on this screen) unchanged.

    In `apps/patron/src/components/RecipeCard.tsx`, change the `recipe.ingredients.map((i) => i.categoryName).join(', ')` expression (currently line 48) to apply the same ternary per ingredient before joining. The existing "D-38: ingredient names without amounts" comment already describes the intended behavior — leave it, optionally appending a short note that this now actually substitutes the specific name for a locked line (quick task 260826-oqx).

    In `apps/patron/src/components/RecipeDetail.test.tsx`, keep the existing "renders each ingredient line's categoryName and never renders quantity or unit" test unchanged (its fixture already has `requiresSpecific: false`/`ingredientName: null`, exercising the fallback path). Add three new tests using the same `stub()` helper and `BASE_RECIPE` spread pattern already in the file: (1) a line with `requiresSpecific: true` and `ingredientName: 'Buffalo Trace Bourbon'` (categoryName `'Whiskey'`) renders `'Buffalo Trace Bourbon'` and does not render `'Whiskey'`; (2) a line with `requiresSpecific: false`, `ingredientId` set, and `ingredientName: 'Buffalo Trace Bourbon'` (categoryName `'Whiskey'`) renders `'Whiskey'` and does not render `'Buffalo Trace Bourbon'`; (3) a line with `requiresSpecific: true` and `ingredientName: null` (categoryName `'Whiskey'`) renders `'Whiskey'` and not the literal string `'undefined'`.

    Create `apps/patron/src/components/RecipeCard.test.tsx` (new file — none currently exists), following this codebase's existing test conventions (vitest + `@testing-library/react`, a typed `Recipe` fixture matching `RecipeDetail.test.tsx`'s `BASE_RECIPE` shape, `render`/`screen` from `@testing-library/react`). Add two tests: (1) a recipe with two plain-category ingredient lines (`requiresSpecific: false`, `ingredientName: null`) renders their `categoryName`s comma-joined (e.g. `'Rum, Simple Syrup'`); (2) a recipe with one locked line (`requiresSpecific: true`, `ingredientName: 'Lime Juice'`, `categoryName: 'Juice'`) and one plain-category line (`requiresSpecific: false`, `ingredientName: null`, `categoryName: 'Rum'`) renders the mixed joined string (e.g. `'Rum, Lime Juice'`), i.e. the specific name for the locked line and the category name for the other.
  </action>
  <verify>
    <automated>cd /home/gjohnson/src/my-bar && pnpm --filter @my-bar/patron test -- RecipeDetail RecipeCard</automated>
  </verify>
  <done>All pre-existing RecipeDetail.test.tsx tests still pass; 3 new RecipeDetail.test.tsx tests pass; new RecipeCard.test.tsx (2 tests) passes; `pnpm --filter @my-bar/patron build` (tsc --noEmit + vite build) is clean.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Fix Barback RecipeDetailView ingredient-name display</name>
  <files>apps/barback/src/components/views/RecipeDetailView.tsx, apps/barback/src/components/views/RecipeDetailView.test.tsx</files>
  <behavior>
    - The Ingredients `<List>`'s per-line text (`${quantity} ${unit} ${name}`) shows the specific ingredient name for a line with `requiresSpecific: true` and non-null `ingredientName`.
    - The same per-line text shows the category name for a line with `requiresSpecific: false`, even when `ingredientName` is non-null (a substitutable specific-ingredient line).
    - The same per-line text shows the category name (never "undefined") for a line with `requiresSpecific: true` and a null `ingredientName`.
    - The yellow-substitution caption at line ~59 (already reading `ing.ingredientName`/`ing.alternativeIngredientName` directly) and the per-line status dot are unaffected by this change.
  </behavior>
  <action>
    In `apps/barback/src/components/views/RecipeDetailView.tsx`, inside the `List`'s `renderItem` (the `` {`${ing.quantity} ${ing.unit} ${ing.categoryName}`} `` expression, currently around line 84), change the name portion to a ternary matching Task 1's rule: use `ing.ingredientName` when `ing.requiresSpecific` is true and `ing.ingredientName` is non-null, otherwise `ing.categoryName` — keep the `${ing.quantity} ${ing.unit} ` prefix exactly as-is.

    In `apps/barback/src/components/views/RecipeDetailView.test.tsx`, the existing `FIXTURE_RECIPE` already has one locked line (`ingredientId` set, `requiresSpecific: true`, `ingredientName: 'Lime Juice'`, `categoryName: 'Juice'`, `status: 'yellow'`) and two plain-category lines (`requiresSpecific: false`, `ingredientName: null`: `'Rum'` and `'Simple Syrup'`) — do not change this fixture. Add three new tests: (1) `'2 oz Rum'`, `'1 oz Lime Juice'`, and `'0.5 oz Simple Syrup'` are each present in the rendered Ingredients list (locked line shows the specific name, plain lines show category names); (2) a recipe built from `{ ...FIXTURE_RECIPE, ingredients: [{ ...FIXTURE_RECIPE.ingredients[1], requiresSpecific: false }] }` renders `'1 oz Juice'` and does not render `'1 oz Lime Juice'` (requiresSpecific=false falls back to category name even with a non-null ingredientName); (3) a recipe built from `{ ...FIXTURE_RECIPE, ingredients: [{ ...FIXTURE_RECIPE.ingredients[1], ingredientName: null }] }` renders `'1 oz Juice'` and not the literal string `'undefined'` (null ingredientName falls back to category name even with requiresSpecific=true).
  </action>
  <verify>
    <automated>cd /home/gjohnson/src/my-bar && pnpm --filter @my-bar/barback test -- RecipeDetailView</automated>
  </verify>
  <done>All 5 pre-existing RecipeDetailView.test.tsx tests still pass; 3 new tests pass; `pnpm --filter @my-bar/barback build` (tsc --noEmit + vite build) is clean.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| N/A | Pure client-side display change consuming fields (`ingredientName`, `requiresSpecific`) the API already returns and that are already rendered elsewhere on the same screens (Barback's own yellow-substitution caption, all three Bartender ingredient-line render sites). No new endpoint, no new data crossing from server to client, no new user input accepted. |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-quick-260826-oqx-01 | Information Disclosure | Patron/Barback ingredient-line display now shows specific bottle names on locked lines | low | accept | Not a new disclosure — the same `ingredientName` value is already visible to every user of these three screens today via Bartender's identical rendering and Barback's own yellow-caption text on the very same page. This is a home-network, no-auth app (per CLAUDE.md) where all three roles already see full recipe/inventory detail; showing the specific bottle name to Patron/Barback matches Bartender's existing behavior, not a new exposure. |

No new trust boundaries or threats beyond the existing recipe-display surface — this is a frontend-only bug fix with no backend change.
</threat_model>

<verification>
1. Automated: `pnpm --filter @my-bar/patron test -- RecipeDetail RecipeCard` — all pass (pre-existing + 5 new tests total across both files).
2. Automated: `pnpm --filter @my-bar/barback test -- RecipeDetailView` — all pass (5 pre-existing + 3 new).
3. Automated: `pnpm --filter @my-bar/patron test` and `pnpm --filter @my-bar/barback test` (full suites) — no regressions elsewhere.
4. Automated: `pnpm --filter @my-bar/patron build` and `pnpm --filter @my-bar/barback build` — both clean (`tsc --noEmit` + `vite build`).
5. Manual (deferred, not blocking): open a recipe with a locked specific-ingredient line on the Patron detail screen, the Patron browse card, and the Barback detail screen — each shows the specific bottle name, not just its category.
</verification>

<success_criteria>
- Patron's RecipeDetail and RecipeCard, and Barback's RecipeDetailView, all show the specific ingredient name for a line where `requiresSpecific` is true and `ingredientName` is set.
- All three fall back to the category name — never "undefined", never blank — when `requiresSpecific` is false or `ingredientName` is null.
- No backend/schema files touched.
- Bartender's three existing ingredient-line render sites are confirmed already correct and left unchanged.
</success_criteria>

<output>
Create `.planning/quick/260826-oqx-fix-recipe-detail-ingredient-display-bug/260826-oqx-SUMMARY.md` when done
</output>
