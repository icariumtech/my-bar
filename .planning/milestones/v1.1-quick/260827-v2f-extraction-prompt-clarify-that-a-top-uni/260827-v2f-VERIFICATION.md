---
phase: quick/260827-v2f-extraction-prompt-clarify-that-a-top-uni
verified: 2026-08-27T22:30:00Z
status: passed
score: 4/4 must-haves verified
behavior_unverified: 0
overrides_applied: 0
---

# Quick Task: Extraction prompt clarify top-unit confidence Verification Report

**Task Goal:** Extraction prompt: clarify that a 'top' unit line isn't inherently low-confidence just because it has no discrete measured quantity
**Verified:** 2026-08-27T22:30:00Z
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Claude's extraction prompt explicitly tells the model that using unit 'top' is not by itself a reason to lower confidence | ✓ VERIFIED | `apps/server/src/routes/recipes.ts` lines 81-85: `'Using unit "top" is not by itself a reason to lower an ingredient\'s confidence score: ...'` — read directly from source. |
| 2 | The prompt clarifies confidence reflects certainty about WHICH ingredient is named, not whether the line has a discrete measured quantity | ✓ VERIFIED | Same span, lines 82-83: `'per-ingredient confidence should reflect how certain you are about WHICH ingredient is named, not whether the line has a discrete measured quantity.'` |
| 3 | A "top" line naming an unambiguous, clearly-named ingredient gets the same confidence treatment as any other clearly-named ingredient (prompt-level fix for live "Top Lychee Foam" bug) | ✓ VERIFIED | Lines 83-85: `'A "top" line naming an unambiguous, clearly-identified ingredient should receive the same confidence as any other clearly-named ingredient.'` This is a prompt-guidance fix (not schema-enforced); actual Claude behavior on a live extraction is inherently non-deterministic and cannot be verified by static code reading — matches the plan's own threat-model disposition (T-quick-260827-v2f-01, accepted, "prompt-guidance only"). No claim of a runtime/behavioral guarantee is made by the plan itself, so this is fully verified at the level the plan specifies. |
| 4 | `unitIsInexactMapping` logic, the base-spirit denylist, and every other part of the prompt/mapping logic are byte-for-byte unchanged | ✓ VERIFIED | `git show 8628996 -- apps/server/src/routes/recipes.ts` shows a diff of exactly 6 insertions / 1 deletion, confined to the confidence-scoring paragraph (replacing one trailing `\n\n` with the new sentences + `\n\n`). Direct read of lines 90-112 (compound-ingredient paragraph, base-spirit denylist paragraph, unit-mapping/`unitIsInexactMapping`/"top" paragraph, multi-recipe paragraph) confirms no other text was touched. |

**Score:** 4/4 truths verified (0 present, behavior-unverified)

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `apps/server/src/routes/recipes.ts` | `buildRecipeExtractionPrompt`'s confidence-scoring paragraph gains one new sentence group | ✓ VERIFIED | Confirmed present at lines 81-85, correctly scoped to only the confidence paragraph. |
| `apps/server/src/routes/recipes.test.ts` | New test asserting the prompt text contains the new guidance | ✓ VERIFIED | Test at lines 46-54 (`'clarifies that using unit "top" is not by itself a reason to lower confidence (quick 260827-v2f)'`) asserts three substrings that exactly match the production text verbatim (checked by direct comparison). |

### Key Link Verification

| From | To | Via | Status | Details |
|------|-----|-----|--------|---------|
| `buildRecipeExtractionPrompt`'s confidence paragraph | Claude's self-reported per-ingredient `confidence` | Prompt text sent as part of `output_config`/message content | ✓ WIRED (prompt-level) | `buildRecipeExtractionPrompt` is the sole prompt-construction function used at the Claude call site (unchanged call site, not touched by this plan); new guidance text is part of the same string returned to callers. Runtime effect on Claude's actual scoring is outside static verification scope, consistent with plan's own threat-model note that this is prompt-guidance only, not schema-enforced. |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| New prompt-content test passes | `pnpm --filter @my-bar/server test -- recipes.test.ts` | `Test Files 14 passed (14)`, `Tests 241 passed (241)` | ✓ PASS |
| No regression in confidence/unit-mapping/base-spirit tests | Same run (includes `isBaseSpiritTerm` and prior "top"/tsp/tbsp tests) | All passed within the 241 | ✓ PASS |

Note: SUMMARY.md reported 2 pre-existing failures in `staticBundleFreshness.test.ts` (environment artifact, unrelated dist build). Re-running the full `recipes.test.ts`-targeted suite here shows all 14 test files passing (241/241) — that environment issue is not present in this verification run, and in any case `staticBundleFreshness.test.ts` is unrelated to this plan's file scope.

### Anti-Patterns Found

None. Scanned the modified span (`recipes.ts` lines 69-124) for TBD/FIXME/XXX/TODO/HACK/PLACEHOLDER markers, empty implementations, and hardcoded stub data — none found. The change is prose-only prompt text, not executable logic.

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|------------|-------------|--------|----------|
| RECIPE-AI-05 | 260827-v2f-PLAN.md | Confidence-scoring guidance for AI extraction | ✓ SATISFIED | New guidance sentence added and tested. |
| RECIPE-AI-02 | 260827-v2f-PLAN.md | Per-field/per-ingredient confidence self-reporting | ✓ SATISFIED | Existing confidence mechanism unchanged; guidance clarifies its correct application to "top" lines. |
| RECIPE-AI-03 | 260827-v2f-PLAN.md | Extraction prompt construction | ✓ SATISFIED | `buildRecipeExtractionPrompt` correctly extended. |

### Human Verification Required

None required for this quick task's scope. The plan's own verification section notes a manual re-extraction check ("re-run extraction on a recipe containing a 'top'-style line ... confirm no longer flagged low-confidence") as optional follow-up manual verification of live model behavior — this is inherently non-deterministic LLM behavior that cannot be guaranteed by static prompt text, and the plan's threat model already accepts this risk (T-quick-260827-v2f-01, cosmetic-only impact, owner reviews all extractions before save). No must-have in the plan requires a live Claude API call to close verification.

### Gaps Summary

No gaps found. The diff is precisely scoped: a single sentence group appended to the end of the confidence-scoring paragraph in `buildRecipeExtractionPrompt`, with a matching content-assertion test, and zero changes to `unitIsInexactMapping` logic, the base-spirit denylist, or any other prompt paragraph. Full `recipes.test.ts` suite (241/241 tests, 14/14 files) passes.

---

*Verified: 2026-08-27T22:30:00Z*
*Verifier: Claude (gsd-verifier)*
