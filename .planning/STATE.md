---
gsd_state_version: "1.0"
milestone: v1.2
milestone_name: Bar Intelligence
current_phase: 9
current_phase_name: Hierarchical Ingredient Categories & Alphabetical Sorting
status: planning
stopped_at: ROADMAP.md created for v1.2 (Phases 9-12), ready to plan Phase 9
last_updated: "2026-12-31T20:53:56.324Z"
last_activity: 2026-12-31
last_activity_desc: ROADMAP.md created for v1.2 (Phases 9-12), 18/18 requirements mapped, 100% coverage
state_head: 5efea06f6d390bb2fa51345fd5ff84bf3a144004
progress:
  total_phases: 4
  completed_phases: 0
  total_plans: 0
  completed_plans: 0
  percent: 0
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-09-03)

**Core value:** The inventory must be the single source of truth: at any moment, the Patron and Bartender screens must correctly show which drinks are makeable right now, and which are missing ingredients.
**Current focus:** Phase 9: Hierarchical Ingredient Categories & Alphabetical Sorting

## Current Position

Phase: 9 of 12 (Hierarchical Ingredient Categories & Alphabetical Sorting)
Plan: 0 of TBD in current phase
Status: Ready to plan
Last activity: 2026-12-31 - Completed quick task 261231-knn: Scroll indicator on the party page

Progress: [░░░░░░░░░░] 0%

## Performance Metrics

**Velocity:**

- Total plans completed: 42
- Average duration: - min
- Total execution time: 0 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 01 | 6 | - | - |
| 02 | 8 | - | - |
| 02.1 | 7 | - | - |
| 3 | 5 | - | - |
| 04 | 5 | - | - |
| 5 | 2 | - | - |
| 6 | TBD | - | - |
| 07 | 4 | - | - |
| 08 | 5 | - | - |
| 09 | TBD | - | - |
| 10 | TBD | - | - |
| 11 | TBD | - | - |
| 12 | TBD | - | - |

**Recent Trend:**

- Last 5 plans: -
- Trend: -

*Updated after each plan completion*
**Per-Plan Metrics:**

