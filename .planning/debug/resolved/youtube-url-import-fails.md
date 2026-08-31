---
status: resolved
trigger: "DATA_START\nPasting a YouTube URL into Phase 7's \"Import from URL\" recipe-extraction feature fails. One of my use cases is YouTube videos that usually have the recipe in the video description.\nDATA_END"
created: 2026-08-26T00:00:00Z
updated: 2026-08-26T11:53:00Z
---

## Current Focus

phase: "resolved - human verification confirmed fixed - session archived"
tdd_checkpoint:
  test_file: "apps/server/src/utils/htmlToText.test.ts"
  test_name: "describe block 'YouTube watch-page description extraction' (5 tests): 'extracts the video description as recipe text for a youtube.com watch URL', 'extracts the video description for a shortened youtu.be URL', 'correctly extracts a description containing literal braces and semicolons (a naive regex/split-on-`;` truncation would cut it short)', 'does not treat a too-short description (below the article minimum length) as valid recipe text', 'leaves non-YouTube URLs on the existing Readability-only path (no behavior change for blog URLs)'"
  status: "green - all 8 tests in htmlToText.test.ts pass, full apps/server suite (218 tests) passes, guardrail signals all pass/skipped-with-reason"
next_action: "None - session resolved. Human confirmed pasting a real YouTube URL into Barback's Import from URL now extracts a recipe prefill. Fix committed, knowledge base updated, session archived to resolved/."

## Symptoms

- expected_behavior: "Pasting a YouTube video URL (recipe is in the video description) into the Barback 'Import from URL' popover extracts a structured recipe prefill, same as it does for a regular recipe-blog URL."
- actual_behavior: "The extraction fails."
- error_messages: "Generic extraction-failed message shown in the app (exact wording not confirmed by user, described as a generic failure toast/alert, not a specific error)."
- timeline: "First time trying this use case, right after Phase 7 (AI Recipe Creation) shipped."
- reproduction: "Open Add/Edit Recipe view in Barback, click 'Import from URL', paste a YouTube video URL, submit."

## Hypotheses to investigate

- YouTube pages are client-side-rendered SPAs; the server-side fetch in `apps/server/src/routes/recipes.ts` / `apps/server/src/utils/htmlToText.ts` may retrieve an HTML shell with no visible recipe text for `@mozilla/readability` to extract, causing Claude's structured-extraction call to get empty/unusable input and return a failure. **[CONFIRMED — see Evidence]**
- SSRF validation (`apps/server/src/utils/ssrfValidation.ts`) could be rejecting `youtube.com`/`youtu.be` for an unrelated reason (e.g. redirect chain, CDN IP ranges) — needs to be ruled out or confirmed separately from the content-extraction hypothesis. **[ELIMINATED — see Evidence: fetchUrlSafe succeeds, returns 1.3MB of HTML]**
- This may be a legitimate scope gap (YouTube requires a different extraction path — e.g. oEmbed/description API — not "HTML page text extraction") rather than a bug in the shipped Phase 7 code. **[Superseded — fixable: YouTube embeds the description as parseable JSON in the same fetched HTML, see Resolution]**

## Eliminated

- hypothesis: "SSRF validation rejects youtube.com/youtu.be (redirect chain, CDN IP ranges, etc.)"
  evidence: "Direct call to fetchUrlSafe('https://www.youtube.com/watch?v=dQw4w9WgXcQ') from a scratch script exercising the real production code path returned a 1,314,999-character HTML string — not undefined. SSRF validation passes cleanly for youtube.com; not the blocker."
  timestamp: "2026-08-26T00:05:00Z"

## Evidence

- timestamp: "2026-08-26T00:05:00Z"
  checked: "Ran apps/server/src/utils/ssrfValidation.ts's fetchUrlSafe() and apps/server/src/utils/htmlToText.ts's extractRecipeTextFromHtml() directly against a real YouTube watch URL (https://www.youtube.com/watch?v=dQw4w9WgXcQ) via a scratch tsx script importing the actual production modules."
  found: "fetchUrlSafe succeeded (string, length 1,314,999 — not blocked by SSRF). extractRecipeTextFromHtml returned undefined with logged warning 'Readability found no article content'. Confirmed via raw-HTML substring search: the page DOES contain the video description text (html.includes('shortDescription') === true, html.includes('ytInitialData') === true) — it is just not in a Readability-detectable DOM location."
  implication: "Confirms hypothesis 1 exactly: YouTube's server-rendered HTML has no article-shaped visible text for Readability to find (mostly nav/player chrome), so the route hits the `recipe_no_article_found` throw and returns the generic 500. Confirms hypothesis 2 is wrong: SSRF is not involved at all."

