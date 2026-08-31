---
phase: quick
plan: 260826-kzq
type: execute
wave: 1
depends_on: []
files_modified:
  - packages/shared/src/recipeExtraction.ts
  - apps/server/src/routes/recipes.ts
  - apps/server/src/routes/recipes.test.ts
  - apps/barback/src/api/useExtractRecipeFromText.ts
  - apps/barback/src/components/views/AddEditRecipeView.tsx
  - apps/barback/src/components/views/AddEditRecipeView.test.tsx
autonomous: true
requirements: [RECIPE-AI-04, RECIPE-AI-05]

must_haves:
  truths:
    - The owner sees three recipe-creation entry-point buttons in the same order as today plus one new addition — "From URL", "Scan Photo", "From Text" — with only the URL button's label actually changing (Scan Photo is unchanged, From Text is new)
    - Clicking "From Text" opens a popover containing a textarea (not a single-line input) and an inline "Extract" submit action, matching the "From URL" popover's interaction pattern exactly
    - Submitting non-empty pasted text calls POST /api/recipes/extract-from-text; a successful response prefills the recipe form and closes the popover exactly like the URL/photo paths (same per-field low-confidence flagging, same review-before-save — never auto-saves)
    - A failed text extraction shows the identical dismissible "Couldn't extract recipe" Alert the URL/photo paths already show, without discarding owner-typed form fields
    - While a URL, photo, OR text extraction is in flight, the existing Spin+label+Cancel busy row appears (unchanged mechanism, now also covering the text path), and clicking Cancel immediately re-enables all three entry buttons + Save and discards a later-arriving stale result from any of the three flows
    - The Cancel button renders with antd's `danger` styling (`ant-btn-dangerous` class), signaling it aborts an in-flight action
    - "POST /api/recipes/extract-from-text validates its body via a Zod schema (trimmed, min 1, max 20,000 chars), calls the exact same `extractRecipeViaVision`/`mapExtractionToPrefill`/`buildRecipeExtractionPrompt` functions the URL/photo routes already call (no duplicated prompt-building or Claude-call logic), and degrades to the same generic 500 on any failure — never leaking internal error detail"
  artifacts:
    - packages/shared/src/recipeExtraction.ts (new extractRecipeFromTextInput Zod schema + inferred type, exported alongside the existing URL/photo input schemas)
    - apps/server/src/routes/recipes.ts (new POST /extract-from-text route registered in the same recipesRoutes plugin, positioned after /extract-from-photo)
    - apps/server/src/routes/recipes.test.ts (new `describe('POST /api/recipes/extract-from-text')` block covering happy path, empty-text 400, over-max-length 400, generic-500-on-Claude-failure, and refusal)
    - apps/barback/src/api/useExtractRecipeFromText.ts (new useMutation hook mirroring useExtractRecipeFromUrl.ts's ephemeral-result pattern)
    - apps/barback/src/components/views/AddEditRecipeView.tsx (renamed URL button label, new From Text Popover+Button wired into isExtracting/extractionAttemptRef/handleCancelExtraction, danger Cancel button)
    - apps/barback/src/components/views/AddEditRecipeView.test.tsx (renamed button-name matchers, textExtraction stub branch, new From Text flow tests, danger-class assertion on Cancel)
  key_links:
    - "'From Text' Button click -> Popover opens -> Input.TextArea (textValue state) -> Extract button -> handleExtractText -> extractFromText.mutateAsync(trimmed) -> POST /api/recipes/extract-from-text -> extractRecipeViaVision({ type: 'text', text }) [the SAME function extract-from-url/extract-from-photo call] -> mapExtractionToPrefill -> applyExtractionResult -> form.setFieldsValue (identical prefill code path already shared by URL/photo)"
    - "handleCancelExtraction -> extractFromUrl.reset() / extractFromPhoto.reset() / extractFromText.reset() -> isExtracting (now OR-ing all three .isPending flags) flips false -> busy row disappears, From URL/Scan Photo/From Text/Save Recipe all re-enable, regardless of which of the three flows was cancelled"
    - "extractionAttemptRef bumped on every new attempt (URL, photo, OR text) and on cancel -> whichever handler's captured attemptId no longer matches the ref after its own await resolves skips applyExtractionResult/applyExtractionFailure entirely — the text path reuses this exact existing guard, no new cancellation logic"
---

<objective>
Add a third recipe-creation entry point, "From Text" — a popover where the owner pastes raw recipe text (e.g. copied from a YouTube description) and runs it through the same Claude structured-extraction pipeline as the existing "From URL" (renamed from "Import from URL") and "Scan Photo" paths, prefilling the recipe form identically. Also give the extraction Cancel button (added in quick task 260826-go7) a red/danger treatment since it aborts an in-flight action.

Purpose: pasted text (most commonly a YouTube video description containing a recipe, per the just-resolved `youtube-url-import-fails` debug item) is currently only reachable by finding and pasting the *page URL* and hoping Readability/the YouTube-description-extraction fallback in `htmlToText.ts` finds it — pasting the text directly skips that whole fetch+parse layer and goes straight to the same Claude call, which is both simpler and more reliable for text the owner already has in their clipboard.
Output: a new shared Zod input schema, a new `POST /api/recipes/extract-from-text` server route reusing 100% of the existing extraction/mapping logic, a new `useExtractRecipeFromText` mutation hook, and a "From Text" popover in `AddEditRecipeView.tsx` wired into the exact busy/cancel mechanism the URL and photo paths already use — plus the "From URL" label rename and the danger-styled Cancel button.
</objective>

<execution_context>
@$HOME/.claude/gsd-core/workflows/execute-plan.md
@$HOME/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@packages/shared/src/recipeExtraction.ts
@apps/server/src/routes/recipes.ts
@apps/barback/src/api/useExtractRecipeFromUrl.ts
@apps/barback/src/api/useExtractRecipeFromPhoto.ts
@apps/barback/src/components/views/AddEditRecipeView.tsx

`extractRecipeViaVision`, `mapExtractionToPrefill`, and `buildRecipeExtractionPrompt` (all in `apps/server/src/routes/recipes.ts`) are already module-level exported functions shared by both existing routes — NOT logic inlined only in the URL handler. The text route calls these three functions completely unchanged; nothing needs extracting/refactoring first. `extractRecipeViaVision`'s `content` parameter already accepts `{ type: 'text', text: string }` (currently fed `articleText` from `htmlToText.ts` by the URL route) — the text route passes the trimmed request body directly as that same shape, with no fetch/Readability step at all.

`extractRecipeFromPhotoInput`'s `.max(8_000_000)` bound exists because photos are base64-encoded binary; it is NOT the right precedent for a length bound on raw pasted text. YouTube caps video descriptions at 5,000 characters, and even a long blog recipe article's extracted text (see `RECIPE_HTML` fixture in `recipes.test.ts`) is a few hundred to a few thousand characters — 20,000 chars is a generous ceiling for "a full recipe plus a long video description," used here purely as a DoS/cost backstop, not a real-world constraint. At this size the payload never approaches Fastify's default 1 MB body limit, so (unlike the photo route's unreachable-via-HTTP `.max(8_000_000)` test) both the empty-text and over-max-length rejections ARE reachable as real `app.inject()` 400s — no schema-level-only test workaround needed here.

