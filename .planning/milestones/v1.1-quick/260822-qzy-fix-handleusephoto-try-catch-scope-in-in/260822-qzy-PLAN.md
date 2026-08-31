---
phase: quick
plan: 260822-qzy
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/barback/src/components/IngredientsTab.tsx
  - apps/barback/src/components/IngredientsTab.test.tsx
  - apps/barback/src/utils/ingredientMatch.ts
  - apps/barback/src/utils/ingredientMatch.test.ts
  - apps/barback/src/components/views/DuplicateBottleView.tsx
  - apps/barback/src/components/views/DuplicateBottleView.test.tsx
autonomous: true
requirements: [BOTTLE-01, BOTTLE-04]

must_haves:
  truths:
    - "A genuine Claude Vision recognition failure (convertAndRotatePhoto or recognizeBottle.mutateAsync rejecting) still falls back to the manual-entry form with the existing 'Couldn't recognize this bottle' message, and the failure is now logged via console.error for diagnosis."
    - "A bug occurring after recognition has already succeeded (in the duplicate-match check or view-routing logic) is never caught by the recognition try/catch and never surfaces the recognition-failure message — the successful recognitionResult is preserved regardless of what happens downstream."
    - "Rescanning a bottle whose extracted name exactly matches (case-insensitively) an existing ingredient still shows the confident 'This bottle is already in your inventory' duplicate-confirmation screen, unchanged from before this plan."
    - "Rescanning a bottle whose extracted name is a near-duplicate (not exact) of an existing ingredient's name shows the same duplicate-confirmation screen but with uncertain copy ('This might be [name], already in your inventory') and the same two actions (Mark in stock / Add as new anyway)."
    - "When both an exact match and a fuzzy match would technically apply to the same recognized name, the exact match always wins — the confident copy and the exactly-matched ingredient are used, never the fuzzy candidate."
    - "A recognized name with no exact or fuzzy match in inventory proceeds straight to the prefilled add form, exactly as before this plan."
    - "No new npm package was added to apps/barback — the fuzzy heuristic is plain, dependency-free TypeScript in ingredientMatch.ts."
  artifacts:
    - "apps/barback/src/components/IngredientsTab.tsx — handleUsePhoto's try/catch narrowed to cover only convertAndRotatePhoto + recognizeBottle.mutateAsync, with console.error logging in the catch block; the post-success duplicate-match check (exact then fuzzy) runs after the try/catch resolves, never inside it; a new isFuzzyMatch state is threaded through to DuplicateBottleView."
    - "apps/barback/src/utils/ingredientMatch.ts — new exported findFuzzyIngredientMatch(name, ingredients) pure function alongside the unmodified findIngredientMatch, implementing a dependency-free normalized-token-overlap heuristic."
    - "apps/barback/src/components/views/DuplicateBottleView.tsx — new isFuzzyMatch boolean prop controlling which copy variant (confident vs uncertain) renders; the same two actions (Mark in stock / Add as new anyway) are unaffected by the prop."
  key_links:
    - "handleUsePhoto's catch block -> console.error(diagnostic message, err) -> setRecognitionResult({success:false}) -> return (never reaches the post-success match-check code)"
    - "handleUsePhoto's post-try/catch code -> findIngredientMatch(result.name, ingredients.data) checked first -> only if undefined -> findFuzzyIngredientMatch(result.name, ingredients.data) -> setMatchedIngredient + setIsFuzzyMatch + setView('duplicate')"
    - "isFuzzyMatch state -> DuplicateBottleView's isFuzzyMatch prop -> conditional Alert copy ('This bottle is already in your inventory' vs 'This might be [name], already in your inventory') -> same onMarkInStock/onAddAnyway handlers in both branches"
---

<objective>
Fix two related bugs/gaps in the Scan Bottle flow (`apps/barback/src/components/IngredientsTab.tsx`):

**FIX 1 (bug):** `handleUsePhoto`'s try/catch currently wraps the Claude Vision recognition call AND the post-success duplicate-match check in one block, so any error in the unrelated post-success logic gets mislabeled as "Couldn't recognize this bottle" with zero diagnostic information. Narrow the try/catch to cover only `convertAndRotatePhoto` + `recognizeBottle.mutateAsync`, move the duplicate-match check after it, and add `console.error` logging on genuine failure.