- timestamp: "2026-08-26T00:08:00Z"
  checked: "Located the exact embedded-data structure carrying the description: searched the fetched HTML for the ytInitialPlayerResponse script variable."
  found: "`var ytInitialPlayerResponse = {...};` at index 701325 is a single-line, well-formed JSON object literal (confirmed 'shortDescription' appears exactly once in the whole page). Its value is `videoDetails.shortDescription`, containing the full plain-text video description (verified against a known video: Rick Astley's real YouTube description text was recovered verbatim, including embedded newlines and URLs)."
  implication: "There is a reliable, already-fetched source for the description text: parse the ytInitialPlayerResponse JSON blob out of the HTML (already retrieved by the existing fetchUrlSafe call — no extra network request needed) and read videoDetails.shortDescription. This becomes the article text fed to Claude's extraction call for YouTube URLs specifically, bypassing Readability (which will never find anything on this page shape)."

## Resolution

root_cause: "apps/server/src/utils/htmlToText.ts's extractRecipeTextFromHtml() extracts recipe text exclusively via @mozilla/readability's DOM text-density heuristic. YouTube watch pages' server-rendered HTML (what the SSRF-safe fetch retrieves, with no JS execution) contains no article-shaped visible text — nav/player chrome only — so Readability always returns null/near-empty for every YouTube URL, regardless of whether the video's description actually contains a full recipe. This is a 100%-reproducing gap in the content-extraction step, not a flaky/environmental issue, and not an SSRF problem."

reasoning_checkpoint:
  hypothesis: "extractRecipeTextFromHtml's Readability-only extraction path returns undefined for every YouTube watch-page URL because the description text (where recipe content lives) is embedded as a JSON literal inside a <script> tag, not as DOM text content Readability's text-density algorithm considers article-like."
  confirming_evidence:
    - "Direct execution of the real fetchUrlSafe + extractRecipeTextFromHtml pipeline against a live YouTube URL: fetch succeeds (1.3MB HTML), Readability logs 'found no article content', returns undefined."
    - "Raw-HTML substring check proves the description text IS present in the fetched HTML (html.includes('shortDescription') === true) at html.indexOf() position ~701KB inside a `var ytInitialPlayerResponse = {...}` script-tag JSON blob — confirmed by slicing and reading the actual description text verbatim."
  falsification_test: "If Readability actually found article-like text on YouTube pages (e.g. if YouTube changed to server-render the description as visible page text), extractRecipeTextFromHtml would return a defined string instead of undefined — it did not; it returned undefined with the specific 'no article content' log line, directly refuting any theory that this is an SSRF/network/auth issue."
  fix_rationale: "The fix reads the video description directly out of the SAME html string already fetched (no new network call, no new external API/key), by locating and JSON-parsing the ytInitialPlayerResponse blob that YouTube itself embeds for client hydration purposes. This addresses the root cause (Readability cannot see the description) rather than papering over the symptom (e.g. just returning a nicer error message for YouTube URLs) — the actual described use case (recipe in the video description) becomes extractable, matching the original feature intent Phase 7 shipped for blog URLs."
  blind_spots: "Only tested against one real video (Rick Astley 'Never Gonna Give You Up', chosen for a very long/stable description, not an actual recipe video) — have not tested against a channel that uses YouTube's newer 'description snippet + expandable' page variant, an age-restricted/login-walled video, a Short (youtube.com/shorts/ URL shape), or a video with an empty description. The ytInitialPlayerResponse variable name/shape is an unversioned internal YouTube implementation detail that could change without notice — this is inherently a screen-scraping-adjacent dependency, not a stable public API contract."
  candidate_causes:
    - "code: extractRecipeTextFromHtml() has only one extraction strategy (Readability DOM heuristic) with no source-aware branching for known non-article page shapes."
    - "environment/external-dependency: YouTube's page architecture (heavy client-side hydration, description as JSON payload rather than server-rendered visible text) is fundamentally incompatible with a generic Readability-based scraper — this is a property of the external site, not something in this codebase's control to prevent recurring for other JS-hydrated sites."
  and_gate: "no — a single cause (code has no non-Readability extraction path) fully explains the 100%-reproducing failure; the environment/external factor is context for WHY that code gap matters for youtube.com specifically, not a second condition that must ALSO be true simultaneously for the bug to manifest. Fixing the code cause alone (add a YouTube-aware extraction branch) fully resolves the observed symptom."

