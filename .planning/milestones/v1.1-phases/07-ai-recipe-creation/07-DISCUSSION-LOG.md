# Phase 7: AI Recipe Creation - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-08-25
**Phase:** 7-AI Recipe Creation
**Areas discussed:** Entry point & flow, Ingredient/glassware resolution, Confidence & partial extraction, Source scope

---

## Entry point & flow

| Option | Description | Selected |
|--------|-------------|----------|
| One Add Recipe screen, 3 tabs/methods | Manual / URL / Photo are options at the top of a single Add Recipe entry point — owner picks a method first, then proceeds to the (possibly prefilled) form | ✓ |
| Separate parallel buttons | Mirrors Phase 6's "Scan Bottle" pattern exactly — distinct Add Recipe / Import from URL / Scan Recipe Photo buttons beside each other | |
| You decide | Claude picks based on what fits the existing screen layout | |

**User's choice:** One Add Recipe screen, 3 tabs/methods (refined further below)

| Option | Description | Selected |
|--------|-------------|----------|
| Method-select step, then input, then prefilled form | Tap "URL" → URL text box + submit → loading → land on prefilled recipe form (mirrors Phase 6's photo-preview-then-form flow) | |
| Manual is the default form; URL/photo are buttons on it | The Add Recipe form opens empty (manual) with an "Import from URL" / "Scan Photo" action at the top — using either fills the same form in place | ✓ |

**User's choice:** Manual is the default form; URL/photo are buttons on it. No separate method-selection step or intermediate screen — actions fill the existing form in place.
**Notes:** This is a deliberate departure from Phase 6's parallel-button pattern (Scan Bottle sat beside Add Ingredient as a distinct entry point). For recipes, the single form with in-form import actions was preferred.

---

## Ingredient/glassware resolution

| Option | Description | Selected |
|--------|-------------|----------|
| Same as bottles: suggest, never auto-create | Line prefills with extracted name/quantity/unit but categoryId left unset; CategoryPicker's search box prefilled with the guess for owner approval — mirrors Phase 6's D-10 pattern, applied per ingredient line | ✓ |
| Auto-create unmatched categories | Faster but repeats the exact failure mode Phase 6 hit twice in production and reverted | |

**User's choice:** Same as bottles: suggest, never auto-create.

| Option | Description | Selected |
|--------|-------------|----------|
| Best-effort map + flag for review | Claude maps to the closest valid unit and the line is still prefilled but flagged as inexact | ✓ |
| Leave quantity/unit blank on mismatch | If Claude can't confidently map, leave empty rather than guess wrong | |
| You decide | Claude picks based on what keeps review simplest | |

**User's choice:** Best-effort map + flag for review.

| Option | Description | Selected |
|--------|-------------|----------|
| Same suggest pattern as categories | Prefill GlasswarePicker's search text with the guess, owner approves/picks | |
| Leave blank on no-match | Since glasswareId is optional and lower-stakes, just leave unset | ✓ |

**User's choice:** Leave blank on no-match.
**Notes:** Category resolution is high-stakes (drives makeable-status logic); glassware is cosmetic/optional, so a lighter-touch behavior was accepted.

---

## Confidence & partial extraction

| Option | Description | Selected |
|--------|-------------|----------|
| One overall confidence banner | Mirrors Phase 6 bottles exactly — single dismissible banner if overall confidence is low | |
| Per-field flags | Each extracted field/line Claude is unsure about gets its own visual flag, rather than one blanket banner | ✓ |

**User's choice:** Per-field flags.
**Notes:** Explicit departure from Phase 6's single-banner approach because a recipe has many independently-fallible fields (name, each ingredient line, method, glassware, garnish) — the owner doesn't want to re-verify a whole recipe over one shaky ingredient line.

| Option | Description | Selected |
|--------|-------------|----------|
| Same as bottles: dismissible error, empty form | Explanatory message, whatever fields could be filled, land on the same manual form, no lost progress | |
| You decide | Claude follows the already-established Phase 6 pattern | ✓ |

**User's choice:** You decide (Claude follows Phase 6 D-04's established fallback pattern).

---

## Source scope

| Option | Description | Selected |
|--------|-------------|----------|
| Extract just the first/primary recipe | Claude picks the most prominent single recipe on the page/photo and ignores the rest | ✓ |
| Reject with a clear message | Decline extraction if multiple distinct recipes are detected, ask owner to narrow the source | |
| You decide | Claude picks whichever is simpler to implement | |

**User's choice:** Extract just the first/primary recipe.

| Option | Description | Selected |
|--------|-------------|----------|
| Best-effort — lower bar is fine | Handwritten cards can fail more often / need more correction; existing low-confidence flagging is the safety net | ✓ |
| Should work about as well as printed | Owner cares about handwritten family recipe cards specifically — worth extra testing/prompting effort | |

**User's choice:** Best-effort — lower bar is fine.

---

## Claude's Discretion

- Total-extraction-failure UX details (follows Phase 6 D-04's established pattern: dismissible error, whatever could be filled, no lost progress).
- Exact SSRF-safe URL-fetch implementation approach.
- Whether Claude's built-in web-fetch/browsing tool is used for the URL path vs. a manual server-side HTTP fetch + HTML-to-text extraction.
- Exact visual treatment of per-field confidence flags on the recipe form.

## Deferred Ideas

None — discussion stayed within phase scope. No pending todos matched this phase.
