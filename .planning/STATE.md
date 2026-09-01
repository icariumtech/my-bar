---
gsd_state_version: 1.0
milestone: v1.1
milestone_name: AI Vision & Deploy
status: Awaiting next milestone
stopped_at: Milestone v1.1 complete, awaiting next milestone
last_updated: "2026-08-31T14:39:11.389Z"
last_activity: 2026-08-31
last_activity_desc: Milestone v1.1 completed and archived
state_head: 2dc9a1809577b305cc816703da755f5d865b0d88
progress:
  total_phases: 4
  completed_phases: 4
  total_plans: 15
  completed_plans: 15
current_phase: null
current_phase_name: null
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-08-31)

**Core value:** The inventory must be the single source of truth: at any moment, the Patron and Bartender screens must correctly show which drinks are makeable right now, and which are missing ingredients.
**Current focus:** Planning next milestone

## Current Position

Phase: Milestone v1.1 complete
Plan: —
Status: Awaiting next milestone
Last activity: 2026-09-01 - Completed quick task 260901-f9a: Replace docker-entrypoint.sh's push-based schema init with drizzle-orm's built-in migration system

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

- Roadmap: Project mode is Vertical MVP — each phase delivers an end-to-end usable slice (e.g. Phase 2 pairs recipe creation with the makeable engine so results are immediately observable, rather than splitting "backend engine" and "UI" into separate phases)
- Roadmap: Phases sequenced Barback → Recipes/Makeable Engine → Patron Browse → Bartender/Ordering, matching real dependency order (inventory must exist before makeable computation; makeable computation must exist before Patron/Bartender can display it trustworthily; both screens must exist before the order workflow connects them)
- [Phase ?]: computeMakeable takes db as an explicit second parameter defaulting to the real client (corrects RESEARCH.md sketch) so injected test dbs are never bypassed
- [Phase ?]: missingCategoryNames added to the recipe response schema beyond RESEARCH.md's sketch so MATCH-02 is satisfiable without frontend cross-referencing two lists
- [Phase ?]: PATCH /api/recipes/:id checks recipe existence via a direct SELECT before calling loadRecipe, since loadRecipe (from 02-01) throws rather than returns undefined on a miss — preserves loadRecipe's contract for GET/POST while still producing a clean 404 for PATCH
- [Phase ?]: Split combined test file into two RED/GREEN cycles per task (02-03) so each task's test/feat commit pair is distinct in git log
- [Phase ?]: MakeableStatusBadge excludes missingCategoryNames prop — the longer 'Missing: [...]' sentence is reserved for 02-06's RecipeDetailView
- [Phase ?]: Gap closure 02-07: fixed UnitDropdown/GlasswareSelector to forward Form.Item's value/onChange (root cause of G-02-6 recipe-save failure); wired apiFetch's real error message into RecipeForm's Alert (Rule 2 deviation beyond Task 3's file scope)
- [Phase ?]: antd 6 Select test interaction pattern: click dropdown options via title attribute, not role=option (which is a virtualization-only accessibility mirror with no click handler)
- [Phase ?]: Gap closure 02-08 (G-02-9): useToggleStock and useUpdateIngredient now invalidate ['recipes'] in onSettled, mirroring useUpdateGlassware/useRenameCategory's cross-entity-invalidation pattern — fixes stale makeable badge after Barback stock changes
- [Phase ?]: [Phase 02.1-06]: form.setFieldValue() inside a Form.List row does NOT register a Field entity — composite-value pickers (IngredientPicker) need an invisible per-field Form.Item registration or their values are silently dropped from the submitted payload despite form.getFieldValue() reading them correctly
- [Phase ?]: [Phase 02.1-06]: BARBACK-02 deliberately left unmarked in REQUIREMENTS.md pending plan 02.1-07's RecipeDetailView full-screen conversion, which explicitly closes out the requirement
- [Phase ?]: [Phase 02.1-07]: RecipeDetailView converted from Modal to full-screen view (D-26) with per-line tri-state status dots and yellow-hint copy — closes MATCH-05's remaining UI surface and BARBACK-02 as the phase's final plan
- [Phase ?]: [Phase 02.1-07]: Added RecipesTab.test.tsx (not in plan's file list) as a Rule 3 fix — the plan's verify command had no matching test file to run since no container-tab test precedent existed in the codebase
- [Phase ?]: [Phase 04-01]: POST /api/orders recomputes overallStatus server-side via loadRecipe()/computeMakeable() and rejects 400 when not green — never trusts client-cached makeable state
- [Phase ?]: [Phase 04-01]: apps/bartender scaffolded structurally identical to apps/barback (Vite+React 19+antd darkAlgorithm, D-64); useSubmitOrder.test.tsx uses .tsx (not plan's .test.ts) since JSX requires it, matching apps/barback's useIngredients.test.tsx precedent
- [Phase ?]: [Phase 04-05]: useKioskInactivity's setTimeout self-chains (fires onTimeout, then calls resetTimer() again) rather than being one-shot, so it repeats every subsequent idle window with no intervening activity
- [Phase ?]: [Phase 04-05]: useRef<ReturnType<typeof setTimeout>>() fails TS strict mode's argument-required check; use useRef<ReturnType<typeof setTimeout> | undefined>(undefined) instead — caught only by tsc --noEmit, not vitest's esbuild transform
- [Phase ?]: [Phase 04-02]: Created minimal real placeholder implementations of MakeableStatusBadge/RecipeSearchFilter/RecipeOrOrderDetail in Task 1 (Rule 3) since this project's Vite/Vitest setup can't vi.mock an import path that doesn't resolve to a file on disk; Task 2 fully replaced each with a real TDD-driven implementation
- [Phase ?]: [Phase 04-02]: RecipeOrOrderDetail order caption used formatElapsed()'s output directly (already ends in 'ago') rather than appending a redundant literal ' ago'
- [Phase ?]: [Phase 04-03]: Conditional-write idempotency pattern for PATCH status-transition endpoints — only write when existing.status differs from target, so a repeat call is a true no-op (no updatedAt bump) while the Socket.IO emit still fires unconditionally
- [Phase ?]: [Phase 04-03]: Updated Plan 04-01's 'GET /api/orders excludes done orders' test to use a stale (>5min) done order — D-60's retention window makes a freshly-done order correctly appear now, so the original unconditional-exclusion assertion no longer holds
- [Phase ?]: [Phase 04-04]: batchOrders() groups the flat GET /api/orders response into a Record keyed by `${recipe.id}:${status}`, sorted descending by elapsedSeconds with a stable orderId tiebreak — never merges across statuses, matching D-58/BART-04
- [Phase ?]: [Phase 04-04]: useOpenOrder/useMarkOrderDone.test.tsx use .test.tsx (plan said .test.ts) since renderHook's QueryClientProvider wrapper requires JSX, matching Plan 04-01/04-03's own precedent
- [Phase ?]: [Quick 260818-q7y]: Extracted Bartender-local FullScreenScrollArea shared layout component; RecipeSearchFilter's Clear/Apply buttons moved inside the scrollable, tab-bar-clearance-padded content (were previously an unreachable sibling footer div outside the fixed BottomTabBar's clearance)
- [Phase ?]: [Quick 260818-uz8]: Fixed Bartender Orders Done-clearing bug (missing client-side status filter, visibleBatches excludes status==='done') and redesigned OrdersTab/RecipesTab onto antd Card rows with ingredient names, matching apps/barback's dark bar-surface convention
- [Phase ?]: [Quick 260819-l5f]: MakeableStatusBadge moved onto OrdersTab's top row (paired with name) to match RecipesTab's top row exactly; elapsed time + patronNames consolidated into one new secondary metadata row with ml-auto keeping elapsed time right-aligned
- [Roadmap v1.1]: 17 v1.1 requirements (DOCK-01..06, BOTTLE-01..05, MCP-01..06) mapped 1:1 across Phases 5 (Docker), 6 (AI Bottle Photo Recognition), 7 (MCP Server) — 100% coverage, no orphans. Phase numbering continues from v1.0 (5-7, no reset). Phase 6 and 7 depend only on v1.0's Phase 1/2 REST APIs, not on each other or on Phase 5; Phase 6 ships first and establishes a reusable Claude Vision/structured-extraction + Zod pattern Phase 7's MCP-02 can reuse.
- [Phase 5]: Docker Containerization shipped and verified live (10/10 UAT, threats_open: 0). Three real bugs found only on live deployment (Docker unavailable in the planning/execution sandbox) and fixed post-plan: (1) `pnpm prune --prod` + cross-stage `node_modules` copy dropped `fastify` at runtime — replaced with a fresh `pnpm install --prod --filter @my-bar/server...` in the runtime stage; (2) fresh `./data` left an empty, un-migrated SQLite file ("Couldn't load inventory") — `docker-entrypoint.sh` now auto-runs `drizzle-kit push --force` only when the DB has zero tables; (3) CI test-server sockets bound with no explicit host, risking an IPv6-only bind on the GitHub Actions runner while the test client hardcoded `127.0.0.1` — fixed with explicit `host: '127.0.0.1'`. Also corrected: production deploy target is an Ubuntu VM on Proxmox (via Dockge), not a Raspberry Pi as earlier docs assumed — no ARM/cross-compile handling needed.
- [Phase ?]: [Phase 08-01]: ingredient shared schema's 5 new columns made .nullable().optional() (not .nullable()-only) so ingredients.ts's existing explicit-column selects (Plan 08-02's scope) don't break tsc's ZodTypeProvider response-type inference
- [Phase ?]: [Phase 08-01]: Anthropic client cast to the narrow AnthropicVisionClient interface at declaration in bottles.ts — the real SDK's generic create() overloads can't be structurally reconciled with a test-injectable narrow interface by tsc, even though parsed_output is present at runtime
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

### Roadmap Evolution

- Phase 02.1 inserted after Phase 2: Recipe UI cleanup (URGENT)
- Phase 5 added: Docker Containerization (single-container deploy modeled on janus-console/janus-deploy, same-repo layout)
- Phase 6 added: AI Bottle Photo Recognition (replaces UPC barcode scanning — UPC databases with usable alcohol coverage are mostly paid/rate-limited; reuses the Claude Vision + structured-output pattern already planned for recipe-photo import)
- Phase 7 added: MCP Server for Recipe/Inventory Management (standalone MCP server delegating to the existing REST API, modeled on janus-console's mcp_server.py — lets Claude Code create recipes from links/videos and manage inventory directly)
- v1.1 ROADMAP.md finalized 2026-08-20: Phase 5/6/7 goals, dependencies, and success criteria validated against final REQUIREMENTS.md REQ-IDs; 17/17 requirements mapped with 100% coverage confirmed (see REQUIREMENTS.md Traceability)
- Phase 8 added: AI Bottle Web Lookup & Verification — seed phase created 2026-08-23 from a live discussion during Phase 6 usage (owner asked whether bottle recognition looks anything up online; it currently doesn't — pure label parsing). Not yet discussed/planned, not yet assigned to a milestone; owner may pull into v1.1 or leave for a later milestone. See Phase 8's Notes in ROADMAP.md for full context.
- Phase 7 edited: edited fields: title, goal, depends_on, requirements, success_criteria, notes — replaced MCP server concept with in-app AI recipe creation (hand/URL/photo entry via Claude structured extraction, mirroring Phase 6/8's bottle pattern)
- [Quick 260826-n40]: Phase 8 formally folded into v1.1 (pulled alongside Phases 5-7 per D-11, 08-CONTEXT.md) — ROADMAP.md's milestone header/checklist/Phase 8 section/Progress table/Execution Order all updated, and six retroactive BOTTLE-WEB-01..06 requirements added to REQUIREMENTS.md (traced to Phase 8/Complete, Coverage now 22/22/0-unmapped). v1.1 now spans Phases 5-8.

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

Last session: 2026-08-29T16:12:00.000Z
Stopped at: Phase 07 complete, ready to plan Phase 08
Resume file: None

## Operator Next Steps

- Start the next milestone with /gsd-new-milestone
