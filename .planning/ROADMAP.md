# Roadmap: My Bar

## Milestones

- ✅ **v1.0 MVP** — Phases 1-4 (incl. 2.1) (shipped 2026-08-19)
- ✅ **v1.1 AI Vision & Deploy** — Phases 5-8 (shipped 2026-08-31)
- 🚧 **v1.2 Bar Intelligence** — Phases 9-12 (in progress)

## Phases

<details>
<summary>✅ v1.0 MVP (Phases 1-4, incl. 2.1) — SHIPPED 2026-08-19</summary>

- [x] Phase 1: Barback Inventory Foundation (6/6 plans) — completed 2026-08-10
- [x] Phase 2: Recipe Collection & Makeable Engine (8/8 plans) — completed 2026-08-11
- [x] Phase 02.1: Recipe UI cleanup (INSERTED) (7/7 plans) — completed 2026-08-12
- [x] Phase 3: Patron Browse Experience (5/5 plans) — completed 2026-08-12
- [x] Phase 4: Bartender Console & Order Workflow (5/5 plans) — completed 2026-08-18

Full detail archived in `.planning/milestones/v1.0-ROADMAP.md`.

</details>

<details>
<summary>✅ v1.1 AI Vision & Deploy (Phases 5-8) — SHIPPED 2026-08-31</summary>

- [x] Phase 5: Docker Containerization (2/2 plans) — completed 2026-08-20
- [x] Phase 6: AI Bottle Photo Recognition (4/4 plans) — completed 2026-08-21
- [x] Phase 7: AI Recipe Creation (4/4 plans) — completed 2026-08-29
- [x] Phase 8: AI Bottle Web Lookup & Verification (5/5 plans) — completed 2026-08-23

Full detail archived in `.planning/milestones/v1.1-ROADMAP.md`.

</details>

### 🚧 v1.2 Bar Intelligence (In Progress)

**Milestone Goal:** Give the inventory model enough structure (substitutes, preferred picks, a hierarchical category taxonomy) that AI-assisted substitution suggestions are actually trustworthy, tighten up the bottle-recognition AI that feeds that data, restore chat-driven access via an MCP server, and clean up rough UI edges.

- [ ] **Phase 9: Hierarchical Ingredient Categories & Alphabetical Sorting** - Categories gain parent/child structure honored end-to-end by the makeable engine and all three screens; bottle/recipe lists sort alphabetically
- [ ] **Phase 10: Substitution Metadata & Preferred Pick** - Ingredients carry substitutes recipe lines can override per-line, missing lines get an AI-suggested (never auto-applied) substitute, and recipe lines can carry an informational preferred-brand pointer
- [ ] **Phase 11: Category Backfill & Bottle Recognition Improvements** - Owner-reviewed AI backfill re-categorizes existing inventory into the new taxonomy; bottle scans extract richer tasting notes and assign the most specific category
- [ ] **Phase 12: MCP Server** - Localhost-only MCP server wraps the existing REST API so recipes/ingredients can be managed from any MCP client without opening the Barback screen

## Phase Details

### Phase 9: Hierarchical Ingredient Categories & Alphabetical Sorting
**Goal**: Categories gain parent/child structure that the makeable engine and all three screens honor end-to-end, and bottle/recipe lists sort alphabetically everywhere
**Depends on**: Phase 8 (extends the existing category/ingredient/recipe schema and makeable engine)
**Requirements**: CATH-01, CATH-02, CATH-03, CATH-04, UI-01, UI-02
**Success Criteria** (what must be TRUE):
  1. Owner can assign an optional parent category to any category from the Barback screen (e.g. make "Apple Brandy" a child of "Brandy"), migrated additively with no existing category/recipe/ingredient reference broken
  2. A recipe line naming a parent category (e.g. "Brandy") shows makeable/green when any in-stock ingredient from a descendant category (e.g. Apple Brandy, Pear Brandy) is available
  3. A recipe line naming a specific child category (e.g. "Apple Brandy") does not turn green from a sibling category's stock alone (e.g. Pear Brandy)
  4. The Patron, Bartender, and Barback screens can each browse/filter by a parent category and see ingredients/recipes from every descendant category, not just an exact-match subset
  5. The Barback bottle list and the recipe lists on all three screens are sorted alphabetically by default
**Plans**: TBD
**UI hint**: yes

**Notes**: Foundational phase — unblocks Phase 11's category backfill (CATH-05 needs the live hierarchy) and bottle-recognition category assignment (TASTE-02). Self-referencing `parentId` FK on the existing categories table (2-3 level depth only, no closure table needed at this scale); recursive CTE extends `computeMakeable()`'s category matching from exact-match to hierarchical match. Migration must be additive (existing flat categories keep working with no parent) — validate no recipe line or ingredient reference is orphaned. Alphabetical sorting (UI-01, UI-02) is low-complexity and bundled here since it touches the same list-rendering code this phase already opens across all three apps.

