# Phase 6: AI Bottle Photo Recognition - Context

**Gathered:** 2026-08-20
**Status:** Ready for planning

<domain>
## Phase Boundary

Owner photographs (or picks) a bottle photo from the Barback ingredient list screen; a server-side endpoint sends it to Claude Vision (Sonnet 5), which extracts identifying label details (name, category, size/ABV, tasting notes) via a Zod-validated structured output. Extracted data prefills the existing 3-field add-ingredient form (name, category, note) for mandatory review/edit before saving — Claude never auto-saves a result. Covers: a new "Scan Bottle" entry point, photo preview/confirm step, HEIC→JPEG client-side conversion, the recognition endpoint, and server-side category-name resolution against the live categories table. Does not cover: storing/retaining the bottle photo itself, or generating/fetching a product photo for the ingredient — both are deferred (see `<deferred>`).

</domain>

<decisions>
## Implementation Decisions

### Photo Capture Entry Point
- **D-01:** A separate "Scan Bottle" button sits beside the existing icon-only "Add Ingredient" button on the Barback ingredient list screen (same row, matching the Quick 260812-jz9 icon-button pattern) — two clear, parallel entry points: manual vs. AI-assisted. The existing manual Add Ingredient form is unchanged.
- **D-02:** Photo input accepts both camera capture and photo-library picking (standard `<input type="file" accept="image/*">` with a camera-capture hint) — no camera-only restriction.
- **D-03:** After taking/picking a photo, the owner sees a full-screen preview with "Use this photo" / "Retake" before it's sent to Claude Vision — catches an obviously bad photo before spending an API call.
- **D-04:** On submit, an inline loading state shows during the Claude Vision round-trip, then the owner lands directly on the (prefilled) add-ingredient form — same form used by manual entry. On failure, the same form opens with a dismissible explanatory message and whatever fields could be filled; form progress is never lost, satisfying BOTTLE-04.
- **D-05:** The uploaded photo is processed in-memory on the server only and is never written to disk or the database — matches REQUIREMENTS.md's existing "no photo storage" scope for this milestone.

### Vision Extraction Scope & Confidence
- **D-06:** Claude extracts: name, category (free-text guess), and other readable label details — specifically size/volume, ABV, and tasting notes — formatted as suggested text into the existing `note` field. No new form fields are added; the 3-field form (name/category/note) stays as-is.
- **D-07:** The Zod structured-output schema includes a confidence signal (self-reported by Claude) rather than treating any parse as automatically usable.
- **D-08:** On low confidence, the form still prefills with Claude's best guess, shown with a dismissible "Low confidence — please double-check these fields" warning banner — owner corrects rather than retypes from scratch.

### Category Resolution
- **D-09:** Category-name resolution happens **server-side**: the recognition endpoint queries the `categories` table and fuzzy/case-insensitive matches Claude's guessed category name, mirroring `CategoryPicker`'s existing client-side matching logic (server-side reimplementation, not a shared module — flag for research/planner to decide whether to extract a shared matcher or duplicate the logic).
- **D-10 (SUPERSEDED 2026-08-22 by quick task 260822-hf4):** ~~When no matching category exists, the server **auto-creates** a new category using Claude's guessed name and returns that new `categoryId` — no owner confirmation step before creation.~~ The accepted "costly reversibility" risk below materialized twice in production (bad category names auto-created with no confirmation). Revised behavior: when no exact match exists, the server does **not** auto-create anything — it returns `categoryId: null` plus `suggestedCategoryName` (the sanitized guess), and the client prefills the existing `CategoryPicker`'s uncommitted search text with that suggestion, so the owner explicitly edits-then-creates, approves-as-is via the existing inline "+ Add" action, or picks a different existing category — the same confirmation gate every other category-creation path in the app already has. See `.planning/quick/260822-hf4-replace-silent-auto-create-of-new-catego/` for the implementation. Original rationale, preserved for history: — **Reversibility:** costly — a wrong/malformed guess creates a real category row the owner must notice and manually clean up (rename/delete) later; there's no owner-facing confirmation gate before the write happens, unlike every other category-creation path in the app (which are always inline, explicit `+ Add "X"` taps).

### HEIC Conversion & Upload Mechanism
- **D-11 (recommended, not user-confirmed in detail):** Photo travels from browser to server as a base64-encoded string in a normal JSON POST body — no new server dependency (`@fastify/multipart`), fits the project's existing Zod-schema-everywhere convention, and bottle photos are small enough (a few hundred KB–2MB) that base64 overhead is a non-issue on a home LAN. User deferred this decision to Claude's recommendation.
- **D-12:** HEIC→JPEG conversion happens client-side, before upload, so the server only ever receives JPEG. Specific library choice (e.g. `heic2any`) and EXIF-orientation-preservation approach are left to research — user explicitly deferred this to Claude's judgment.

### Claude's Discretion
- Exact HEIC conversion library and EXIF-orientation handling approach (research to confirm reliability on iOS Safari specifically).
- Whether category fuzzy-matching logic (D-09) is extracted into a shared module reusable by `CategoryPicker`, or duplicated server-side — planner's call based on effort/reuse tradeoff.
- Visual/component-level design of the loading state, preview screen, and low-confidence warning banner — follow existing Barback conventions (`FullScreenHeader`, `Alert` usage in `RecipeForm`).
- `ANTHROPIC_API_KEY` handling: this is the first required (non-optional) secret env var in the app (existing precedent is only optional/defaulted vars like `DB_PATH`, `PORT`). Fail-fast-at-boot vs. lazy-fail-on-first-request is left to research/planner.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements & roadmap
- `.planning/REQUIREMENTS.md` §"AI Bottle Photo Recognition" — BOTTLE-01 through BOTTLE-05, locked acceptance criteria
- `.planning/REQUIREMENTS.md` §"Out of Scope" — "Storing/retaining bottle or recipe-source photos after processing" and "AI photo batch/bulk bottle import" rows, both directly relevant to this phase's boundary
- `.planning/ROADMAP.md` §"Phase 6: AI Bottle Photo Recognition" — goal, success criteria, and notes (Claude Sonnet 5 + Zod structured output via `messages.parse()`, key stays server-side, review-before-save is a hard requirement, HEIC→JPEG required)