`AddEditRecipeView.tsx`'s existing `extractionAttemptRef` (monotonic counter), `isExtracting` (OR of mutations' `.isPending`), and `handleCancelExtraction` (bumps the ref, calls `.reset()` on the in-flight mutations) were built in quick task 260826-go7 specifically to be reused by any number of extraction entry points — the text path plugs into all three exactly as currently written for URL/photo, with no new cancellation mechanism.

antd v6's `Button` component (confirmed in `apps/barback/node_modules/antd/es/button/Button.js`) adds the CSS class `${prefixCls}-dangerous` (i.e. `ant-btn-dangerous`) when the `danger` prop is `true` — this is the class to assert against in tests, not a custom style check.
</context>

<tasks>

<task type="tracer">
  <name>Task 1: POST /api/recipes/extract-from-text — shared schema + server route + tests</name>
  <files>packages/shared/src/recipeExtraction.ts, apps/server/src/routes/recipes.ts, apps/server/src/routes/recipes.test.ts</files>
  <action>
    In `packages/shared/src/recipeExtraction.ts`, add a new exported schema directly below `extractRecipeFromPhotoInput`: `extractRecipeFromTextInput = z.object({ text: z.string().trim().min(1).max(20_000) })` with an inferred `ExtractRecipeFromTextInput` type export, following the exact same declaration shape as `extractRecipeFromUrlInput`/`extractRecipeFromPhotoInput` immediately above it. Add a comment explaining the 20,000-char bound is a generous DoS/cost ceiling (a full recipe article plus a long video description comfortably fits well under it; YouTube itself caps descriptions at 5,000 characters), not a schema shared with the photo route's binary-encoding-driven `.max(8_000_000)`.

    In `apps/server/src/routes/recipes.ts`, add `extractRecipeFromTextInput` to the existing `@my-bar/shared` import list. Add a new route, `POST /extract-from-text`, registered in the same `recipesRoutes` plugin immediately after the existing `/extract-from-photo` route (same file, same closing scope). Mirror the `/extract-from-photo` handler's exact structure — same `schema.response` shape (`200: recipeExtractionResponse, 400: z.object({ error: z.string() }), 500: z.object({ error: z.string() })`), same lazy `opts.anthropicClient ?? getAnthropicClient()` resolution as its first line, same `existingCategories`/`existingGlassware` inline `db.select()` lookups, same try/catch with `app.log.error(err)` and a generic `reply.status(500).send({ error: 'Recipe extraction failed' })` on any failure — but with `schema.body: extractRecipeFromTextInput` (no `bodyLimit` override; the 20,000-char cap is far under Fastify's default body limit, unlike the photo route's base64 payloads), and call `extractRecipeViaVision(anthropicClient, { type: 'text', text: request.body.text }, existingCategories.map((c) => c.name), app.log)` directly (no fetch, no `extractRecipeTextFromHtml` step — pasted text goes straight into the same Claude call the URL path uses, per the constraint). On `!extraction`, throw same as the other two routes; on success, `reply.status(200).send(mapExtractionToPrefill(extraction, existingCategories, existingGlassware))`.

    In `apps/server/src/routes/recipes.test.ts`, add a new `describe('POST /api/recipes/extract-from-text')` block after the existing `describe('POST /api/recipes/extract-from-photo')` block, reusing that block's `buildTestApp`/`seedCategory` helper shape (no `stubPublicHtmlFetch`, `resolve4`/`resolve6` mocking, or SSRF setup needed — this route never fetches). Cover: (1) a happy-path test mirroring the photo block's — seed a category, mock `create` to resolve a `stop_reason: 'end_turn'` structured response, POST `{ text: 'Margarita: 2oz tequila, 1oz lime juice...' }`, assert 200 + `body.prefill.ingredients[0].categoryId` matches the seeded id + `create` called once with no fetch/DOM step involved; (2) `extractRecipeFromTextInput.safeParse({ text: '' })` and `{ text: '   ' }` both fail (`.trim().min(1)`); (3) a real HTTP-level test — POST `{ text: '' }` — asserting `res.statusCode === 400` (reachable here, unlike the photo route's oversized-payload case, since this payload is tiny); (4) a real HTTP-level test — POST `{ text: 'x'.repeat(20_001) }` — asserting `res.statusCode === 400`; (5) a generic-500-on-Claude-rejection test mirroring the photo block's identical case (`create` rejects with an Error containing secret detail text, assert the 500 body is the generic `{ error: 'Recipe extraction failed' }` and never contains that detail text); (6) a `stop_reason: 'refusal'` test mirroring the photo block's, asserting the same generic 500.
  </action>
  <verify>
    <automated>cd /home/gjohnson/src/my-bar && pnpm --filter @my-bar/server test -- recipes.test.ts -t "extract-from-text"</automated>
  </verify>
  <done>All new extract-from-text tests pass (happy path, empty/whitespace-only 400, over-20,000-char 400, generic 500 on Claude rejection, generic 500 on refusal); `pnpm --filter @my-bar/server test` shows no regressions in the rest of the suite.</done>
</task>

<task type="auto">
  <name>Task 2: Frontend hook + wire "From Text" popover, URL rename, and danger Cancel into AddEditRecipeView</name>
  <files>apps/barback/src/api/useExtractRecipeFromText.ts, apps/barback/src/components/views/AddEditRecipeView.tsx</files>
  <action>
    Create `apps/barback/src/api/useExtractRecipeFromText.ts`, copying `useExtractRecipeFromUrl.ts` verbatim except: the exported function is `useExtractRecipeFromText`, `mutationFn` takes `(text: string)`, posts to `/recipes/extract-from-text`, and the request body is `JSON.stringify({ text })`. Keep the same "ephemeral result, no query key, no settle-time invalidation" comment convention.

    In `apps/barback/src/components/views/AddEditRecipeView.tsx`:

    Add `FileTextOutlined` to the existing `@ant-design/icons` import (alongside `CameraOutlined`, `LinkOutlined`). Import `useExtractRecipeFromText` from `../../api/useExtractRecipeFromText.js`.

    Add `const extractFromText = useExtractRecipeFromText()` alongside the existing `extractFromUrl`/`extractFromPhoto` declarations. Add `const [textPopoverOpen, setTextPopoverOpen] = useState(false)` and `const [textValue, setTextValue] = useState('')` alongside the existing `urlPopoverOpen`/`urlValue` state.

    Change `const isExtracting = extractFromUrl.isPending || extractFromPhoto.isPending` to also OR in `|| extractFromText.isPending`.

    Add a new `handleExtractText` async function, placed after `handleFetchUrl`, with the identical shape: trim `textValue`, return early if empty, capture `const attemptId = ++extractionAttemptRef.current`, `await extractFromText.mutateAsync(trimmed)` inside try/catch, guard both the success path (`applyExtractionResult(data)`, `setTextPopoverOpen(false)`, `setTextValue('')`) and the catch path (`applyExtractionFailure()`) with the `if (attemptId !== extractionAttemptRef.current) return` check, exactly mirroring `handleFetchUrl`'s structure.

    In `handleCancelExtraction`, add `extractFromText.reset()` alongside the existing `extractFromUrl.reset()`/`extractFromPhoto.reset()` calls.

    Rename the "Import from URL" trigger `Button`'s visible text to "From URL" (keep the `LinkOutlined` icon, keep every prop/behavior on that Button unchanged — label-only change). Do not rename or otherwise alter the "Scan Photo" button.

    Add a third `Popover` + trigger `Button` immediately after the existing "Scan Photo" `Popover`, inside the same button-row `<div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>`, so the row reads From URL / Scan Photo / From Text left to right. Mirror the "From URL" `Popover`'s structure exactly (`trigger="click"`, `open={textPopoverOpen}`, `onOpenChange={setTextPopoverOpen}`, `placement="bottom"`) but with `content` containing a `<label htmlFor="recipe-text-input">Recipe Text</label>` and an `Input.TextArea` (id `recipe-text-input`, placeholder like "Paste recipe text here (e.g. from a video description)", `value={textValue}`, `onChange={(event) => setTextValue(event.target.value)}`, `disabled={isExtracting}`, `rows={6}`, `maxLength={20000}`) followed by a `Button` (`type="primary"`, `onClick={handleExtractText}`, `loading={extractFromText.isPending}`, `disabled={isExtracting}`, label "Extract"). Use a wider `minWidth` on the content wrapper (e.g. `320`) than the URL popover's `260` since a textarea needs more room. The trigger `Button` uses `icon={<FileTextOutlined />}`, `disabled={isExtracting || saving}`, label "From Text".

    On the existing Cancel `Button` inside the `isExtracting`-gated busy row, add the `danger` prop (`<Button size="small" danger onClick={handleCancelExtraction} style={{ marginLeft: 'auto' }}>Cancel</Button>`) — no other change to that row.
  </action>
  <verify>
    <automated>cd /home/gjohnson/src/my-bar && pnpm --filter @my-bar/barback build</automated>
  </verify>
  <done>`tsc --noEmit` and `vite build` are both clean; the button row renders "From URL", "Scan Photo", "From Text" in that order; the Cancel button carries the `danger` prop; the From Text popover contains a textarea + Extract button wired to the same isExtracting/extractionAttemptRef/handleCancelExtraction mechanism as the other two paths.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 3: Update AddEditRecipeView tests for the rename, From Text flow, and danger Cancel</name>
  <files>apps/barback/src/components/views/AddEditRecipeView.test.tsx</files>
  <behavior>
    - Every existing test asserting on the button text "Import from URL" (via `screen.getByRole('button', { name: /Import from URL/ })` or similar) instead asserts on "From URL" — same 23 pre-existing test cases still pass, updated only for the renamed label, no behavioral change.
    - Submitting non-empty text through the new "From Text" popover's Extract button, with a mocked successful `/api/recipes/extract-from-text` response, prefills the form (e.g. "Whiskey Sour" appears) and closes the From Text popover — mirroring the existing "submitting a successful URL extraction..." test.
    - The Extract button is a no-op when the textarea is empty/whitespace-only — mirroring the existing "the Fetch button is a no-op..." test.
    - A failed text extraction shows the same dismissible "Couldn't extract recipe" Alert as URL/photo, without clearing owner-typed fields.
    - "From URL"/"Scan Photo"/"From Text"/"Save Recipe" are all disabled while a text extraction is in flight (deferred-fetch pattern), and clicking Cancel during that in-flight text extraction immediately re-enables the form and discards the later-arriving stale result (no prefill, no error alert) — mirroring the existing URL/photo cancel tests exactly.
    - The Cancel button element has the antd `ant-btn-dangerous` class while the busy row is visible.
  </behavior>
  <action>
    In `apps/barback/src/components/views/AddEditRecipeView.test.tsx`, replace every `Import from URL` occurrence used as a `getByRole`/`queryByRole` button-name matcher with `From URL` (15 occurrences per the pre-task grep — update all button-name-matching ones; prose comments that merely reference "Import from URL" as a feature name may be left as-is or updated for clarity, executor's judgment, since they don't affect test behavior).

    Extend `stubFetch`'s `options` parameter type with `textExtraction?: 'success' | 'fail'` and `textExtractionResponse?: RecipeExtractionResponse`, and add a new branch in the mock `fetchMock` function — positioned after the existing `/api/recipes/extract-from-photo` branch — handling `url === '/api/recipes/extract-from-text' && method === 'POST'`, mirroring the URL branch's shape exactly: on `options.textExtraction === 'fail'` return a mocked 500 `{ error: 'Extraction failed' }`, otherwise return 200 with `options.textExtractionResponse ?? fixtureExtractionResponse`.

    Add a small helper mirroring the existing test file's interaction style for opening the From Text popover and typing into its textarea (e.g. `fireEvent.click(screen.getByRole('button', { name: /From Text/ }))` then find the textarea via its `recipe-text-input` id or associated label and `fireEvent.change` it with a target value), used across the new tests below.

    Add the following new tests, placed near the existing URL-flow tests (after the "clicking Cancel during a URL extraction..." test, before the Scan Photo tests, or wherever reads most naturally alongside the URL block — executor's judgment on exact placement):

    1. "submitting a successful text extraction prefills the form and closes the popover" — `stubFetch(fixtureRecipeResponse, { textExtraction: 'success' })`, open From Text, type non-empty text into the textarea, click "Extract", `await waitFor` asserting the prefilled name value appears (e.g. `screen.getByDisplayValue('Whiskey Sour')`) and the popover is closed (mirror the URL test's exact assertion style, e.g. checking `screen.getByRole('button', { name: /From Text/ })` is not `aria-expanded`/has no visible popover content, matching whatever exact mechanism the existing URL test at "submitting a successful URL extraction..." uses to confirm popover close).

    2. "the Extract button is a no-op when the text input is empty/whitespace-only" — mirror "the Fetch button is a no-op..." exactly, but for the From Text popover/Extract button; assert no extraction fetch call was made.

    3. "a failed text extraction shows a dismissible 'Couldn't extract recipe' alert without clearing owner-typed fields" — mirror the equivalent URL test with `{ textExtraction: 'fail' }`.

    4. "disables From URL, Scan Photo, From Text, and Save Recipe while a text extraction is in flight" — mirror "disables Import from URL and Save Recipe while a URL extraction is in flight" using a deferred-fetch (`resolveExtraction` closure) on the `/api/recipes/extract-from-text` branch, asserting all four buttons are disabled while pending.

    5. "clicking Cancel during a text extraction immediately re-enables the form and discards a later-arriving stale result" — mirror "clicking Cancel during a URL extraction..." exactly (deferred fetch, click Cancel, assert immediate re-enable, resolve the stale response, `await new Promise((resolve) => setTimeout(resolve, 0))`, assert no prefill/no error alert appeared).

    6. "the Cancel button uses antd's danger styling" — trigger any in-flight extraction (URL or text, whichever is simplest given the deferred-fetch helper already in scope) to make the busy row visible, then assert `screen.getByRole('button', { name: 'Cancel' })` has class `ant-btn-dangerous` (e.g. `.toHaveClass('ant-btn-dangerous')`).

    Do not modify the substance of any pre-existing passing test beyond the button-name-matcher rename described above.
  </action>
  <verify>
    <automated>cd /home/gjohnson/src/my-bar && pnpm --filter @my-bar/barback test -- AddEditRecipeView</automated>
  </verify>
  <done>All AddEditRecipeView.test.tsx tests pass — 23 pre-existing (renamed-label-only, otherwise unchanged) + 6 new (From Text success/no-op/failure/disabled-during/cancel-during flows + danger Cancel class assertion) = 29 total; `pnpm --filter @my-bar/barback build` remains clean.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| Owner (Barback UI) -> POST /api/recipes/extract-from-text -> Claude API | Owner-pasted free text (untrusted-ish, but same trust level as the existing URL-fetched article text and photo bytes already sent to Claude) crosses into a server-side LLM call. No new external-service or filesystem boundary beyond the two extraction routes this already mirrors. |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-quick-260826-kzq-01 | Denial of Service (resource/cost) | POST /api/recipes/extract-from-text body size | medium | mitigate | `extractRecipeFromTextInput`'s `.max(20_000)` Zod bound caps the text sent to Claude per request (mirrors the existing URL/photo routes' own DoS bounds — `.max(2000)` for URL, `.max(8_000_000)` for base64 photo bytes); combined with Fastify's default 1 MB body limit, a single request cannot force an oversized/expensive Claude call. |
| T-quick-260826-kzq-02 | Information Disclosure | POST /api/recipes/extract-from-text error responses | low | mitigate | Same generic-500, no-detail-leaked convention as `/extract-from-url` and `/extract-from-photo` (T-07-04 precedent) — `app.log.error(err)` server-side only, client always receives `{ error: 'Recipe extraction failed' }`. |
| T-quick-260826-kzq-03 | Tampering (client-side cancel scope) | extractFromText.reset() in handleCancelExtraction | low | accept | Identical accepted tradeoff as T-quick-260826-go7-01 — cancel is client-side "ignore the result," the server-side Claude call for a cancelled text extraction still completes and is billed once; no new amplification vector since only one extraction can be in flight at a time across all three entry points (shared `isExtracting`-gated disabled buttons). |

No new dependencies installed (package legitimacy gate not applicable — this task adds zero new npm packages).
</threat_model>

<verification>
1. Automated: `pnpm --filter @my-bar/server test -- recipes.test.ts -t "extract-from-text"` — all new server-side tests pass.
2. Automated: `pnpm --filter @my-bar/server test` (full suite) — no regressions.
3. Automated: `pnpm --filter @my-bar/barback test -- AddEditRecipeView` — 29/29 pass (23 renamed-label pre-existing + 6 new).
4. Automated: `pnpm --filter @my-bar/barback test` (full suite) — no regressions.
5. Automated: `pnpm --filter @my-bar/barback build` and `pnpm --filter @my-bar/server build` (or equivalent `tsc --noEmit`) — both clean.
6. Manual (deferred to next live-usage check, not blocking): on an iPad/phone, pasting a YouTube video description containing a recipe into "From Text" successfully prefills the form; the Cancel button visibly reads red/danger during an in-flight extraction.
</verification>

<success_criteria>
- Three recipe-creation entry points exist — "From URL", "Scan Photo", "From Text" — in that order, with only the URL button's label changed and no buttons removed/reordered beyond the new addition.
- "From Text" lets the owner paste raw recipe text and runs it through the exact same Claude structured-extraction + prefill pipeline as URL/photo, via a new `POST /api/recipes/extract-from-text` endpoint that duplicates zero extraction/mapping logic.
- The busy-indicator/cancel mechanism from quick task 260826-go7 covers all three entry points unchanged in implementation, just extended to a third mutation.
- The Cancel button is visibly styled as a destructive action via antd's `danger` prop.
</success_criteria>

<output>
Create `.planning/quick/260826-kzq-red-cancel-button-rename-recipe-extracti/260826-kzq-SUMMARY.md` when done
</output>
