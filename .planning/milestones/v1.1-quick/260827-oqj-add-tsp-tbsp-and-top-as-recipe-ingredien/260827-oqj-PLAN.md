---
phase: quick
plan: 260827-oqj
type: execute
wave: 1
depends_on: []
files_modified:
  - packages/shared/src/recipe.ts
  - packages/shared/src/recipeExtraction.ts
  - apps/barback/src/components/UnitDropdown.tsx
  - apps/barback/src/components/views/AddEditRecipeView.test.tsx
  - apps/server/src/routes/recipes.ts
  - apps/server/src/routes/recipes.test.ts
autonomous: true
requirements: [RECIPE-AI-01, RECIPE-AI-02, RECIPE-AI-04]

estimate:
  tokens: 22000
  raw_tokens: 22000
  tasks: 2
  confidence: low

must_haves:
  truths:
    - "The unit dropdown in Barback's manual recipe form (UnitDropdown) offers tsp, tbsp, and top alongside the existing six units (oz, dash, splash, barspoon, muddled, part)."
    - "A recipe ingredient line can be saved with unit 'tsp' or 'tbsp' exactly like any pre-existing unit — no validation error anywhere in the submit path."
    - "When Claude extracts a recipe line meaning 'fill/top with X' (e.g. 'top with Prosecco', 'fill with soda water'), the extracted line's unit is 'top' and its quantity is exactly the string '1' — never any other numeric string."
    - "Extraction no longer sets unitIsInexactMapping for a source line that literally says 'tsp'/'teaspoon' or 'tbsp'/'tablespoon' — those are now exact, first-class allowed units."
    - "A genuinely different source unit (e.g. '1/4 cup') still gets mapped to the closest allowed unit with unitIsInexactMapping set to true, unchanged from today."
  artifacts:
    - "packages/shared/src/recipe.ts — recipeIngredientInput.unit enum extended to include tsp, tbsp, top"
    - "packages/shared/src/recipeExtraction.ts — recipeExtractionIngredient.unit AND extractedRecipeIngredient.unit (two separate hard-coded enum literals) both extended to include tsp, tbsp, top, kept character-for-character in sync"
    - "apps/barback/src/components/UnitDropdown.tsx — UNIT_OPTIONS extended to include tsp, tbsp, top"
    - "apps/server/src/routes/recipes.ts — buildRecipeExtractionPrompt's allowed-unit-set clause lists all 9 units; a new sentence instructs 'top' to always pair with quantity '1'; tsp/tbsp are documented as exact units that no longer trigger unitIsInexactMapping"
    - "apps/barback/src/components/views/AddEditRecipeView.test.tsx — new test proving 'tsp' is selectable in UnitDropdown and submits correctly end-to-end"
    - "apps/server/src/routes/recipes.test.ts — new tests: prompt content lists tsp/tbsp/top and top+quantity-1 guidance; a mocked 'tsp' extraction line does not set unitIsInexactMapping's low-confidence flag; a mocked 'top'+quantity:'1' extraction line round-trips through mapExtractionToPrefill unchanged"
  key_links:
    - "UnitDropdown's UNIT_OPTIONS -> antd Select options -> Form.Item value -> submitted recipeIngredientInput.unit -> Zod validation against the extended enum (recipe.ts) -> POST/PATCH /api/recipes accepts it"
    - "buildRecipeExtractionPrompt's allowed-unit-set text and top/tsp/tbsp guidance -> Claude's structured output -> recipeExtractionFormat.parse() (recipeExtraction.ts's two enums) -> mapExtractionToPrefill's verbatim quantity/unit pass-through -> form prefill"
---

<objective>
Add `tsp`, `tbsp`, and `top` as valid recipe ingredient units across the shared schema, the Barback manual-entry dropdown, and the Claude recipe-extraction prompt, so all three units are accepted end-to-end through both the manual-entry and AI-extraction paths. `top` (as in "top with Prosecco" / "fill with soda") has no discrete measured amount, so extraction must always pair it with quantity exactly `"1"`.

`quantity` is a free-text Zod string (`recipe.ts` D-20), never parsed numerically anywhere in the codebase, and `computeMakeable` never reads quantity/unit at all (presence-based matching only — `schema.ts` lines 67-70) — so this change is purely additive: three new literal values in three enum copies, one dropdown option array, and prompt-text guidance. No migration, no makeable-engine change, no numeric-handling code.

