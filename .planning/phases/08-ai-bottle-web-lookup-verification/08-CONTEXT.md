# Phase 8: AI Bottle Web Lookup & Verification - Context

**Gathered:** 2026-08-23
**Status:** Ready for planning

<domain>
## Phase Boundary

Extends Phase 6's bottle-recognition pipeline (Claude Vision, pure label-parsing today) with a web lookup step that cross-checks and enriches what's read off the label. Claude uses its own web-search tool during the same recognition call to: (1) verify/correct label-read fields against real product info, (2) fetch an official product photo. When the web lookup disagrees with the label read, the add-ingredient form shows both values side by side and the owner picks — never a silent override. A visible badge tells the owner whether a result was cross-checked online or is label-only. The combined `note` field from Phase 6 splits into four separate optional fields (ABV, Volume/Size, Tasting Notes, and a generic personal Notes field) across both the manual and AI-prefilled Add/Edit Ingredient forms, since per-field side-by-side comparison needs structured fields rather than one blob. Fetched product photos are stored on the ingredient record (background-blur/processed) — unlike the owner's own scan snapshot, which Phase 6 already established is never stored. Includes a backfill mechanism to retroactively run lookup + photo fetch over already-inventoried ingredients, not just newly-scanned ones. Must degrade gracefully to today's label-only behavior when the lookup finds nothing — never blocks the existing flow.

Does not cover: exact backfill trigger mechanics (manual vs automatic), exact photo storage implementation, or the precise web-search prompt/tool-call structure — left to research/planning.

</domain>

<decisions>
## Implementation Decisions

### Verification Behavior
- **D-01:** When the web lookup disagrees with the label-read value, the add-ingredient form shows both values side by side (per field) and the owner picks which to keep — never a silent override of the label read. — **Reversibility:** reversible — UI-only choice, no schema commitment beyond the field split (D-08) already needed for other reasons.
- **D-02:** Lookup happens via Claude's own web-search tool used inside the same `messages.parse()` Vision call from Phase 6 — not a separate lookup service or second network hop. — **Reversibility:** costly — switching to a separate service later touches the request shape and reconciliation logic, though no data migration is involved.
- **D-03:** When the lookup finds nothing, the flow degrades gracefully to today's label-only behavior — this was the roadmap seed's explicit constraint and is confirmed as a hard requirement, not optional polish.

### Product Photo Fold-In
- **D-04:** Phase 6's deferred idea — fetch an official product photo via web search — folds into this phase rather than staying separate. One lookup mechanism returns both verification data and a product-photo reference in the same pass.
- **D-05:** Background-blur/processing is applied to fetched product photos before attaching to the ingredient record, per Phase 6's original deferred vision (not left for later polish).
- **D-06:** Fetched product photos ARE stored/persisted on the ingredient record. This is distinct from Phase 6's "never store the owner's own snapshot" rule, which still applies unchanged to the photo taken during scanning — only the web-fetched official photo is new stored data. — **Reversibility:** one-way — introduces new persisted photo data on the ingredients table; undoing this needs a schema/storage migration plus content cleanup, unlike Phase 6's in-memory-only scan photo.
- **D-07:** Backfill is in scope: Phase 8 also provides a pass over already-inventoried ingredients to retroactively look up verification data and photos for them, not just newly-scanned bottles going forward (this was Phase 6's deferred backfill requirement, now folded in since it's tied to the same photo-fetch mechanism).

### Field Structure
- **D-08:** Phase 6's combined `note` field (volume + ABV + tasting notes concatenated into one string via `formatNote()`) splits into four separate, optional fields: **ABV**, **Volume/Size**, **Tasting Notes**, and a generic personal **Notes** field. The generic Notes field is explicitly for the owner's own annotations (e.g. "found at [store]") — distinct purpose from AI-extracted Tasting Notes, not another AI output target. — **Reversibility:** one-way — requires an `ingredients` table migration and replaces Phase 6's existing `formatNote()`/single-`note`-field contract.
- **D-09:** The field split applies to both the manual Add Ingredient form and the AI-scan-prefilled form — these are one shared form per Phase 6's context (`AddEditIngredientView.tsx`), not a second variant.

### Visibility
- **D-10:** The add-ingredient form shows a visible source indicator (e.g. "Verified online" vs "Label only") near Phase 6's existing low-confidence warning banner, so the owner can tell when a result was cross-checked online versus pure label guesswork.

### Milestone
- **D-11:** Phase 8 is pulled into the active v1.1 milestone now, alongside Phases 5-7, rather than staying a seed for a later milestone.

