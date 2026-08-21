# Phase 6: AI Bottle Photo Recognition - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-08-20
**Phase:** 6-AI Bottle Photo Recognition
**Areas discussed:** Photo capture entry point, Vision extraction scope & confidence, Category resolution, HEIC conversion & upload mechanism

---

## Photo Capture Entry Point

| Option | Description | Selected |
|--------|-------------|----------|
| New top field: photo capture | Photo control as first field in existing 3-field form | |
| Separate 'Scan Bottle' launcher | Distinct button opens camera-first flow, lands on prefilled form | ✓ |
| You decide | Claude picks based on existing nav patterns | |

**User's choice:** Separate 'Scan Bottle' launcher

| Option | Description | Selected |
|--------|-------------|----------|
| Camera + photo library | Standard file input, browser offers both | ✓ |
| Camera only | Force live capture, no library picker | |

**User's choice:** Camera + photo library

| Option | Description | Selected |
|--------|-------------|----------|
| Ingredient list screen, beside existing Add button | New icon-only button next to existing Add Ingredient | ✓ |
| Inside the manual Add Ingredient form, as a top action | Single entry point, button inside the form | |

**User's choice:** Ingredient list screen, beside existing Add button

| Option | Description | Selected |
|--------|-------------|----------|
| Inline loading state, then land on prefilled form | Spinner then prefilled form; failure shows same form + note, no lost progress | ✓ |
| You decide | Claude designs loading/error states | |

**User's choice:** Inline loading state, then land on prefilled form

| Option | Description | Selected |
|--------|-------------|----------|
| Preview + confirm before sending | Full-screen preview with Use/Retake before API call | ✓ |
| Submit immediately on selection | No preview, submits straight to endpoint | |

**User's choice:** Preview + confirm before sending

| Option | Description | Selected |
|--------|-------------|----------|
| Confirmed — in-memory only, discarded after response | Matches REQUIREMENTS.md out-of-scope note | ✓ |
| Other / reconsider | — | |

**User's choice:** Confirmed — in-memory only, discarded after response

**Notes:** No scope creep in this area; all answers confirmed cleanly.

---

## Vision Extraction Scope & Confidence

| Option | Description | Selected |
|--------|-------------|----------|
| Name + category only, feed into note as free text | Minimal extraction | |
| Name + category + structured extras (size/ABV) as suggested note content | Broader extraction | ✓ |
| You decide | Claude designs schema | |

**User's choice:** Name + category + structured extras (size/ABV)

| Option | Description | Selected |
|--------|-------------|----------|
| Claude self-reports a confidence signal | Zod schema includes confidence field | ✓ |
| Treat any successful parse as usable | No confidence field, rely on mandatory review | |

**User's choice:** Claude self-reports a confidence signal

| Option | Description | Selected |
|--------|-------------|----------|
| Prefill best guess + warning banner | Fill form, show dismissible low-confidence warning | ✓ |
| Leave form empty + explanation message | Blank form, explanatory message | |

**User's choice:** Prefill best guess + warning banner

**Notes:** User raised two scope-creep items mid-area:
1. Wanted tasting notes added as an extraction target — accepted into scope (D-06), no conflict with existing requirements.
2. Wanted an optional ingredient photo, initially described as "Claude finding a good clear photo of the bottle and blur the background." This directly conflicted with REQUIREMENTS.md's existing "no photo storage" out-of-scope line (confirmed moments earlier in this same discussion). Flagged the conflict; user chose to defer rather than expand Phase 6 scope. Follow-up clarified the intent was a web search for an official product photo (not the owner's own snapshot) — this is image search/retrieval, a different capability from Vision extraction. Deferred to a future phase, with an explicit backfill requirement noted (must cover existing ingredients, not just newly-scanned ones) for whenever that phase is built.

---

## Category Resolution

| Option | Description | Selected |
|--------|-------------|----------|
| Client-side, reuse CategoryPicker as-is | Endpoint returns raw string, client feeds into existing picker | |
| Server-side resolution | Endpoint queries categories table, fuzzy-matches, returns categoryId or raw name | ✓ |

**User's choice:** Server-side resolution

| Option | Description | Selected |
|--------|-------------|----------|
| Return raw name, client shows inline-create in CategoryPicker | No match → client offers manual inline-create, no auto-write | |
| Server auto-creates the new category | No match → server creates new category row immediately | ✓ |

**User's choice:** Server auto-creates the new category

**Notes:** Flagged the tradeoff explicitly (risk of typo-drift/duplicate categories with no owner confirmation gate) before the user confirmed this choice — recorded as a `costly`-reversibility decision (D-10) in CONTEXT.md.

---

## HEIC Conversion & Upload Mechanism

| Option | Description | Selected |
|--------|-------------|----------|
| multipart/form-data via @fastify/multipart | Conventional binary upload pattern, new dependency | |
| Base64-encoded JSON body | No new server dep, fits existing Zod-everywhere convention | User deferred — Claude recommended this |

**User's choice:** "Whatever you recommend" → Claude recommended base64-encoded JSON body (D-11)

| Option | Description | Selected |
|--------|-------------|----------|
| Client-side with heic2any | Named library recommendation | |
| You decide | Claude picks approach during research | ✓ |

**User's choice:** You decide — left to research (D-12)

**Notes:** Both sub-decisions in this area were explicitly deferred to Claude's judgment; recorded as recommendations in CONTEXT.md rather than firm user decisions, flagged for research/planner confirmation.

---

## Claude's Discretion

- HEIC conversion library choice and EXIF-orientation-preservation approach (research to confirm iOS Safari reliability)
- Base64-vs-multipart upload mechanism (Claude recommended base64; not a firm user decision)
- Whether server-side category fuzzy-matching logic is extracted into a shared module reusable by `CategoryPicker`, or duplicated
- Visual/component design of loading state, photo preview screen, and low-confidence warning banner
- `ANTHROPIC_API_KEY` handling: fail-fast-at-boot vs. lazy-fail-on-first-request

## Deferred Ideas

- Optional ingredient photo sourced via web search for an official product photo (not the owner's own snapshot) with background-blur processing — a distinct image-search/editing capability, not Vision extraction. Deferred to a future phase.
- Backfill pass over existing ingredients to retroactively attach photos once the above feature ships — must be part of whichever future phase builds ingredient photos, not just the forward-going flow.