Display: `apps/barback`'s `RecipeDetailView.tsx` and `apps/bartender`'s `RecipeOrOrderDetail.tsx` are intentionally NOT modified. Both already render `${ing.quantity} ${ing.unit} ${name}`, so a `top` line reads as "1 top Prosecco" — acceptable as-is per the source instruction ("just use the value 1" for top's quantity); no special-casing is added.

Purpose: cocktail recipes commonly call for teaspoon/tablespoon measures and "top with" instructions that the current 6-unit set (oz, dash, splash, barspoon, muddled, part) cannot represent — both manual entry and AI extraction currently force these onto an ill-fitting unit or flag them as an inexact mapping when they shouldn't be.

Output: `tsp`, `tbsp`, `top` are valid, first-class units everywhere a unit is validated or offered, and Claude's extraction prompt reliably produces `unit: 'top', quantity: '1'` for fill-to-the-top lines.
</objective>

<execution_context>
@$HOME/.claude/gsd-core/workflows/execute-plan.md
@$HOME/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@packages/shared/src/recipe.ts
@packages/shared/src/recipeExtraction.ts
@apps/barback/src/components/UnitDropdown.tsx
@apps/server/src/routes/recipes.ts
</context>

<tasks>

<task type="tracer" tdd="true">
  <name>Task 1: End-to-end — tsp/tbsp/top accepted by schema and selectable in the manual recipe form</name>
  <files>packages/shared/src/recipe.ts, packages/shared/src/recipeExtraction.ts, apps/barback/src/components/UnitDropdown.tsx, apps/barback/src/components/views/AddEditRecipeView.test.tsx</files>
  <behavior>
    - Selecting 'tsp' in UnitDropdown (inside AddEditRecipeView's ingredient row) and saving the recipe submits `ingredients[0].unit === 'tsp'` in the POST body — proving the value flows from dropdown selection through Form.Item to the submitted payload, exactly like the existing 'oz' case already covered by the neighboring "submits the selected unit as its real value" test.
    - 'tbsp' and 'top' are present as clickable options in the same dropdown (asserted via the existing `screen.findByTitle(...)` pattern used for 'oz').
  </behavior>
  <action>
    In `packages/shared/src/recipe.ts`, extend `recipeIngredientInput.unit`'s `z.enum([...])` literal (currently `['oz', 'dash', 'splash', 'barspoon', 'muddled', 'part']`, line ~21) to `['oz', 'dash', 'splash', 'barspoon', 'muddled', 'part', 'tsp', 'tbsp', 'top']`. `recipeIngredient`/`recipe`/`recipePatch` derive from this via `.extend()`/`.partial()` and pick up the new values automatically — do not edit them.

    In `packages/shared/src/recipeExtraction.ts`, make the identical `z.enum([...])` edit in BOTH of its two separate hard-coded copies of the same literal array: `recipeExtractionIngredient.unit` (line ~55) and `extractedRecipeIngredient.unit` (line ~120). These two do not import from `recipe.ts` and must be kept character-for-character in sync by hand — per the constraint, do not introduce a shared constant for three coordinated literal edits; that would be over-engineering for this quick task.

    In `apps/barback/src/components/UnitDropdown.tsx`, extend the `UNIT_OPTIONS` array's source list (line ~5, currently `['oz', 'dash', 'splash', 'barspoon', 'muddled', 'part']`) to include `'tsp'`, `'tbsp'`, `'top'` in the same trailing position as the schema edits above, so the dropdown's option order matches the enum order.

    In `apps/barback/src/components/views/AddEditRecipeView.test.tsx`, add a new test immediately after the existing `'submits the selected unit as its real value, not undefined (G-02-6)'` test (~line 381): render the view, call `fillBaseRecipe` (or repeat its combobox-selection steps inline) but select `'tsp'` instead of `'oz'` at the UnitDropdown combobox (same `fireEvent.mouseDown` + `screen.findByTitle('tsp')` + `fireEvent.click` pattern as the existing 'oz' selection at lines 357-359), save, and assert the captured submitted body's `ingredients[0].unit` is `'tsp'`. In the same test (or a second small test right after), also assert `screen.findByTitle('tbsp')` and `screen.findByTitle('top')` resolve after opening the same dropdown — proving all three new options are present and selectable, not just 'tsp'.
  </action>
  <verify>
    <automated>cd /home/gjohnson/src/my-bar && pnpm --filter @my-bar/barback test -- AddEditRecipeView</automated>
  </verify>
  <done>recipe.ts's recipeIngredientInput.unit, recipeExtraction.ts's recipeExtractionIngredient.unit and extractedRecipeIngredient.unit, and UnitDropdown.tsx's UNIT_OPTIONS all list tsp/tbsp/top identically; the new AddEditRecipeView test(s) pass, proving 'tsp' selects and submits end-to-end and 'tbsp'/'top' are present as options.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Extraction prompt guidance for tsp/tbsp/top, and mapping tests</name>
  <files>apps/server/src/routes/recipes.ts, apps/server/src/routes/recipes.test.ts</files>
  <behavior>
    - `buildRecipeExtractionPrompt([])`'s output contains the literal unit tokens 'tsp', 'tbsp', and 'top', and contains guidance that a 'top' line must be paired with quantity "1".
    - A mocked Claude extraction response with an ingredient line `{ unit: 'tsp', unitIsInexactMapping: false, confidence: 0.95, ... }` produces a 200 response whose `lowConfidenceFields` does NOT contain `'ingredients.0.unit'` (mirrors the existing oz-based happy-path test's `lowConfidenceFields: []` assertion, now proving tsp is treated as exact rather than inexact).
    - A mocked Claude extraction response with an ingredient line `{ unit: 'top', quantity: '1', unitIsInexactMapping: false, confidence: 0.9, ... }` round-trips through `mapExtractionToPrefill` with `prefill.ingredients[0].unit === 'top'` and `prefill.ingredients[0].quantity === '1'` (proving the schema/mapping layer passes both through verbatim, same as any other unit).
  </behavior>
  <action>
    In `apps/server/src/routes/recipes.ts`'s `buildRecipeExtractionPrompt` (lines ~69-108), make two edits to the `base` prompt string:

    1. In the first paragraph's allowed-unit-set clause (line ~72-73, currently "...a unit from this exact set: oz, dash, splash, barspoon, muddled, part), the method..."), extend the listed set to all 9 units: oz, dash, splash, barspoon, muddled, part, tsp, tbsp, top.

    2. Rework the inexact-mapping paragraph (lines ~92-94, currently "If the source unit does not exactly match one of the allowed units (oz, dash, splash, barspoon, muddled, part), map it to the closest allowed unit and set unitIsInexactMapping to true for that ingredient (e.g. \"1/4 cup\" mapped to oz).") into three parts, keeping it as one paragraph or splitting into two sentences as reads clearest: (a) update the parenthetical allowed-units list to all 9 units, matching part 1 above; (b) add a clause clarifying that tsp and tbsp are exact, first-class units — when the source literally says "tsp"/"teaspoon" or "tbsp"/"tablespoon", use that unit directly and leave unitIsInexactMapping false; only a genuinely different unit (e.g. "1/4 cup") should still be force-mapped to the closest allowed unit with unitIsInexactMapping set to true; (c) add new guidance for "top": use unit "top" for a line meaning "fill to the top" / "top with" an ingredient with no discrete measured amount (e.g. "top with Prosecco", "fill with soda water"), and always pair a "top" line with quantity exactly "1" — never any other number or fraction, since "top" has no real measured quantity to report.

    In `apps/server/src/routes/recipes.test.ts`:

    1. Extend the `describe('buildRecipeExtractionPrompt', ...)` block (lines ~21-29) with a new `it(...)` asserting `prompt` (from `buildRecipeExtractionPrompt([])`) contains `'tsp'`, `'tbsp'`, `'top'`, and contains guidance tying `'top'` to quantity `'1'` (e.g. assert the prompt's lowercase text contains both `'top'` and `'quantity'` near an occurrence of `'"1"'`, or simply assert it contains the substring `quantity exactly "1"` if that exact phrasing is used in the prompt edit above — match whatever exact wording was written in Task 2's first action so this assertion doesn't drift from the real prompt text).

    2. In `describe('POST /api/recipes/extract-from-url', ...)`, add a new test near the existing happy-path test (~lines 1073-1115): seed a category, mock a Claude response whose one ingredient line has `unit: 'tsp'` and `unitIsInexactMapping: false`, POST to `/api/recipes/extract-from-url`, and assert `res.statusCode === 200` and `body.lowConfidenceFields` does not contain `'ingredients.0.unit'`.

    3. Add a second new test in the same describe block: mock a Claude response whose one ingredient line has `unit: 'top'`, `quantity: '1'`, `unitIsInexactMapping: false`, POST to the same endpoint, and assert `body.prefill.ingredients[0].unit === 'top'` and `body.prefill.ingredients[0].quantity === '1'`.
  </action>
  <verify>
    <automated>cd /home/gjohnson/src/my-bar && pnpm --filter @my-bar/server test -- recipes.test.ts && pnpm --filter @my-bar/server build</automated>
  </verify>
  <done>buildRecipeExtractionPrompt's allowed-unit clause and inexact-mapping paragraph both list all 9 units, tsp/tbsp are documented as exact, and 'top' is documented as always pairing with quantity "1"; the new prompt-content test and the two new extraction-endpoint tests pass alongside the full pre-existing recipes.test.ts suite; server build is clean.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| Recipe source content → Claude extraction prompt → structured output → `mapExtractionToPrefill` | Pre-existing boundary from Phase 7, structurally unchanged — this plan only widens the allowed `unit` enum (still Zod-validated, `recipeExtractionFormat.parse()` rejects any value outside the 9-item set) and adds prompt guidance text. `quantity`/`unit` are never parsed or used by `computeMakeable` (presence-based matching only). |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-quick-260827-oqj-01 | Tampering | `buildRecipeExtractionPrompt`'s "top" + quantity "1" guidance (`recipes.ts`) | low | accept | The "always quantity 1 for top" rule is prompt-guidance only, not schema-enforced (quantity remains a free-text `.max(20)` string, D-20) — Claude could in theory still emit a different quantity for a 'top' line. Impact is purely cosmetic display text ("2 top Prosecco" instead of "1 top Prosecco"); the owner reviews every extraction result before saving (RECIPE-AI-04), and `computeMakeable`/inventory correctness are entirely unaffected since quantity/unit are never read by the makeable engine. |

No new trust boundary is introduced — this plan widens an already Zod-validated enum from 6 to 9 literal values and adds prompt-text guidance; the existing structured-output validation, low-confidence flagging, and owner-review-before-save contract are all unchanged.
</threat_model>

<verification>
1. Automated: `pnpm --filter @my-bar/barback test -- AddEditRecipeView` — Task 1's tsp/tbsp/top dropdown + submit-path test passes alongside the full existing suite.
2. Automated: `pnpm --filter @my-bar/server test -- recipes.test.ts` — Task 2's prompt-content and extraction-mapping tests pass alongside the full existing suite.
3. Automated: `pnpm --filter @my-bar/server build` — clean (confirms the two recipeExtraction.ts enum copies and recipe.ts's enum all still typecheck together).
</verification>

<success_criteria>
- `tsp`, `tbsp`, `top` are valid units in `recipe.ts`'s `recipeIngredientInput.unit`, both enum copies in `recipeExtraction.ts`, and `UnitDropdown.tsx`'s `UNIT_OPTIONS` — all four kept in sync.
- A manually-entered recipe ingredient line can use `tsp` or `tbsp` and save successfully, exactly like any pre-existing unit.
- Claude's extraction prompt lists all 9 units as allowed, documents `tsp`/`tbsp` as exact (no `unitIsInexactMapping` flag), and documents `top` as always pairing with quantity `"1"`.
- A genuinely different source unit (e.g. "1/4 cup") still maps to the closest allowed unit with `unitIsInexactMapping: true`, unchanged from today.
- `RecipeDetailView.tsx`/`RecipeOrOrderDetail.tsx` display `top` lines via their existing unmodified `${quantity} ${unit} ${name}` pattern — no display code changed.
</success_criteria>

<output>
Create `.planning/quick/260827-oqj-add-tsp-tbsp-and-top-as-recipe-ingredien/260827-oqj-SUMMARY.md` when done
</output>