| Plan | Duration | Tasks | Files |
|------|----------|-------|-------|
| Phase 02 P01 | 8min | 2 tasks | 9 files |
| Phase 02 P02 | 12min | 2 tasks | 4 files |
| Phase 02 P03 | 5min | 2 tasks | 5 files |
| Phase 02 P04 | 3min | 2 tasks | 3 files |
| Phase 02 P05 | 4min | 2 tasks | 8 files |
| Phase 02 P06 | 6min | 2 tasks | 4 files |
| Phase 02 P07 | 35min | 3 tasks | 10 files |
| Phase 02 P08 | 8min | 2 tasks | 2 files |
| Phase 02.1 P06 | 22min | 3 tasks | 10 files |
| Phase 02.1 P07 | 12min | 2 tasks | 5 files |
| Phase quick P260817-k8o | 8min | 2 tasks | 2 files |
| Phase 04 P01 | 25min | 3 tasks | 31 files |
| Phase 04 P05 | 10min | 2 tasks | 9 files |
| Phase 04 P02 | 16min | 2 tasks | 13 files |
| Phase 04 P03 | 12min | 2 tasks | 2 files |
| Phase 04 P04 | 15min | 2 tasks | 6 files |
| Phase quick P260818-q7y | 12min | 2 tasks | 4 files |
| Phase quick P260818-uz8 | 20min | 3 tasks | 4 files |
| Phase quick P260819-l5f | 12min | 1 tasks | 1 files |
| Phase 08 P01 | 65min | 3 tasks | 9 files |
| Phase quick P260826-oqx | 6min | 2 tasks | 6 files |
| Phase quick P260826-uw4 | 13min | 5 tasks | 9 files |
| Phase quick P260827-oqj | 6min | 2 tasks | 6 files |
| Phase quick P260828-mem | 45min | 2 tasks | 4 files |

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [Roadmap v1.2]: 18 v1.2 requirements (SUBST-01..04, PICK-01..02, CATH-01..05, TASTE-01..02, MCP-01..03, UI-01..02) mapped 1:1 across 4 phases (9-12) — 100% coverage, no orphans. Phase numbering continues from v1.1 (9-12, no reset). Phase 9 (hierarchical categories + alphabetical sorting) is foundational per research — unblocks Phase 11's category backfill (CATH-05) and bottle-recognition category assignment (TASTE-02); UI-01/UI-02 bundled into Phase 9 since it already touches every list-rendering surface across all three apps. Phase 10 (substitution metadata + preferred pick, including the AI-assisted suggestion feature) groups all recipe-line ingredient-choice work as one vertical slice. Phase 11 groups the two AI-driven categorization features (backfill pass + bottle-recognition improvements) since both reuse the Claude Vision/web-search pattern from Phase 6/8. Phase 12 (MCP server) is architecturally independent with no hard blocking dependency on 9-11, sequenced last per research so it wraps a stable, fully-extended REST API surface.
- Roadmap: Project mode is Vertical MVP — each phase delivers an end-to-end usable slice (e.g. Phase 2 pairs recipe creation with the makeable engine so results are immediately observable, rather than splitting "backend engine" and "UI" into separate phases)
- Roadmap: Phases sequenced Barback → Recipes/Makeable Engine → Patron Browse → Bartender/Ordering, matching real dependency order (inventory must exist before makeable computation; makeable computation must exist before Patron/Bartender can display it trustworthily; both screens must exist before the order workflow connects them)
- [Phase 08-01]: ingredient shared schema's 5 new columns made .nullable().optional() (not .nullable()-only) so ingredients.ts's existing explicit-column selects (Plan 08-02's scope) don't break tsc's ZodTypeProvider response-type inference
- [Phase 08-01]: Anthropic client cast to the narrow AnthropicVisionClient interface at declaration in bottles.ts — the real SDK's generic create() overloads can't be structurally reconciled with a test-injectable narrow interface by tsc, even though parsed_output is present at runtime
- [Phase 07]: [Quick 260826-oqx]: Fixed Patron RecipeDetail/RecipeCard and Barback RecipeDetailView ingredient-line display to show the specific ingredientName (not just categoryName) for locked lines (requiresSpecific=true, non-null ingredientName) — pure frontend fix, no backend/schema change; apps/bartender's three render sites were already correct
- [Phase 07]: [Quick 260826-uw4]: Recipe extraction now matches a per-line specific-product name against real inventory independently of category matching (findIngredientMatch mirrors findCategoryMatch's exact-match semantics); the 'Not in inventory' badge fires from either miss independently, and the amber low-confidence row tint is replaced with a small gold 'Low confidence' Tag.
- [Phase 07]: [Quick 260827-n4d]: Fixed IngredientPicker's seed-text priority (ingredientId > suggestedText > categoryId > empty) so an auto-matched categoryId never hides an unresolved suggestedIngredientName; added GENERIC_INGREDIENT_DENYLIST server-side backstop in mapExtractionToPrefill for common bar-prep terms (simple syrup, citrus juices, ice, soda/tonic water, egg white/yolk); bumped extractRecipeViaVision's output_config.effort to 'medium' (bottles.ts's own effort: 'low' calls untouched).
- [Phase 07]: Quick 260827-oqj: Added tsp/tbsp/top as first-class recipe ingredient units end-to-end (schema, UnitDropdown, extraction prompt); no mapping-layer code change needed since quantity/unit already pass through verbatim
- [Phase 07]: Quick 260827-p93: Reversed and narrowed 260827-n4d's GENERIC_INGREDIENT_DENYLIST — recipe extraction now ALWAYS attempts specific-ingredient matching (syrups, juices, bitters, liqueurs, mixers) except for a bare base-spirit/liquor-category term (Gin, Vodka, Bourbon, Rye, Scotch, Whiskey, Sweet/Dry Vermouth, Triple Sec, Rum, Tequila, Mezcal, Brandy, Cognac), which stays category-only via the new, narrower BASE_SPIRIT_DENYLIST/isBaseSpiritTerm backstop; buildRecipeExtractionPrompt's classification paragraph rewritten to the "bare base-spirit term" framing and no longer cites Simple Syrup/Lemon Juice as exempt examples
- [Phase 07]: Quick 260827-v2f: Closed the remaining gap from 260827-oqj's unit-mapping fix — buildRecipeExtractionPrompt's confidence-scoring paragraph now explicitly states that unit "top" (no discrete measured quantity) is not by itself a reason to lower an ingredient's per-ingredient confidence score, since confidence and unitIsInexactMapping are independent flags and only the latter was previously addressed; fixes the live 21st Century recipe bug where "Top Lychee Foam" still self-scored low-confidence
- [Phase 07]: Quick 260827-vi7: Replaced IngredientListForm's text Tag badges with icon-only CloseCircleOutlined/WarningOutlined badges (aria-label + Tooltip preserve original wording); row layout flex ratio changed picker:qty:unit from 1:0.5:0.75 to 1.5:0.5:0.5; removed IngredientPicker's "Must be this specific ingredient" checkbox entirely — selecting a specific ingredient always commits requiresSpecific: true now, with no UI path to mark it substitutable afterward
- [Phase 07]: Quick 260828-csw: Moved IngredientListForm's per-row "Not in inventory"/"Low confidence" warning icons from stacking above IngredientPicker to sitting to its left on one flex row (new ingredient-picker-row-{index} wrapper); IngredientPicker itself unchanged, wrapped in a new flex:1 div instead
- [Phase 07]: Quick 260828-mem: Added a live, non-blocking duplicate-name warning below the Name field in AddEditRecipeView/AddEditIngredientView (Form.useWatch + trim/lowercase compare against useRecipes()/useIngredients(), self-excluded via the record's own id in edit mode) — client-side only, never touches Form.Item rules/validateStatus. Rule 1 deviation: AddEditIngredientView's new unconditional useIngredients() call made it an active query observer during the full-screen ingredient-creation flow, exposing a pre-existing cache-invalidation race in a test's static GET /api/ingredients mock (fixed by making the test mock track POST-created ingredients, mirroring real server behavior — not a production bug).

### Pending Todos

None yet.

### Blockers/Concerns

None yet.

### Quick Tasks Completed

| # | Description | Date | Commit | Directory |
|---|-------------|------|--------|-----------|
| 260901-f9a | Replace docker-entrypoint.sh's push-based schema init with drizzle-orm's built-in migration system (generated migration files + migrate() applied on every container start) | 2026-09-01 | 1e1ad46 | [260901-f9a-replace-docker-entrypoint-sh-s-push-base](./quick/260901-f9a-replace-docker-entrypoint-sh-s-push-base/) |
| 261230-lgd | Party menu: star recipes in Barback, show and order them at /party/ regardless of stock | 2026-12-30 | 3fd63eb | [261230-lgd-party-menu-starred-recipes-and-party-pag](./quick/261230-lgd-party-menu-starred-recipes-and-party-pag/) |
| 261230-md6 | Use the Crooked Window Pub image as the patron and party background | 2026-12-30 | cbe75f0 | [261230-md6-pub-background-image-on-patron-and-party](./quick/261230-md6-pub-background-image-on-patron-and-party/) |
| 261230-mk2 | Replace the party page title with a glowing Crooked Window Pub sign and tagline | 2026-12-30 | fedfdb6 | [261230-mk2-crooked-window-pub-title-on-party-page](./quick/261230-mk2-crooked-window-pub-title-on-party-page/) |
| 261231-knn | Show a fade and down arrow on the party page while there are more drinks below | 2026-12-31 | 5efea06 | [261231-knn-party-scroll-indicator](./quick/261231-knn-party-scroll-indicator/) |

### Roadmap Evolution

- Phase 02.1 inserted after Phase 2: Recipe UI cleanup (URGENT)
- Phase 5 added: Docker Containerization (single-container deploy modeled on janus-console/janus-deploy, same-repo layout)
- Phase 6 added: AI Bottle Photo Recognition (replaces UPC barcode scanning — UPC databases with usable alcohol coverage are mostly paid/rate-limited; reuses the Claude Vision + structured-output pattern already planned for recipe-photo import)
- Phase 7 added: MCP Server for Recipe/Inventory Management (standalone MCP server delegating to the existing REST API, modeled on janus-console's mcp_server.py — lets Claude Code create recipes from links/videos and manage inventory directly)
- v1.1 ROADMAP.md finalized 2026-08-20: Phase 5/6/7 goals, dependencies, and success criteria validated against final REQUIREMENTS.md REQ-IDs; 17/17 requirements mapped with 100% coverage confirmed (see REQUIREMENTS.md Traceability)
- Phase 8 added: AI Bottle Web Lookup & Verification — seed phase created 2026-08-23 from a live discussion during Phase 6 usage (owner asked whether bottle recognition looks anything up online; it currently doesn't — pure label parsing). Not yet discussed/planned, not yet assigned to a milestone; owner may pull into v1.1 or leave for a later milestone. See Phase 8's Notes in ROADMAP.md for full context.
- Phase 7 edited: edited fields: title, goal, depends_on, requirements, success_criteria, notes — replaced MCP server concept with in-app AI recipe creation (hand/URL/photo entry via Claude structured extraction, mirroring Phase 6/8's bottle pattern)
- [Quick 260826-n40]: Phase 8 formally folded into v1.1 (pulled alongside Phases 5-7 per D-11, 08-CONTEXT.md) — ROADMAP.md's milestone header/checklist/Phase 8 section/Progress table/Execution Order all updated, and six retroactive BOTTLE-WEB-01..06 requirements added to REQUIREMENTS.md (traced to Phase 8/Complete, Coverage now 22/22/0-unmapped). v1.1 now spans Phases 5-8.
- v1.2 ROADMAP.md created 2026-09-03: Phases 9 (Hierarchical Categories + Alphabetical Sorting), 10 (Substitution Metadata + Preferred Pick), 11 (Category Backfill + Bottle Recognition Improvements), 12 (MCP Server) — 18/18 v1.2 requirements mapped, 100% coverage confirmed (see REQUIREMENTS.md Traceability). MCP server descoped from v1.1 Phase 7 originally, now pulled back in as Phase 12 with a narrower localhost-only, in-process-plugin scope per this milestone's research.

## Deferred Items

Items acknowledged and deferred at milestone close, most recent first:

| Category | Item | Status | Deferred At | Milestone |
|----------|------|--------|-------------|-----------|
| debug_sessions | knowledge-base | unknown (resolved KB entries: youtube-url-import-fails, fix shipped w/ regression tests) | 2026-08-31 | v1.1 |
| deferred_items | 07/deferred-items.md: Pre-existing `staticBundleFreshness.test.ts` failures (no built frontend dist) | acknowledged | 2026-08-31 | v1.1 |
| deferred_items | 01/deferred-items.md (archived v1.0): Flaky `pnpm --filter server test` under parallel Vitest workers | acknowledged | 2026-08-31 | v1.1 |
| debug | recipe-save-fails-connection | resolved (fix verified live: 46f4cbf) | 2026-08-19 | v1.0 |
| debug | stale-makeable-badge | resolved (fix verified live: 67e6754) | 2026-08-19 | v1.0 |
| tech_debt | Phase 01: `pnpm --filter server test` intermittent WAL-lock race between parallel test workers sharing the production db-file's module-level `sqlite.pragma('journal_mode = WAL')` call. Non-blocking (confirmed passing 3/3 during 01-03); suggested fix is a lazy db connection in `apps/server/src/db/client.ts`. | open — deferred | 2026-08-19 | v1.0 |

## Session Continuity

Last session: 2026-09-03T15:00:00.000Z
Stopped at: ROADMAP.md created for v1.2 (Phases 9-12), ready to plan Phase 9
Resume file: None

## Operator Next Steps

- Run `/gsd-plan-phase 9` to plan Phase 9: Hierarchical Ingredient Categories & Alphabetical Sorting