**FIX 2 (feature):** `findIngredientMatch`'s exact-only name matching misses real duplicates when Claude Vision's extracted name differs slightly from the name the owner originally saved. Add a dependency-free fuzzy-match fallback (checked only when the exact match finds nothing) that routes to the same `DuplicateBottleView` confirmation UI, with copy that reflects uncertainty instead of exact-match confidence.

Purpose: The owner reported repeated false "couldn't recognize" failures during a real scan session with no way to diagnose why, and separately wants near-duplicate bottles caught before they silently become duplicate inventory rows — both without ever silently auto-merging two possibly-different bottles.
Output: A narrower, diagnosable try/catch in `handleUsePhoto`; a new `findFuzzyIngredientMatch` pure function; and `DuplicateBottleView`/`IngredientsTab` wiring so a fuzzy (non-exact) match reaches the identical confirmation UI with honest, uncertain copy.
</objective>

<execution_context>
@$HOME/.claude/gsd-core/workflows/execute-plan.md
@$HOME/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@apps/barback/src/components/IngredientsTab.tsx
@apps/barback/src/components/IngredientsTab.test.tsx
@apps/barback/src/utils/ingredientMatch.ts
@apps/barback/src/utils/ingredientMatch.test.ts
@apps/barback/src/components/views/DuplicateBottleView.tsx
@apps/barback/src/components/views/DuplicateBottleView.test.tsx
@apps/barback/src/utils/imageConversion.ts

`imageConversion.ts`'s `rotateBase64Jpeg` fallback branches (e.g. its `Image.onerror` handler) are the diagnostic-logging precedent to mirror: `console.error('functionName: what failed, degrading/behavior', { relevant, context })` — a descriptive first-argument string plus a small context object, never the raw photo bytes. `imageConversion.test.ts`'s "degrades to the unrotated base64" test shows the matching assertion pattern: `vi.spyOn(console, 'error').mockImplementation(() => {})` before the failing action, `expect(consoleErrorSpy).toHaveBeenCalled()` after, `consoleErrorSpy.mockRestore()` at the end.

`IngredientsTab.tsx`'s current `handleUsePhoto` (added across Quick 260822-h04 and 260822-hf4) already contains the duplicate-match check inside the same try block this plan narrows — do not regress the duplicate-detection behavior those two prior quick tasks shipped, only relocate where in the function it runs and extend it with a fuzzy fallback.

`ingredientMatch.ts`'s `findIngredientMatch` (D-09 client-side mirror, Quick 260822-h04) is exact/case-insensitive/trim-normalized only — this plan adds a sibling function, `findIngredientMatch` itself and its existing call sites' meaning must not change.