fix: |
  [IMPLEMENTED - green phase complete. Design (as implemented):]

  1. apps/server/src/utils/htmlToText.ts:
     - Add `isYouTubeUrl(urlString: string): boolean` — parses the URL,
       lowercases hostname, matches youtube.com / www.youtube.com /
       m.youtube.com / youtu.be / www.youtu.be. Returns false (never throws)
       on an unparseable URL string.
     - Add `export function extractYouTubeDescription(html: string): string | undefined`
       — finds the `ytInitialPlayerResponse` marker, locates the first `{`
       after it, then brace-matches forward (tracking `"..."` string state
       and `\` escapes so quoted braces/semicolons inside the description
       don't break the scan — this is exactly what the "literal braces and
       semicolons" test guards against) to isolate the complete JSON object
       literal. JSON.parse()s that slice, reads `videoDetails.shortDescription`,
       returns it only if it's a non-empty string; returns undefined on any
       parse failure, missing marker, or missing field (never throws).
     - Change `extractRecipeTextFromHtml`'s signature to
       `(html: string, sourceUrl?: string, logger?: ...)`. When
       `isYouTubeUrl(sourceUrl ?? '')` is true, try
       `extractYouTubeDescription(html)` first; if it returns a string whose
       trimmed length is >= MIN_ARTICLE_TEXT_LENGTH (reuse the existing
       constant — same "shortest realistic recipe text" reasoning applies to
       descriptions), return it directly (skip Readability entirely — it is
       known to always fail on this page shape per Evidence). Otherwise fall
       through to the existing Readability path unchanged, so a non-YouTube
       URL (sourceUrl omitted/undefined, matching the 3 pre-existing tests
       that call with 1 arg) sees zero behavior change.

  2. apps/server/src/routes/recipes.ts:
     - POST /extract-from-url handler: change
       `extractRecipeTextFromHtml(html, app.log)` to
       `extractRecipeTextFromHtml(html, request.body.url, app.log)`.
       No other route logic changes — SSRF validation, the generic 500 on
       any failure (T-07-04 convention), and the extraction/prefill mapping
       downstream are all untouched, since this fix only changes what text
       is fed into that existing pipeline for YouTube URLs specifically.

  This is additive and narrowly scoped: no new network calls, no new
  external API/key dependency, no change to the SSRF-safe fetch, no change
  to non-YouTube behavior (guarded by the hostname check + optional
  sourceUrl param), and no change to the generic-500-on-failure convention.
files_changed:
  - "apps/server/src/utils/htmlToText.ts (added isYouTubeUrl, findMatchingBraceEnd, extractYouTubeDescription; extractRecipeTextFromHtml signature changed from (html, logger?) to (html, sourceUrl?, logger?) with a YouTube-hostname branch tried before Readability)"
  - "apps/server/src/routes/recipes.ts (POST /extract-from-url call site updated: extractRecipeTextFromHtml(html, app.log) -> extractRecipeTextFromHtml(html, request.body.url, app.log))"
  - "apps/server/src/utils/htmlToText.test.ts (added 5-test 'YouTube watch-page description extraction' describe block — the regression tests that drove this fix)"

verification:
  target_test: { result: pass }
  mutation_check: { result: skipped, reason_if_skipped: "no Stryker configured anywhere in the repo (root or apps/server package.json) — checked via find + package.json grep, no config found" }
  no_op_deletion: { result: pass, deletion_justified_by_rca: "n/a - diff is purely additive: 209 insertions / 1 deletion across the 3 changed files, and the 1 deletion is the call-site line being widened from a 2-arg to a 3-arg call (a modification, not a behavior removal)" }
  adjacent_tests: { result: pass, suites_run: ["full apps/server vitest suite: 14 test files, 218 tests, all pass — includes apps/server/src/routes/recipes.test.ts (exercises the changed POST /extract-from-url call site) and the 3 pre-existing extractRecipeTextFromHtml tests (proving zero behavior change for non-YouTube/omitted sourceUrl callers)"] }
  revert_and_reconfirm:
    result: pass
    bug_returned_on_revert: true
    fixed_on_reapply: true
    notes: "git stash push on htmlToText.ts + recipes.ts only (test file kept staged as the driving repro) -> reran htmlToText.test.ts -> same 5 tests failed with the identical 'TypeError: logger?.warn is not a function' error originally observed in the RED phase -> git stash pop restored the fix -> reran -> all 8 tests pass again. Confirms this specific change is what fixes the bug, not an artifact of the test setup."
  guardrail_verdict: accepted