### Phase 10: Substitution Metadata & Preferred Pick
**Goal**: Ingredients carry a substitute list recipe lines can override per-line, missing-ingredient lines get an AI-suggested in-stock substitute that must be explicitly accepted, and category-level recipe lines can carry an optional informational preferred-brand pointer
**Depends on**: Phase 9 (extends the same ingredient/recipe-line schema and Barback edit surfaces just touched)
**Requirements**: SUBST-01, SUBST-02, SUBST-03, SUBST-04, PICK-01, PICK-02
**Success Criteria** (what must be TRUE):
  1. Owner can add/edit a flat list of substitute ingredients on any ingredient from the Barback screen (e.g. Campari's substitutes: St. Agrestis Inferno Bitter, Cappelletti)
  2. Owner can exclude one or more of an ingredient's general substitutes for a single recipe line, without affecting that substitute anywhere else
  3. When a recipe line is missing its ingredient (yellow/red), the Bartender and Barback screens surface a reasonable in-stock substitute suggestion drawn from the substitute metadata
  4. A surfaced substitution never changes makeable status on its own — the bartender/barback must explicitly accept it before anything is affected
  5. Owner can set an optional preferred-brand pointer on a category-level (non-locked) recipe line, visible on the Bartender screen, that never restricts or changes the line's makeable status
**Plans**: TBD
**UI hint**: yes

**Notes**: SUBST-01/02/PICK-01/02 are additive schema + Barback UI, low risk, no inter-dependency. SUBST-03/04 (AI-assisted suggestion) is the phase's one AI-integration touch point — reuses the existing Claude Sonnet 5 client, surfaced read-only on yellow/red recipe lines, never auto-applied (research pitfall: incompatible substitutes must be validated against category/hierarchy compatibility at write time, not left unranked). Flat substitute lists only, per REQUIREMENTS.md Out of Scope (no ranked/weighted lists this milestone).

### Phase 11: Category Backfill & Bottle Recognition Improvements
**Goal**: Owner can re-categorize existing inventory into the new taxonomy via an AI-proposed, per-bottle-reviewed backfill pass, and new bottle photo scans extract richer tasting notes and assign the most specific applicable category automatically
**Depends on**: Phase 9 (needs the live category hierarchy) — reuses Phase 8's existing web-lookup backfill UX pattern
**Requirements**: CATH-05, TASTE-01, TASTE-02
**Success Criteria** (what must be TRUE):
  1. Owner can trigger a backfill pass from the Barback screen that proposes a new-taxonomy category for each existing bottle
  2. Owner reviews and confirms or edits each proposed category individually — no bottle's category is ever silently overwritten
  3. Scanning a bottle photo now surfaces tasting notes comparable in depth to a good web search summary, using Claude's web-search tool
  4. Scanning a bottle photo assigns the most specific applicable child category in the hierarchy (e.g. "Apple Brandy," not just "Brandy") rather than only a top-level type
**Plans**: TBD
**UI hint**: yes

**Notes**: Both requirements groups reuse the Claude Vision + web-search pattern proven in Phase 6/8 — CATH-05's backfill specifically mirrors Phase 8's owner-reviews-per-item, never-silent-overwrite pattern (D-01 precedent) rather than introducing a new review UX. Research flags this as needing a small accuracy benchmark (20-30 sample bottles) during plan-phase to set a sensible confidence threshold for the review gate, and confirmation of current web-search rate limits/cost for a ~100-ingredient backfill run (consider exponential backoff / resumable progress if needed).

### Phase 12: MCP Server
**Goal**: Owner can manage recipes and inventory from any MCP client without opening the Barback screen, via a localhost-only MCP server wrapping the existing REST API
**Depends on**: Phase 11 (wraps the REST API surface extended through Phases 9-11; sequenced last so there's a stable API to expose)
**Requirements**: MCP-01, MCP-02, MCP-03
**Success Criteria** (what must be TRUE):
  1. An MCP client (e.g. Claude Code, Claude Desktop) configured to connect to the server discovers recipe/ingredient/category/glassware tools
  2. Owner can create a recipe by sending a pasted link, pasted text, or YouTube video URL through the MCP client, without opening the Barback screen
  3. Owner can add or edit an ingredient through the MCP client without opening the Barback screen
  4. The MCP server only accepts connections from localhost — it is not reachable from any other device on the LAN
**Plans**: TBD

**Notes**: Architecturally independent of Phases 9-11 (no hard blocking dependency), sequenced last per research recommendation as a natural integration test of the now-stable API surface. Deployed as an in-process Fastify plugin (not a separate process) using `@modelcontextprotocol/sdk`, sharing the same SQLite DB and Socket.IO broadcast so MCP-driven writes sync live to all three screens exactly like REST-driven writes do. Localhost-only binding is a hard requirement (MCP-03) — this app's no-auth model is predicated on trusted devices reaching the REST API through the existing frontends; MCP is a new, more powerful write surface with no auth story yet, so it must never bind beyond `127.0.0.1`.

## Progress

**Execution Order:**
Phases execute in numeric order: 9 → 10 → 11 → 12

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 9. Hierarchical Ingredient Categories & Alphabetical Sorting | 0/TBD | Not started | - |
| 10. Substitution Metadata & Preferred Pick | 0/TBD | Not started | - |
| 11. Category Backfill & Bottle Recognition Improvements | 0/TBD | Not started | - |
| 12. MCP Server | 0/TBD | Not started | - |