### Tech stack / Claude API conventions (project-wide, not phase-specific)
- `.claude/CLAUDE.md` §"Technology Stack" — `@anthropic-ai/sdk` version (0.116.x), Zod for structured-output schemas via `messages.parse()`
- `.claude/CLAUDE.md` §"What NOT to Use" — do not set `temperature`/`top_p`/`top_k` on current-generation Claude models (400 error); do not use assistant-message prefill tricks for JSON (400 error); use `client.messages.parse()` + Zod instead
- `.claude/CLAUDE.md` §"What NOT to Use" — never store `ANTHROPIC_API_KEY` in frontend code; keep server-side only

### Prior phase decisions (carried forward)
- `.planning/phases/05-docker-containerization/05-CONTEXT.md` — env var handling precedent (`DB_PATH` read directly via `process.env` with a default, no config/validation module) — this phase's `ANTHROPIC_API_KEY` will be the first *required* env var, a departure from that precedent worth flagging explicitly during planning

No project-specific ADRs exist yet for this milestone beyond the above.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/barback/src/components/views/AddEditIngredientView.tsx` — full-screen add/edit ingredient form (antd `Form.useForm<IngredientInput>()`, `layout="vertical"`), exactly 3 fields (name, categoryId via `CategoryPicker`, note). This is the landing form both the manual and Scan Bottle flows share — Scan Bottle prefills it, does not replace it.
- `apps/barback/src/components/pickers/CategoryPicker.tsx` — existing fuzzy/case-insensitive category autocomplete with inline-create (`+ Add "X"`), fetches live categories via `useCategories()`. Server-side category resolution (D-09) should mirror this component's matching semantics even though it's reimplemented server-side.
- `apps/barback/src/api/useIngredients.ts` — `useCreateIngredient`/`useUpdateIngredient` hooks; the new recognition endpoint is additive, does not change these.
- Barback ingredient list screen — already has an icon-only "Add Ingredient" button beside the search bar (Quick 260812-jz9 pattern) — D-01's "Scan Bottle" button sits alongside it.

### Established Patterns
- Fastify route convention (`apps/server/src/routes/ingredients.ts`): `FastifyPluginAsync<Options>` with a `db?: typeof defaultDb` test-injection point; `app.withTypeProvider<ZodTypeProvider>().post(...)` with body/response schemas imported from `@my-bar/shared`, never restated inline; try/catch around DB writes mapping known errors to typed 4xx responses; `app.io?.emit(...)` (optional-chained) for real-time invalidation.
- `packages/shared/src` Zod convention: one `*Input` schema per POST body, decisions/threat-mitigations commented inline with `D-NN`/`T-NN-NN` IDs, PATCH schemas derived via `.partial()` rather than restated. The new Vision-response schema should follow this same decision-traceability convention.
- Categories are a DB table (`apps/server/src/db/schema.ts` — `categories` with unique `name`), owner-managed, not a hardcoded enum.

### Integration Points
- No file-upload plumbing (`multipart`, `FormData`, `@fastify/multipart`) exists anywhere in the repo today — this phase introduces the first upload path, client and server side.
- No `@anthropic-ai/sdk` usage exists anywhere yet — from-scratch integration, no stub to build on. This phase establishes the pattern Phase 7 (MCP-02, text/URL recipe extraction) will reuse.
- `process.env` is read directly in exactly 3 places today (`db/client.ts`, `index.ts` ×2), no config/validation module — `ANTHROPIC_API_KEY` will be the first required secret, a new pattern.

</code_context>

<specifics>
## Specific Ideas

- "Scan Bottle" as a distinct, parallel entry point to "Add Ingredient" (not a field bolted onto the existing form) — owner wants two clearly separate, equally-visible paths.
- Tasting notes are explicitly wanted as an extraction target, not just name/category/size/ABV — feeds into the `note` field alongside the rest.
- Server auto-creates a new category on no-match (accepted the tradeoff explicitly after being shown the risk).

</specifics>

<deferred>
## Deferred Ideas

- **Optional ingredient photo, sourced via web search for an official product photo (not the owner's own snapshot), with background-blur/processing applied.** Explicitly NOT "save the photo the owner took" — the owner wants Claude (or a follow-up capability) to search the web for a clean official product photo of the identified bottle and process it (blur background) before attaching it to the ingredient record. This is a materially different capability from Vision *extraction* (it's image search/retrieval + image editing) and was deferred rather than folded into Phase 6.
- **Backfill requirement, tied to the above:** when the ingredient-photo feature is eventually built, the owner explicitly wants a pass that runs back over *existing* ingredients (not just newly-scanned ones) to retroactively find and attach photos. Whichever future phase implements ingredient photos must account for this backfill, not just the forward-going flow.

### Reviewed Todos (not folded)
None — no pending todos matched this phase (`todo_count: 0`).

</deferred>

---

*Phase: 6-AI Bottle Photo Recognition*
*Context gathered: 2026-08-20*
