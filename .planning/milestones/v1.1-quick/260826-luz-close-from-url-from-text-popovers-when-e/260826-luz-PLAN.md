---
phase: quick
plan: 260826-luz
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/barback/src/components/views/AddEditRecipeView.tsx
  - apps/barback/src/components/views/AddEditRecipeView.test.tsx
autonomous: true
requirements: [RECIPE-AI-02, RECIPE-AI-05]

must_haves:
  truths:
    - Clicking "Fetch" in the From URL popover with a non-empty URL closes the From URL popover immediately (before the extraction request resolves), revealing the busy row (Spin + label) and Cancel button beneath it
    - Clicking "Extract" in the From Text popover with non-empty text closes the From Text popover immediately (before the extraction request resolves), fully revealing the Cancel button that was previously hidden underneath the open From Text popover's content
    - Clicking Fetch/Extract with an empty or whitespace-only value does NOT close its popover and does NOT start an extraction — the existing no-op guard is unchanged
    - The popovers' other open/close triggers (clicking "From URL"/"From Text" to open, antd's built-in click-away dismiss) are unaffected — only a new "close on submit-with-value" path is added
    - All pre-existing AddEditRecipeView.test.tsx behavior (URL/photo/text extraction, cancel-and-discard, confidence flagging, save flow) continues to pass unchanged
  artifacts:
    - apps/barback/src/components/views/AddEditRecipeView.tsx (handleFetchUrl and handleExtractText each close their own popover's `open` state immediately after the existing empty-value guard, before the mutation starts, instead of only on success)
    - apps/barback/src/components/views/AddEditRecipeView.test.tsx (2 new regression tests asserting each popover is closed immediately after clicking Fetch/Extract while the extraction request is still pending, using the file's existing deferred-fetch-mock pattern)
  key_links:
    - "handleFetchUrl's setUrlPopoverOpen(false) call, moved to run before ++extractionAttemptRef.current/mutateAsync, flips the From URL Popover's `open` prop to false synchronously on click -> antd removes the `ant-popover-open` class from the trigger Button and hides the popover content -> the already-rendered isExtracting-gated busy row (Spin + Cancel) is no longer visually covered"
    - "Identical change in handleExtractText -> From Text Popover closes on submit -> the Cancel button, previously sitting underneath the open From Text popover's taller content (label + 6-row textarea + Extract button), becomes visible and clickable"
---

<objective>
Fix `AddEditRecipeView.tsx` so the "From URL" and "From Text" popovers close the instant their Fetch/Extract handler kicks off an extraction, instead of staying open until the request succeeds (or forever, on failure). Today `handleFetchUrl`/`handleExtractText` only call `setUrlPopoverOpen(false)`/`setTextPopoverOpen(false)` inside their success branch, so while an extraction is in flight the open popover visually covers the busy row (Spin + "Extracting recipe…") added in quick task 260826-go7, and in the From Text case covers the Cancel button entirely — the owner cannot see progress or cancel a stuck request they can't reach.

Purpose: make the existing busy indicator and Cancel button (260826-go7) actually visible and reachable during extraction, for both entry points that use a Popover-hosted input (From URL, From Text) — Scan Photo is unaffected since its popover already closes itself on both of its own button clicks and never gates a Fetch/Extract-style async request.
Output: `handleFetchUrl`/`handleExtractText` each close their own popover immediately after the pre-existing empty-value guard passes (before capturing `attemptId`/calling `mutateAsync`), reusing the exact `urlPopoverOpen`/`textPopoverOpen` state that already controls each Popover's `open` prop — no new state introduced.
</objective>

<execution_context>
@$HOME/.claude/gsd-core/workflows/execute-plan.md
@$HOME/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@apps/barback/src/components/views/AddEditRecipeView.tsx
@apps/barback/src/components/views/AddEditRecipeView.test.tsx
@.planning/quick/260826-go7-add-a-busy-indicator-with-a-cancel-butto/260826-go7-SUMMARY.md
@.planning/quick/260826-kzq-red-cancel-button-rename-recipe-extracti/260826-kzq-SUMMARY.md

Current shape of both handlers (unchanged apart from this fix):

`handleFetchUrl`: reads `urlValue.trim()`, returns early if empty (`if (!trimmed) return`), then captures `const attemptId = ++extractionAttemptRef.current`, awaits `extractFromUrl.mutateAsync(trimmed)`, and only on success (after the attempt-id guard) calls `applyExtractionResult(data)`, `setUrlPopoverOpen(false)`, `setUrlValue('')`. The `catch` block only guards+calls `applyExtractionFailure()` — it never touches `urlPopoverOpen`, which is why a failed extraction currently leaves the popover open indefinitely (this existing failure-path behavior is out of scope and must not change — only the "close on submit" timing is added).

`handleExtractText` mirrors `handleFetchUrl` exactly, one-for-one, with `textValue`/`textPopoverOpen`/`extractFromText` in place of the URL equivalents.

`urlPopoverOpen`/`setUrlPopoverOpen` and `textPopoverOpen`/`setTextPopoverOpen` are the exact `useState` pairs already wired to each `Popover`'s `open`/`onOpenChange` props — reuse them as-is, do not introduce new state.

`scanPhotoPopoverOpen` and its two button `onClick` handlers (Take Photo / Choose from Library) already call `setScanPhotoPopoverOpen(false)` directly inside their own `onClick` — this already closes immediately today and is untouched by this fix.

Existing test file pattern to reuse for the new regression tests: "disables From URL and Save Recipe while a URL extraction is in flight" and "disables From URL, Scan Photo, From Text, and Save Recipe while a text extraction is in flight" both build a `fetchMock` whose relevant extraction endpoint returns `new Promise<Response>((resolve) => { resolveExtraction = () => resolve(...) })` — a manually-resolvable deferred fetch that lets a test assert state while the request is still pending. Reuse this exact technique. The existing successful-extraction tests ("submitting a successful URL extraction prefills the form and closes the popover" / same for text) already establish the reliable close-detection signal: `expect(screen.getByRole('button', { name: /From URL/ })).not.toHaveClass('ant-popover-open')` (rc-trigger keeps popup content mounted-but-hidden rather than unmounting it, so checking the trigger's own class is the reliable signal in jsdom, not the popup content's presence/absence).
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: Close From URL / From Text popovers on submit, before the extraction request resolves</name>
  <files>apps/barback/src/components/views/AddEditRecipeView.tsx, apps/barback/src/components/views/AddEditRecipeView.test.tsx</files>
  <behavior>
    - Clicking "Fetch" with a non-empty URL closes the From URL popover (trigger Button loses `ant-popover-open`) immediately, verifiably before the extraction's deferred fetch resolves.
    - Clicking "Extract" with non-empty text closes the From Text popover (trigger Button loses `ant-popover-open`) immediately, verifiably before the extraction's deferred fetch resolves.
    - Clicking "Fetch" with an empty/whitespace-only URL leaves the From URL popover open (still carries `ant-popover-open`) and does not call the extraction endpoint — unchanged no-op behavior.
    - Clicking "Extract" with empty/whitespace-only text leaves the From Text popover open and does not call the extraction endpoint — unchanged no-op behavior.
    - Every pre-existing test in the file (31 tests) still passes: successful/failed/no-op URL and text extraction, disabled-while-in-flight, cancel-and-discard for URL/photo/text, danger Cancel styling, Scan Photo flows, and per-field confidence flagging.
  </behavior>
  <action>
    In `apps/barback/src/components/views/AddEditRecipeView.tsx`'s `handleFetchUrl`, insert `setUrlPopoverOpen(false)` on its own line immediately after the `if (!trimmed) return` guard and before the `const attemptId = ++extractionAttemptRef.current` line, so the popover closes as soon as a real extraction attempt is about to start. Then delete the now-redundant `setUrlPopoverOpen(false)` call from inside the success branch (the one currently sitting alongside `applyExtractionResult(data)` and `setUrlValue('')`) — leave `applyExtractionResult(data)` and `setUrlValue('')` in that branch exactly as they are. Do not add or remove any guard around the failure/`catch` branch; a failed extraction must continue to leave the popover closed (it was already closed when the attempt started) without any new alert-dismissal behavior.

    Apply the identical pair of edits to `handleExtractText`: insert `setTextPopoverOpen(false)` immediately after its `if (!trimmed) return` guard and before its `const attemptId = ++extractionAttemptRef.current` line, and delete the now-redundant `setTextPopoverOpen(false)` from inside its success branch, leaving `applyExtractionResult(data)` and `setTextValue('')` there unchanged.

    Do not touch `scanPhotoPopoverOpen`, its `Popover`'s `onOpenChange`, the Take Photo/Choose from Library `onClick` handlers, `handlePhotoSelected`, `handleCancelExtraction`, the busy-row JSX, or any other handler — this fix is scoped to the two `setXPopoverOpen(false)` call-site moves described above.

    In `apps/barback/src/components/views/AddEditRecipeView.test.tsx`, first run the full existing suite to confirm the two call-site moves above introduce no regressions (per this project's Rule 3, fix forward rather than reverting the behavior if any pre-existing assertion turns out to implicitly depend on the popover staying open after a successful click — based on a full read of the current file, no existing test queries or asserts on popover-interior elements after clicking Fetch/Extract, so none are expected to need changes, but confirm via a real test run rather than assuming).

    Add two new regression tests near the existing "disables From URL and Save Recipe while a URL extraction is in flight" / "disables From URL, Scan Photo, From Text, and Save Recipe while a text extraction is in flight" tests:

    Test 1 ("closes the From URL popover immediately when Fetch is clicked, before the extraction resolves"): reuse the exact deferred-`fetchMock` construction from "disables From URL and Save Recipe while a URL extraction is in flight" (a `resolveExtraction` closure resolving `/api/recipes/extract-from-url`). After clicking "From URL", typing a URL, and clicking "Fetch", assert via `waitFor` that `screen.getByRole('button', { name: /From URL/ })` does NOT have the `ant-popover-open` class, while `screen.getByRole('button', { name: 'Save Recipe' })` is still disabled (proving the popover closed while the request is still pending, not merely after it resolves). Call `resolveExtraction?.()` at the end to let the mutation settle and avoid an unhandled-rejection/dangling-timer warning.

    Test 2 ("closes the From Text popover immediately when Extract is clicked, before the extraction resolves"): mirror Test 1 using the deferred-`fetchMock` construction from "disables From URL, Scan Photo, From Text, and Save Recipe while a text extraction is in flight" (resolving `/api/recipes/extract-from-text`), the file's existing `openTextPopoverAndType` helper to open the popover and type, then click "Extract". Assert via `waitFor` that `screen.getByRole('button', { name: /From Text/ })` does NOT have the `ant-popover-open` class while "Save Recipe" is still disabled. Call `resolveExtraction?.()` at the end.

    Additionally, extend the two existing no-op tests to also assert the popover stayed open: in "the Fetch button is a no-op when the URL input is empty/whitespace-only", after the existing assertion that the extraction endpoint was never called, add an assertion that `screen.getByRole('button', { name: /From URL/ })` still HAS the `ant-popover-open` class. In "the Extract button is a no-op when the text input is empty/whitespace-only", add the equivalent assertion for the "From Text" trigger button.
  </action>
  <verify>
    <automated>cd /home/gjohnson/src/my-bar && pnpm --filter @my-bar/barback test -- AddEditRecipeView</automated>
  </verify>
  <done>All 33 AddEditRecipeView.test.tsx tests pass (31 pre-existing + 2 new popover-closes-on-submit regression tests), including the two no-op tests' new stayed-open assertions; `pnpm --filter @my-bar/barback build` (tsc --noEmit + vite build) is clean.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| N/A | Purely a client-side popover-visibility timing change (moving an existing `setXPopoverOpen(false)` call earlier in each handler). No new network endpoint, no change to what is sent to `/api/recipes/extract-from-url`/`extract-from-text`, no change to server-side request handling or to how many extractions can be in flight at once (still gated by the pre-existing `isExtracting`-disabled trigger buttons). |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-quick-260826-luz-01 | Denial of Service (resource) | AddEditRecipeView popover state | low | accept | This change only reorders an existing state-setter call within an already-gated handler; it does not add any new way to trigger extractions, does not change the one-extraction-at-a-time constraint, and does not touch server-side request handling. No new attack surface is introduced. |

No new threats beyond Phase 7's existing extraction threat model and 260826-go7/260826-kzq's — this plan adds no server-reachable surface at all.
</threat_model>

<verification>
1. Automated: `pnpm --filter @my-bar/barback test -- AddEditRecipeView` — all 33 tests pass (31 pre-existing + 2 new).
2. Automated: `pnpm --filter @my-bar/barback test` (full suite) — no regression elsewhere.
3. Automated: `pnpm --filter @my-bar/barback build` — clean `tsc --noEmit` + `vite build`.
4. Manual (deferred to next live-usage check, not blocking): on an iPad, tapping Fetch (From URL) or Extract (From Text) immediately closes the popover and reveals the Spin + "Extracting recipe…" + Cancel row, with Cancel fully visible and tappable in both cases.
</verification>

<success_criteria>
- Clicking Fetch (From URL) or Extract (From Text) with a non-empty value closes that popover immediately, before the extraction request resolves.
- The busy row (Spin + label) and Cancel button are visible and reachable immediately after Fetch/Extract is clicked, for both entry points.
- Clicking Fetch/Extract with an empty/whitespace-only value leaves the popover open and starts no extraction (unchanged).
- No other popover open/close trigger (open-on-click, click-away dismiss, Scan Photo's own close-on-choice) is altered.
- No regression to any of the 5 RECIPE-AI-01..05 behaviors or the 260826-go7/260826-kzq cancel/busy-indicator mechanism.
</success_criteria>

<output>
Create `.planning/quick/260826-luz-close-from-url-from-text-popovers-when-e/260826-luz-SUMMARY.md` when done
</output>
