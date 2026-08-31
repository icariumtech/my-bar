# Phase 8: AI Bottle Web Lookup & Verification - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-08-23
**Phase:** 08-ai-bottle-web-lookup-verification
**Areas discussed:** Verification behavior, Product-photo fold-in, Visibility to owner, Milestone assignment, Lookup mechanism, Photo processing, Backfill, Photo storage, Field structure (ABV/Volume/Tasting Notes/Notes split)

---

## What verification changes for the owner

| Option | Description | Selected |
|--------|-------------|----------|
| Backup/confidence signal only | Web lookup only boosts confidence or fills blank fields; never overrides the label read | |
| Can correct disagreements | Web lookup can silently override the label read when they disagree | |
| Show both, owner picks | Form shows label-read and web-found value side by side when they differ; owner picks | ✓ |

**User's choice:** Show both, owner picks
**Notes:** Illustrated with a "Woodford" (label) vs "Woodford Reserve Double Oaked" (web) example.

---

## Fold in product-photo fetch, or keep separate?

| Option | Description | Selected |
|--------|-------------|----------|
| Text verification only, photo stays deferred | Phase 8 stays scoped to text fields; photo fetch remains a separate future phase | |
| Fold photo fetch into this phase | One lookup mechanism returns verification data + a product photo URL together | ✓ |

**User's choice:** Fold photo fetch into this phase

---

## Visibility to the owner

| Option | Description | Selected |
|--------|-------------|----------|
| Invisible — just better data | Same form/banner as Phase 6; owner can't tell label-only from label+web | |
| Visible source badge | "Verified online" vs "Label only" shown near the confidence banner | ✓ |

**User's choice:** Visible source badge

---

## Milestone assignment & urgency

| Option | Description | Selected |
|--------|-------------|----------|
| Pull into v1.1 now | Becomes part of the current milestone | ✓ |
| Leave seeded for later | Stays a recorded future idea, no v1.1 commitment | |

**User's choice:** Pull into v1.1 now

---

## Lookup mechanism

| Option | Description | Selected |
|--------|-------------|----------|
| Claude's own web-search tool | Built-in web_search tool inside the same messages.parse() Vision call | ✓ |
| Separate lookup step/service | A distinct second call/service, results fed back for reconciliation | |

**User's choice:** Claude's own web-search tool (recommended option)

---

## Photo processing (blur)

| Option | Description | Selected |
|--------|-------------|----------|
| Yes, keep blur/processing | Fetched photos get background-blur/processing before attaching | ✓ |
| No, raw photo is fine for now | Fetch and attach as-is, skip processing | |

**User's choice:** Yes, keep blur/processing

---

## Backfill over existing ingredients

| Option | Description | Selected |
|--------|-------------|----------|
| Yes, include backfill | Phase 8 also provides a pass over existing ingredients | ✓ |
| No, forward-only for now | Only applies to newly-scanned bottles | |

**User's choice:** Yes, include backfill

---

## Photo storage

| Option | Description | Selected |
|--------|-------------|----------|
| Yes — store the fetched product photo | Persisted on the ingredient record, unlike the owner's own scan snapshot | ✓ |
| Not yet — defer storage mechanics | Keep to text verification + URL only | |

**User's choice:** Yes — store the fetched product photo

---

## Field structure (user-initiated, not from the original gray-area list)

The user requested breaking Phase 6's combined `note` field into separate fields: ABV, Tasting Notes, and a generic personal Notes field (all optional) — motivated by wanting a place for personal annotations (e.g. where an ingredient was first found), distinct from AI-extracted tasting notes.

Follow-up questions and answers:

| Question | Options | Selected |
|----------|---------|----------|
| Does the split apply to the manual Add Ingredient form too, or only the AI-scan form? | Both forms (recommended) / AI-scan flow only | Both forms |
| Where does volume/size fit? | Volume becomes its own field too / Volume stays folded into generic Notes | Volume becomes its own field too |

**Result:** Four separate optional fields — ABV, Volume/Size, Tasting Notes, generic Notes — across both forms.

---

## Claude's Discretion

- Exact interaction design for "side-by-side value, owner picks" UI per differing field.
- Backfill trigger mechanism (manual button vs batch job vs automatic).
- Storage mechanics for the fetched product photo (file vs URL vs blob).
- Exact prompt/tool-call structure for Claude's web-search tool use and reconciliation logic.
- Whether category fuzzy-matching needs adjustment now that a web-verified category name is a second candidate.

## Deferred Ideas

None — this discussion folded in Phase 6's previously-deferred ideas (product photo, backfill) rather than deferring anything new.
