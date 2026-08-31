# Phase 7: AI Recipe Creation - Context

**Gathered:** 2026-08-25
**Status:** Ready for planning

<domain>
## Phase Boundary

Recipes can be added by hand (existing manual entry, unchanged), by pasting a URL, or by photo. URL and photo entry both route through server-side Claude structured extraction (mirroring Phase 6's Vision + structured-output pattern) into the same recipe creation form manual entry already uses — the owner always reviews/edits before saving, extraction never auto-saves. "Import from URL" and "Scan Photo" are actions on the existing Add Recipe form rather than a separate multi-step flow. Covers: the URL-fetch endpoint (needs its own SSRF-safe fetch — Phase 8 removed the fetch machinery that briefly existed for product photos), the photo-extraction endpoint (reusing the base64-photo transport Phase 6 established), category/ingredient/unit/glassware resolution against the live DB for AI-extracted recipe lines, and per-field confidence surfacing across the many-field recipe shape. Does not cover: extracting more than one recipe from a single source, or making handwritten-recipe-card extraction as reliable as printed/web sources (both explicitly out of scope below).

</domain>

<decisions>
## Implementation Decisions

### Entry Point & Flow
- **D-01:** Manual entry is the default Add Recipe form (unchanged, per RECIPE-AI-01). "Import from URL" and "Scan Photo" are actions/buttons on that same form, not a separate method-selection step or a parallel entry point (unlike Phase 6's separate "Scan Bottle" button). Using either action fills the same form in place.
- **D-02:** There is no intermediate "paste URL" screen or photo-preview screen as its own step before the form — URL input and photo capture/picking happen directly from within the Add Recipe form's action, then the form itself becomes the loading state and then the prefilled review surface. — **Reversibility:** reversible — UI-flow choice only, no schema/API-shape commitment.

### Ingredient/Category Resolution
- **D-03:** When an extracted ingredient's category doesn't match an existing category, the line prefills with the extracted name/quantity/unit but `categoryId` is left unset — the category picker's search text is prefilled with Claude's guess so the owner explicitly approves-as-new or picks an existing category. Mirrors Phase 6's D-10 (post-260822-hf4) pattern exactly, applied per ingredient line rather than once per bottle. — **Reversibility:** reversible — consistent with the app-wide "never silently auto-create" convention; no new precedent, no migration.
- **D-04:** When extracted quantity/unit text doesn't map cleanly to the fixed unit enum (`oz`, `dash`, `splash`, `barspoon`, `muddled`, `part`), Claude best-effort maps to the closest valid unit and still prefills the line, but flags/highlights it as an inexact mapping for owner review — never silently drops the guess, never leaves it blank when a plausible mapping exists.
- **D-05:** Glassware resolution does NOT follow the same suggest-and-confirm pattern as categories — when extracted glassware text doesn't match an existing glassware row, `glasswareId` is simply left unset (recipe's `glasswareId` is already optional). Lower stakes than category resolution; owner can add it manually if they care.

### Confidence & Partial Extraction
- **D-06:** Confidence is surfaced **per-field**, not as a single overall banner (a deliberate departure from Phase 6's bottle recognition, which uses one banner for the whole result). Each extracted field or ingredient line Claude is unsure about gets its own visual flag/highlight, since a recipe has many independently-succeeding-or-failing fields (name, each ingredient line, method steps, glassware, garnish) and a single banner would force the owner to re-check everything instead of just the shaky parts. — **Reversibility:** costly — the extraction response schema needs a confidence signal per field/line (not one top-level flag), which downstream planning/research must design; changing back to one overall banner later means designing out that per-field schema.
- **D-07 (Claude's discretion):** Total-extraction-failure UX (URL isn't a recipe page, photo unreadable) follows Phase 6 D-04's established fallback: dismissible explanatory message, whatever fields could be filled (possibly none), landing on the same form with no lost progress. No new discussion needed — same pattern, satisfies RECIPE-AI-05.

### Source Scope
- **D-08:** If a URL or photo contains multiple distinct recipes (a blog roundup, a cookbook spread with several drinks), Claude extracts just the first/primary recipe and ignores the rest — no rejection, no multi-recipe UI. Owner can re-submit a narrower source (cropped photo, different URL) to get others.
- **D-09:** Handwritten recipe cards are an explicit best-effort/lower-bar case — no extra prompting engineering or accuracy target beyond what per-field confidence flagging (D-06) already provides as a safety net. Printed cookbook pages and web/URL text are the cases that should work reliably; handwriting failing more often and needing more manual correction is acceptable.

### Claude's Discretion
- Total-extraction-failure UX details beyond the established Phase 6 D-04 pattern (D-07).
- Exact SSRF-safe URL-fetch implementation (allowlist vs private-IP/redirect blocking vs other mechanism) — left to research, given Phase 8 already removed one prior fetch implementation and this phase needs its own.
- Whether Claude's built-in web-fetch/browsing tool capability (vs. a manual server-side HTTP fetch + HTML-to-text extraction) is used for the URL path — architecture research question, not a user preference.
- Exact visual treatment of per-field confidence flags (D-06) on the recipe form — follow existing Barback `Alert`/highlight conventions from Phase 6.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements & roadmap
- `.planning/REQUIREMENTS.md` §"AI Recipe Creation" — RECIPE-AI-01 through RECIPE-AI-05, locked acceptance criteria
- `.planning/REQUIREMENTS.md` §"Out of Scope" — "AI photo batch/bulk bottle import" (same one-source-one-result principle applies here per D-08) and "Storing/retaining bottle or recipe-source photos after processing" rows
- `.planning/ROADMAP.md` §"Phase 7: AI Recipe Creation" — goal, success criteria, and notes: reuses Phase 6/8's Claude Vision + structured-output + Zod pattern; needs its own SSRF-safe URL fetch since Phase 8's original fetch machinery was removed; replaces the originally-planned standalone MCP server entirely (no MCP client, no stdio transport — stays inside the existing Barback UI)

### Tech stack / Claude API conventions (project-wide, not phase-specific)
- `.claude/CLAUDE.md` §"Technology Stack" — `@anthropic-ai/sdk` version (0.116.x), Zod for structured-output schemas
- `.claude/CLAUDE.md` §"What NOT to Use" — no `temperature`/`top_p`/`top_k` on current-gen Claude models (400 error); no assistant-message prefill for JSON (400 error); never store `ANTHROPIC_API_KEY` client-side

### Prior phase decisions (carried forward)
- `.planning/phases/06-ai-bottle-photo-recognition/06-CONTEXT.md` — the source pattern this phase mirrors: D-06/D-07/D-08 (extraction scope + confidence signal + low-confidence UX), D-09/D-10 (category resolution: suggest, never auto-create — D-10 is SUPERSEDED by quick task 260822-hf4, and D-03/D-04 above apply that superseded/corrected version, not the original), D-11/D-12 (base64 photo transport, client-side HEIC conversion)
- `.planning/phases/08-ai-bottle-web-lookup-verification/08-CONTEXT.md` — D-02 notes Claude's web-search tool requires `messages.create()` (not `messages.parse()`) since `parse()` doesn't accept a `tools` param; relevant if the URL-fetch path ends up using any Claude-side tool use. Also: Phase 8's fetch/lookup machinery is bottle-specific and was scoped to verification, not general URL fetching — confirms this phase needs its own fetch implementation, not a reuse of Phase 8's.
- `apps/server/src/routes/bottles.ts` inline comments (D-02 there) — `messages.create()` + manual `parseStructuredOutput()` via `zodOutputFormat()` is this codebase's actual current pattern for Vision/structured extraction, superseding the originally-planned `messages.parse()` approach documented in Phase 6's own context/CLAUDE.md tech stack notes. Research should confirm which pattern (`parse()` vs `create()` + manual parse) fits the URL-fetch path, which likely doesn't need `tools` at all unless the SSRF-safe fetch research points toward Claude-side tool use.

No project-specific ADRs exist yet for this milestone beyond the above.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `apps/server/src/routes/bottles.ts` — `AnthropicVisionClient` narrow interface, `parseStructuredOutput()` helper, `zodOutputFormat()` usage pattern, fail-fast `getAnthropicClient()` (`apps/server/src/anthropic.ts`). The photo-extraction endpoint for recipes should follow this same structure rather than reintroducing `messages.parse()`.
- `packages/shared/src/recipe.ts` — `recipeInput`/`recipe`/`recipePatch` Zod schemas already define the target shape (name, ingredients[] with categoryId/ingredientId/requiresSpecific/quantity/unit, method[], glasswareId, garnish, description, tagIds). The extraction output schema needs to produce something mappable to `recipeInput` plus per-field confidence (D-06) plus per-line suggested-category-name (mirroring bottle's `suggestedCategoryName` pattern per D-03).
- `apps/barback/src/components/views/AddEditRecipeView.tsx` — the shared create/edit recipe form (antd `Form.useForm<RecipeInput>()`, full-screen, `IngredientListForm`/`MethodStepList`/`GlasswarePicker`/`TagPicker` sub-components). This is the landing form both URL and photo extraction prefill in place (D-01/D-02) — not a new form.
- `apps/barback/src/components/pickers/CategoryPicker.tsx` and `GlasswarePicker.tsx` — existing fuzzy-match + inline-create pickers; CategoryPicker's prefilled-search-text pattern (from Phase 6's 260822-hf4 fix) is the direct precedent for D-03.
- `apps/server/src/utils/imageProcessing.ts` — existing `sharp`-based image processing utilities from Phase 8; may be reusable if any resize/compression is needed for recipe photo uploads (Phase 6 established the 1800px/JPEG 0.8 compression convention via a later fix, quick task 32).

### Established Patterns
- Fastify route convention (`FastifyPluginAsync<Options>` with `db?` test-injection point, Zod body/response schemas from `@my-bar/shared`, `app.io?.emit(...)` for real-time invalidation) — same convention `bottles.ts` and `recipes.ts` already follow.
- `packages/shared/src` Zod convention: one schema per input/output shape, decisions commented inline with `D-NN` IDs.
- Category/glassware resolution is server-side, case-insensitive match against the live table (Phase 6 D-09, corrected D-10) — this phase extends that same logic to run per-line across a whole recipe's ingredients rather than once per bottle.

### Integration Points
- No SSRF-safe general-purpose URL fetch exists in the codebase currently — Phase 8's notes confirm its own fetch machinery was removed after product photos moved to owner-captured-only, so this is new server-side surface, not a reuse.
- `apps/server/src/routes/recipes.ts` — existing POST/PATCH recipe endpoints; the new URL/photo extraction endpoints are additive (return a prefill payload, don't create the recipe themselves — same non-auto-save principle as Phase 6/8).

</code_context>

<specifics>
## Specific Ideas

- Per-field confidence flagging (D-06) was explicitly chosen over Phase 6's single-banner approach because a recipe has many independently-fallible fields — the owner doesn't want to re-verify a whole recipe just because one ingredient line was uncertain.
- Multi-recipe sources (roundup blog posts, cookbook spreads) should silently extract just the first/primary recipe rather than erroring — treated as an edge case worth handling gracefully, not worth blocking on.
- Handwritten recipe cards are explicitly acknowledged as a lower-reliability case the owner is fine with — no special engineering effort expected there beyond what confidence flagging already provides.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

### Reviewed Todos (not folded)
None — no pending todos matched this phase (`todo_count: 0`).

</deferred>

---

*Phase: 7-AI Recipe Creation*
*Context gathered: 2026-08-25*