### Claude's Discretion
- Exact interaction design for "side-by-side value, owner picks" per differing field — component-level design left to research/UI planning, following Phase 6's existing `Alert`/banner conventions.
- Backfill trigger mechanism — manual button, batch job, or automatic pass — left to planner.
- Storage mechanics for the fetched product photo (file on disk vs URL reference vs blob column) — left to research/planner, consistent with the project's existing "no reverse proxy, single Fastify process" constraint.
- Exact prompt/tool-call structure for invoking Claude's web-search tool and reconciling its output against the label read — left to research.
- Whether server-side category fuzzy-matching (Phase 6's D-09) needs any adjustment now that a web-verified category name is a second candidate value — planner's call.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements & roadmap
- `.planning/ROADMAP.md` §"Phase 8: AI Bottle Web Lookup & Verification" — original seed notes and motivating question
- `.planning/REQUIREMENTS.md` — **no Phase 8 requirements exist yet** (BOTTLE-01..05 cover Phase 6 only). New REQ-IDs are needed for: web-lookup verification behavior, product-photo fetch/storage, the field split (ABV/Volume/Tasting Notes/Notes), and backfill — flag this gap explicitly for requirements-drafting or a `/gsd-spec-phase 8` pass before/during planning.

### Prior phase decisions (carried forward)
- `.planning/phases/06-ai-bottle-photo-recognition/06-CONTEXT.md` — full Phase 6 decision set (D-01 through D-12); this phase's `<deferred>` section (product photo + backfill) is now folded into Phase 8 per D-04/D-07 above. Category resolution (D-09/D-10 in that file) and the "never store owner's scan photo" rule (D-05 there) remain unchanged and still apply.
- `.claude/CLAUDE.md` §"Technology Stack" — `@anthropic-ai/sdk` version (0.116.x), Zod for structured-output schemas via `messages.parse()`
- `.claude/CLAUDE.md` §"What NOT to Use" — no `temperature`/`top_p`/`top_k` on current-gen Claude models; no assistant-message prefill for JSON; use `client.messages.parse()` + Zod
- `.claude/CLAUDE.md` §"What NOT to Use" — never store `ANTHROPIC_API_KEY` client-side

No project-specific ADRs exist yet for this milestone beyond the above.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/server/src/routes/bottles.ts` — existing `POST /api/bottles/recognize` endpoint (Phase 6). `buildExtractionPrompt()`, `findCategoryMatch()`, `sanitizeCategoryName()`, and `formatNote()` all live here; `formatNote()` specifically will be replaced/restructured per D-08 (it currently concatenates volume/abv/notes into one bounded string).
- `packages/shared/src/bottle.ts` — `bottleRecognitionExtraction`, `recognizeBottleInput`/`recognizeBottleOutput` Zod schemas. Will need new fields: separate abv/volume/tastingNotes outputs, a photo reference, and per-field source/confidence indicators for the side-by-side comparison (D-01).
- `apps/barback/src/components/views/AddEditIngredientView.tsx` — shared add/edit ingredient form (antd `Form.useForm`), currently exactly 3 fields (name, categoryId, note). Both the field split (D-08/D-09) and the source-visibility badge (D-10) land here.
- `apps/server/src/db/schema.ts` — `ingredients` table; will need new columns (abv, volume, tastingNotes, notes, and a photo reference) — a migration, following whatever pattern `drizzle-kit` migrations already use in this repo.

### Established Patterns
- Fastify route convention (`FastifyPluginAsync<Options>` with a `db?`/client injection point for tests) — the same pattern `bottles.ts` already follows should extend to any lookup/backfill endpoint.
- `packages/shared/src` Zod convention: one schema per input/output shape, decisions commented inline with `D-NN` IDs — new schemas for the split fields and photo reference should follow this.
- Category resolution is server-side, exact case-insensitive match against the live `categories` table (Phase 6 D-09) — web-verified category names become a second candidate input to this same matching logic.

### Integration Points
- No web-search tool usage exists anywhere in the codebase yet — first integration of Claude's built-in web-search tool, alongside the existing Vision + structured-output pattern Phase 6 established.
- No photo storage/serving exists yet — Phase 6 explicitly never persists photos; this phase introduces the first persisted-photo path (the fetched product photo only, not the owner's scan).
- `formatNote()` in `bottles.ts` is a direct dependency of the field split (D-08) — replacing it is a required, not optional, part of implementing this phase.

</code_context>

<specifics>
## Specific Ideas

- Example given during discussion: label reads "Woodford" but web lookup confirms the full product name "Woodford Reserve Double Oaked" — illustrates the kind of disagreement the side-by-side UI (D-01) needs to handle.
- The generic Notes field is explicitly framed as personal/owner annotation space (e.g. "where I first found this ingredient") — not another AI-extraction target, and should read to the owner as clearly separate from Tasting Notes.

</specifics>

<deferred>
## Deferred Ideas

None — this discussion folded in both of Phase 6's previously-deferred ideas (product photo fetch, backfill) rather than deferring anything further.

### Reviewed Todos (not folded)
None — no pending todos matched this phase (`todo_count: 0`).

</deferred>

---

*Phase: 8-AI Bottle Web Lookup & Verification*
*Context gathered: 2026-08-23*