`DuplicateBottleView.tsx`'s current `Alert` usage (`type="info"`, `showIcon`, `title`, `description`, antd 6's `title` prop convention — not `message`) is the copy-rendering mechanism this plan branches on `isFuzzyMatch`.
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: Narrow handleUsePhoto's try/catch scope and add diagnostic logging</name>
  <files>apps/barback/src/components/IngredientsTab.tsx, apps/barback/src/components/IngredientsTab.test.tsx</files>
  <behavior>
    - A genuine recognition failure (convertAndRotatePhoto or recognizeBottle.mutateAsync rejecting) still lands on the prefilled-empty add form with the existing recognition-error message shown, exactly as before this plan (regression — the file's pre-existing BOTTLE-04 test).
    - On that same genuine failure, console.error is called (new diagnostic logging), with the caught error passed as one of the arguments.
    - When the post-success duplicate-match check itself throws (a downstream bug unrelated to recognition), the recognition-error message never appears on screen — the try/catch no longer catches it. console.error is NOT called with the recognition-failure diagnostic message in this case, proving the narrower catch block was never entered.
  </behavior>
  <action>
    Restructure `handleUsePhoto` in `IngredientsTab.tsx` so the `try` block contains ONLY the `await convertAndRotatePhoto(photoFile)` call and the `await recognizeBottle.mutateAsync(base64)` call, assigning the mutation's result to a `let result: RecognizeBottleOutput` declared before the `try` (TypeScript's control-flow analysis treats `result` as definitely assigned after the try/catch, since the `catch` block ends in `return`). The `catch (err)` block calls `console.error` with a descriptive first-argument string identifying the function and failure (mirroring `imageConversion.ts`'s `rotateBase64Jpeg` fallback convention — function name + what failed) and the caught `err` as a second argument, then calls `setRecognitionResult({ success: false })` and `return`s immediately — this is otherwise identical to today's catch behavior, just with logging added.

    Move the existing post-success block (the `setRecognitionResult({ success: true, data: result })` call, the `findIngredientMatch(result.name, ingredients.data ?? [])` call, and the conditional `setMatchedIngredient`/`setView('duplicate')`/`return`) to run AFTER the try/catch, as plain statements — never inside the `try` block and never reachable from `catch`. The function's final `setView('add')` (today inside an implicit fallthrough) stays as the last statement, reached only when no match was found.

    Do not change `handleUsePhoto`'s re-entry guard (`if (!photoFile || recognizeBottle.isPending) return`) or any other function in the file.

    In `IngredientsTab.test.tsx`: extend the existing "a failed recognition call lands on AddEditIngredientView with recognitionError set and an empty form (BOTTLE-04)" test with a `vi.spyOn(console, 'error').mockImplementation(() => {})` set up before the action and `expect(consoleErrorSpy).toHaveBeenCalled()` plus `consoleErrorSpy.mockRestore()` after the existing assertions — proving the new diagnostic logging fires on a genuine failure without altering the test's existing fallback-form assertions.

    Add a new test proving the try/catch narrowing: build an ingredients fixture array containing one malformed entry whose `name` field is `null` cast via `as unknown as string` (a stand-in for a downstream data bug, since `findIngredientMatch`'s `ingredients.find((i) => i.name.trim().toLowerCase() === ...)` throws a TypeError when `.trim()` is called on `null`). Stub `GET /api/ingredients` to return this malformed array via `stubFetch`'s existing `ingredients` option, and `recognizeResponse: 'success'`. Register `window.addEventListener('unhandledrejection', (e) => e.preventDefault(), { once: true })` immediately before firing the click (this is the standard, correct way to assert on an intentionally-unhandled promise rejection in jsdom — the malformed-data throw happens after the try/catch resolves successfully, so it becomes an unhandled rejection from `handleUsePhoto`'s returned promise, which the button's `onClick` never awaits; `{ once: true }` self-removes the listener after firing so it never leaks into other tests). Trigger `selectPhoto()` then `fireEvent.click(await screen.findByRole('button', { name: 'Use this photo' }))`, then `await waitFor(() => expect(screen.queryByText('Recognizing bottle...')).not.toBeInTheDocument())` to confirm the recognize call itself resolved before the downstream throw. Assert `screen.queryByText("Couldn't recognize this bottle. Please enter details manually.")` is NOT in the document (the mislabeling this plan fixes), and assert a `vi.spyOn(console, 'error')` spy set up for this test was never called with the same diagnostic-message string used in the genuine-failure test above (proving the narrower catch block was never entered for this downstream bug).
  </action>
  <verify>
    <automated>cd /home/gjohnson/src/my-bar && pnpm --filter barback test -- IngredientsTab</automated>
  </verify>
  <done>IngredientsTab.test.tsx passes in full: the genuine-recognition-failure path still shows the fallback form with the existing error message AND now logs via console.error; a simulated downstream bug in the post-success match-check never surfaces the recognition-error message and never triggers the recognition-failure console.error call; all pre-existing tests in the file continue to pass unchanged.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: findFuzzyIngredientMatch — dependency-free near-duplicate name heuristic</name>
  <files>apps/barback/src/utils/ingredientMatch.ts, apps/barback/src/utils/ingredientMatch.test.ts</files>
  <behavior>
    - `findFuzzyIngredientMatch('Bacardi Superior Rum', ingredients)` (containing an ingredient named `'Bacardi Superior'`) returns that ingredient — the input has one extra descriptor word (e.g. a spirit-type suffix Claude Vision appended) beyond the saved name.
    - `findFuzzyIngredientMatch('Bombay Sapphire', ingredients)` (containing an ingredient named `'Bombay Sapphire Gin'`) returns that ingredient — the saved name has one extra descriptor word beyond the input, proving the containment check works in either direction.
    - `findFuzzyIngredientMatch('Superior Bacardi', ingredients)` (containing an ingredient named `'Bacardi Superior'`) returns that ingredient — same tokens, different order, proving the heuristic is word-order-independent.
    - `findFuzzyIngredientMatch('Bacardi Gold', ingredients)` (containing an ingredient named `'Bacardi Superior'`, no other Bacardi entries) returns `undefined` — sharing only the brand token across otherwise-different product-line words is a genuinely different bottle, not a near-duplicate.
    - `findFuzzyIngredientMatch('Hendricks Gin', ingredients)` (containing only unrelated entries like `'Bombay Sapphire'`) returns `undefined` — zero token overlap.
    - `findFuzzyIngredientMatch('Bacardi Superior', [])` returns `undefined` against an empty ingredients list.
    - `findIngredientMatch`'s existing behavior and exports are completely unchanged (all of `ingredientMatch.test.ts`'s pre-existing `findIngredientMatch` tests still pass).
  </behavior>
  <action>
    In `apps/barback/src/utils/ingredientMatch.ts`, add a new exported pure function `findFuzzyIngredientMatch(name: string, ingredients: Ingredient[]): Ingredient | undefined`, alongside (never modifying) the existing `findIngredientMatch`. Add a private helper `normalizeTokens(value: string): string[]` that lowercases, trims, replaces every character that isn't `a-z`, `0-9`, or whitespace with a space (stripping punctuation like apostrophes/periods/commas without merging adjacent words), collapses runs of whitespace, and splits on whitespace into a non-empty token array.

    Implement `findFuzzyIngredientMatch` as: normalize the input `name` into a token `Set`; if that set is empty, return `undefined`. For each ingredient, normalize its `name` into a token `Set`; if empty, skip it. Compute the intersection size (tokens present in both sets) and the union size (distinct tokens across both sets). Consider it a match when EITHER: the intersection size equals the size of the smaller of the two token sets (containment — handles one name having an extra descriptor word the other lacks, in either direction), OR the intersection size divided by the union size is at least 0.5 (overlap ratio — handles reordering and minor wording drift without matching on a single shared brand word alone). Return the first ingredient satisfying this condition via `.find()`, so behavior is deterministic and mirrors `findIngredientMatch`'s existing return-first-match convention.

    Add a doc comment above `findFuzzyIngredientMatch` stating: this is checked only as a fallback when `findIngredientMatch` finds nothing (exact match always takes priority — enforced by IngredientsTab.tsx's call order, not by this function); it is a deliberately simple, dependency-free heuristic (no Levenshtein/fuzzy-matching library) intentionally tuned to favor recall over precision, since every fuzzy result routes through an explicit human confirmation step (DuplicateBottleView) rather than auto-merging.

    In `ingredientMatch.test.ts`, add a new `describe('findFuzzyIngredientMatch', ...)` block below the existing `findIngredientMatch` describe block, with its own small fixture `Ingredient[]` array covering the scenarios in `<behavior>` above (reuse the file's existing `id`/`categoryId`/`categoryName`/`note`/`inStock` field shape). Write the test file first (RED before implementation), one `it` per behavior case, run to confirm all fail, then implement `findFuzzyIngredientMatch` and re-run to confirm all pass alongside the untouched pre-existing `findIngredientMatch` tests.
  </action>
  <verify>
    <automated>cd /home/gjohnson/src/my-bar && pnpm --filter barback test -- ingredientMatch</automated>
  </verify>
  <done>ingredientMatch.test.ts passes in full: findFuzzyIngredientMatch matches on an extra-descriptor-word near-duplicate in either direction, matches regardless of word order, does not match on a shared-brand-only genuinely different product, does not match with zero token overlap, returns undefined against an empty list, and every pre-existing findIngredientMatch test still passes unchanged.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 3: Wire fuzzy match into DuplicateBottleView copy and IngredientsTab routing</name>
  <files>apps/barback/src/components/views/DuplicateBottleView.tsx, apps/barback/src/components/views/DuplicateBottleView.test.tsx, apps/barback/src/components/IngredientsTab.tsx, apps/barback/src/components/IngredientsTab.test.tsx</files>
  <behavior>
    - `DuplicateBottleView` with `isFuzzyMatch={false}` (default/exact case) renders the existing confident copy "This bottle is already in your inventory" — unchanged from before this task.
    - `DuplicateBottleView` with `isFuzzyMatch={true}` renders uncertain copy naming the matched ingredient ("This might be [ingredient.name], already in your inventory") instead of the confident copy, with the identical "Mark in stock" / "Add as new anyway" actions still present and working.
    - In `IngredientsTab`, a recognized name with no exact match but a fuzzy match routes to `DuplicateBottleView` with `isFuzzyMatch={true}` and the fuzzy-matched ingredient.
    - In `IngredientsTab`, when a recognized name would satisfy BOTH an exact match and a separate fuzzy-only candidate, the exact match wins: `DuplicateBottleView` renders with `isFuzzyMatch={false}` and the exactly-matched ingredient, never the fuzzy one.
    - In `IngredientsTab`, a recognized name matching neither exactly nor fuzzily still proceeds straight to the prefilled add form, unchanged (the file's pre-existing no-match recognition tests, whose fixture ingredients share no tokens with the recognized name, continue to pass unmodified).
  </behavior>
  <action>
    In `DuplicateBottleView.tsx`, add `isFuzzyMatch: boolean` to `DuplicateBottleViewProps` and the destructured props. Compute the `Alert`'s `title`/`description` conditionally: when `isFuzzyMatch` is `false`, keep the existing `title="This bottle is already in your inventory"` / `description={ingredient.name}` exactly as today; when `isFuzzyMatch` is `true`, set `title` to a template string reading `This might be ${ingredient.name}, already in your inventory` and omit `description` (the name is now embedded in the title). Leave the `FullScreenHeader`'s `title="Already in Inventory"`, both buttons, the in-stock no-op branch, and every other prop/behavior untouched.

    In `DuplicateBottleView.test.tsx`, add `isFuzzyMatch: false` to `renderView`'s default props object (so every pre-existing test keeps exercising the confident-copy path unchanged) and add two new tests: one asserting `renderView({ isFuzzyMatch: true })` shows the uncertain copy text (built from the same fixture ingredient's name) and does NOT show the confident copy text; one asserting that with `isFuzzyMatch: true`, clicking "Mark in stock" still calls `onMarkInStock` exactly once (proving the two actions are unaffected by the copy variant, per the plan's requirement that both match types offer identical actions).

    In `IngredientsTab.tsx`: import `findFuzzyIngredientMatch` alongside the existing `findIngredientMatch` import from `'../utils/ingredientMatch.js'`. Add `const [isFuzzyMatch, setIsFuzzyMatch] = useState(false)`. In the post-try/catch block Task 1 established (after `setRecognitionResult({ success: true, data: result })`), keep the existing `findIngredientMatch(result.name, ingredients.data ?? [])` check first — on a match, call `setMatchedIngredient(match)`, `setIsFuzzyMatch(false)`, `setView('duplicate')`, `return` (unchanged priority/order). Only when that returns `undefined`, call `findFuzzyIngredientMatch(result.name, ingredients.data ?? [])` — on a match, call `setMatchedIngredient(fuzzyMatch)`, `setIsFuzzyMatch(true)`, `setView('duplicate')`, `return`. Fall through to the existing `setView('add')` only when neither check finds anything.

    Add `setIsFuzzyMatch(false)` immediately alongside every existing `setMatchedIngredient(undefined)` call site in the file (`openAdd`, `openEdit`, the success branch of `handleMarkInStock`, `handleRetake`, `handleScanBack`, the `AddEditIngredientView` `onBack` inline callback, and `DuplicateBottleView`'s `onAddAnyway`/`onBack` inline callbacks) so a stale fuzzy flag never leaks into a later session, matching the file's existing reset convention for `matchedIngredient`. Pass `isFuzzyMatch={isFuzzyMatch}` to the `DuplicateBottleView` render branch.

    In `IngredientsTab.test.tsx`: add a fixture ingredient named `'Bacardi Superior Rum'` (fuzzy-only match against `FIXTURE_RECOGNIZE_RESPONSE.name` of `'Bacardi Superior'` — not an exact match) with a distinct `id` and `inStock: false`. Add a test using `stubFetch({ recognizeResponse: 'success', ingredients: [...FIXTURE_INGREDIENTS, thatFixture] })` asserting the flow lands on `DuplicateBottleView` showing "This might be Bacardi Superior Rum, already in your inventory" (uncertain copy) and that the confident copy text is absent. Add a second test combining that same fuzzy-only fixture with `FIXTURE_MATCHING_NOT_IN_STOCK` (the existing exact-match fixture, name `'bacardi superior'`) in the same `ingredients` array, asserting the confident copy ("This bottle is already in your inventory") is shown instead of the uncertain one, proving exact-match priority when both apply. Confirm the file's existing no-match recognition tests (using plain `FIXTURE_INGREDIENTS`, whose two entries share no tokens with `'Bacardi Superior'`) still pass unmodified as the "no match proceeds to add form" proof.
  </action>
  <verify>
    <automated>cd /home/gjohnson/src/my-bar && pnpm --filter barback test -- DuplicateBottleView IngredientsTab ingredientMatch</automated>
  </verify>
  <done>DuplicateBottleView.test.tsx and IngredientsTab.test.tsx pass in full: fuzzy-only matches show uncertain copy and route to the duplicate screen; exact matches always win over a technically-applicable fuzzy candidate; both action buttons work identically regardless of isFuzzyMatch; no-match scans are unaffected; the full apps/barback test suite and build remain green.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| Recognized bottle name (Claude Vision output) -> findIngredientMatch/findFuzzyIngredientMatch -> UI branch selection | Same bounded, already-server-validated string (`result.name`, bounded by `bottles.ts`'s `.trim().slice(0, 200)` per Quick 260822-h04's threat model) feeding two pure client-side comparison functions — no new external input surface. |
| DuplicateBottleView "Mark in stock" (both exact and fuzzy) -> PATCH /api/ingredients/:id/stock | Reuses the existing, already-shipped, unauthenticated LAN-only stock-toggle endpoint (INV-03/D-08) unchanged — this plan adds no new call site shape, only a second UI path (fuzzy) reaching the same existing action. |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-quick-260822qzy-01 | Information Disclosure | handleUsePhoto's new console.error(err) call | low | accept | Logs only the caught JS/network Error object from convertAndRotatePhoto/recognizeBottle.mutateAsync (no request bodies, no API keys — the Claude API key never reaches the browser per project constraint) to the local kiosk device's own devtools console; not transmitted anywhere. Matches the already-accepted posture of `imageConversion.ts`'s identical console.error precedent (260822-gru). |
| T-quick-260822qzy-02 | Tampering | findFuzzyIngredientMatch's heuristic could false-positive-match two genuinely different bottles | low | mitigate | Every fuzzy match routes through DuplicateBottleView's explicit, uncertain-copy confirmation UI requiring an active owner tap on "Mark in stock" — no state change occurs without human confirmation, and "Add as new anyway" remains a one-tap escape hatch identical to the exact-match path. This is the fix's explicit design goal (owner-requested confirmation step, not silent auto-merge). |
| T-quick-260822qzy-03 | Denial of Service | normalizeTokens' regex-based punctuation stripping on an adversarial-length ingredient name | low | accept | The character-class replace (`[^a-z0-9\s]`) has no backtracking-prone construct (no nested quantifiers/alternation), so it is linear in input length regardless of content; ingredient names are already bounded server-side before reaching the client (same 200-char bound noted above). |

No new npm dependency, no new API route, no new client-side network input surface — this plan narrows existing client-side error handling and adds a second pure client-side string-comparison function, both wired to already-shipped, already-threat-modeled endpoints (GET /api/ingredients, PATCH /api/ingredients/:id/stock).
</threat_model>

<verification>
1. `pnpm --filter barback test -- IngredientsTab` — genuine-failure path unchanged + logs via console.error; downstream-bug-in-post-success-block is never mislabeled as a recognition failure; exact-match and fuzzy-match routing both correct, exact takes priority; no-match unaffected.
2. `pnpm --filter barback test -- ingredientMatch` — findIngredientMatch fully unchanged; findFuzzyIngredientMatch matches real near-duplicates (extra word, either direction; reordered tokens) and rejects genuinely different bottles (shared-brand-only, zero-overlap).
3. `pnpm --filter barback test -- DuplicateBottleView` — confident copy unchanged for isFuzzyMatch=false; uncertain copy shown for isFuzzyMatch=true; both actions work identically in either case.
4. `pnpm --filter barback build` — type-checks clean, no TS errors from the restructured handler or new prop/function.
5. `pnpm --filter barback test` — full suite green, no regressions elsewhere in the app.
</verification>

<success_criteria>
- A genuine Claude Vision recognition failure still falls back to manual entry with the existing error message, now with a diagnosable console.error log.
- A bug in the post-success duplicate-match/view-routing logic can never again be mislabeled as "couldn't recognize this bottle" — the narrowed try/catch structurally cannot catch it.
- Rescanning a near-duplicate (not exact) bottle name reaches the same duplicate-confirmation screen as an exact match, with copy that honestly signals uncertainty instead of false confidence.
- Exact match always takes priority over a fuzzy candidate for the same recognized name.
- No new npm dependency was introduced.
- `pnpm --filter barback build` and `pnpm --filter barback test` both pass in full.
</success_criteria>

<output>
Create `.planning/quick/260822-qzy-fix-handleusephoto-try-catch-scope-in-in/260822-qzy-SUMMARY.md` when done
</output>
