---
audit_acknowledged:
  milestone: v1.1
  at: 2026-08-31
  status: unknown
---

# GSD Debug Knowledge Base

Resolved debug sessions. Used by `gsd-debugger` to surface known-pattern hypotheses at the start of new investigations.

---

## youtube-url-import-fails — YouTube URL import fails because Readability finds no article text on YouTube's hydrated watch pages

- **Date:** 2026-08-26
- **Error patterns:** generic extraction-failed toast, Import from URL, recipe_no_article_found, "Readability found no article content", youtube.com, youtu.be, video description, structured-extraction failure, 500 on POST /extract-from-url
- **Root cause(s):** apps/server/src/utils/htmlToText.ts's extractRecipeTextFromHtml() extracts recipe text exclusively via @mozilla/readability's DOM text-density heuristic; YouTube watch pages' server-rendered HTML (no JS execution, per the SSRF-safe fetch) contains no article-shaped visible text — only nav/player chrome — so Readability returns undefined for every YouTube URL regardless of whether the video description contains a full recipe. 100%-reproducing code gap (single extraction strategy, no source-aware branching), not an SSRF/network/auth issue.
- **Fix:** Added isYouTubeUrl() hostname check + extractYouTubeDescription() to apps/server/src/utils/htmlToText.ts, which locates the `ytInitialPlayerResponse` script-embedded JSON blob already present in the fetched HTML (brace-matching with string/escape tracking to handle literal braces/semicolons in the description), JSON.parses it, and reads `videoDetails.shortDescription`. extractRecipeTextFromHtml() now takes an optional `sourceUrl` param and tries this YouTube-specific path first (skipping Readability) when the URL is a YouTube hostname and the description meets the minimum article-text length; otherwise falls through to the unchanged Readability path. No new network call, no new external API/key. Route (POST /extract-from-url in apps/server/src/routes/recipes.ts) updated to pass request.body.url through.
- **Files changed:** apps/server/src/utils/htmlToText.ts, apps/server/src/routes/recipes.ts, apps/server/src/utils/htmlToText.test.ts
- **Why not caught:** No gate existed for this class. The Phase 7 test suite for htmlToText.ts only exercised the Readability path against blog/article-shaped HTML fixtures; there was no test fixture or assertion for a JS-hydrated SPA page shape (recipe content embedded as JSON rather than server-rendered visible text), so the gap shipped undetected through tests, type-check, lint, and code review.
- **Recurrence guard:** Regression test — apps/server/src/utils/htmlToText.test.ts, describe block "YouTube watch-page description extraction" (5 tests: youtube.com watch URL, youtu.be shortened URL, description with literal braces/semicolons, too-short description rejected, non-YouTube URLs unaffected). Also serves as a KB pattern: if a future source (e.g. Instagram, TikTok, other JS-hydrated content platforms) hits the same "Readability finds no article text" failure mode, the fix shape here (locate the platform's known embedded-JSON hydration payload in the already-fetched HTML and parse the relevant field directly, before falling back to Readability) is the template to reapply.

---
