# Project Research Summary

**Project:** My Bar v1.2 "Bar Intelligence"
**Domain:** Home bar management system with hierarchical ingredient categorization, AI-assisted recipe substitution, and chat-driven API access
**Researched:** 2026-09-03
**Confidence:** MEDIUM-HIGH

## Executive Summary

v1.2 "Bar Intelligence" adds 8 interconnected features to My Bar's existing Fastify/React/SQLite stack with **only one new dependency** (`@modelcontextprotocol/sdk`). The milestone transforms the flat ingredient taxonomy into a hierarchical parent-child structure that unifies recipe lookup, substitution logic, AI-driven re-categorization, and new chat-driven access patterns. The recommended approach is to build in three phases, starting with hierarchical categories as the foundation (it unblocks 5 downstream features), followed by AI-driven substitutions and category backfill with human review, and ending with optional enhancements (brand preferences and MCP server).

The central risk is **data governance during AI-driven category re-assignments**: without a two-step reconciliation UI and audit trail (matching the existing Phase 8 web-lookup pattern), the backfill operation silently overwrites the owner's manual category assignments, destroying curated work. Secondary risks are **MCP server authentication** (an unauthenticated API on a shared home LAN is a data-integrity risk requiring localhost binding and rate limiting) and **substitution graph validation** (circular references and incompatible category matches can break recipe makeable computation). All risks have clear, documented prevention strategies that are essential to implement, not optional refinements.

Research reveals that the existing My Bar architecture is well-positioned for these additions—Drizzle ORM's self-referencing foreign key support handles hierarchical categories cleanly, Socket.IO broadcast patterns already exist for cache invalidation, and Claude's Vision + web_search tools (used in Phase 6/8) are proven. The build order, schema changes, and pitfall mitigations are straightforward if followed rigorously.

## Key Findings

### Recommended Stack

v1.2 requires **minimal new dependencies**. The existing tech stack (Fastify, React, Drizzle ORM, better-sqlite3, @anthropic-ai/sdk) already supports all 8 features via schema extensions and prompt refinement.

**New package (required once):**
- `@modelcontextprotocol/sdk` (v1.11.x for stability or v2.x for latest spec) — provides MCP tool definitions and server bootstrap; deployed as an in-process Fastify plugin, not a separate process

**Core technologies (no upgrades needed):**
- **Drizzle ORM 0.45.x**: Self-referencing foreign keys + many-to-many relations; recursive CTE for hierarchical queries
- **@anthropic-ai/sdk 0.116.x**: Vision + web_search already proven in Phase 6/8
- **better-sqlite3 13.x**: Scales cleanly to hierarchical queries and 10x ingredient count
- **Fastify 5.x + Socket.IO 4.8.x**: Event broadcast extends to new inventory/category/substitution changes

### Expected Features

**Table Stakes (v1.2 active):**
- **Alphabetical sorting** — currently missing; users expect A-Z order on bottle/recipe lists

**Differentiators (v1.2 active):**
1. **Hierarchical ingredient categories** — Parent/child taxonomy (Brandy → Apple Brandy, Pear Brandy); unblocks 5 downstream features
2. **Ingredient substitution metadata** — Flat list of substitutes per bottle (e.g., Campari → [St. Agrestis, Cappelletti])
3. **AI-assisted substitution suggestions** — Claude recommends makeable alternatives when recipe missing ingredient
4. **Recipe-line preferred pick** — Optional brand pointer (informational; doesn't affect makeable status)
5. **AI bottle-recognition improvements** — Tasting-notes extraction refined; auto-assigns hierarchical categories
6. **Category backfill pass** — Owner-triggered re-categorization of existing ~50–100 bottles with mandatory human review
7. **MCP server** — REST API exposed as MCP tools for chat-driven access (Claude Desktop/Code integration)

### Architecture Approach

v1.2 integrates into existing monorepo with four schema additions, one refactored computation engine, three new REST endpoints, one MCP plugin.

**Key decisions:**
- **Hierarchical categories**: Self-referencing `parentId` FK (not closure table; 2–3 level depth only)
- **Substitutes**: Asymmetric many-to-many junction table (A can substitute for B; direction matters)
- **computeMakeable()**: Expands category matching from exact match to hierarchical match via recursive CTE
- **MCP deployment**: In-process Fastify plugin, not separate process (shares SQLite DB, Socket.IO sync automatic)

**Build order** (dependency-driven): Hierarchical Categories → Substitution Metadata → AI Suggestions → Category Backfill → Alphabetical Sorting → Bottle Recognition → MCP Server

### Critical Pitfalls

**Top 5 pitfalls requiring essential prevention (not optional refinements):**

1. **Hierarchical Category Migration Orphaning Recipe Lines** — Retrofitting parent-child structure onto flat category references risks orphaning existing recipe lines if migration doesn't validate references persist. **Prevention:** Three-phase migration (add column → validate references → make nullable); backward-compatible category lookup; test on production data dump.

2. **AI-Driven Re-Categorization Silently Overwriting Manual Assignments** — Without two-step reconciliation UI (matching Phase 8's web-lookup pattern), backfill overwrites owner's curated categories with Claude suggestions, destroying hours of manual work with no audit trail. **Prevention:** Two-step backfill with mandatory human review; comprehensive audit logging; confidence scores from Claude; never silent overwrites.

3. **Circular Substitution References** — A→B→C→A cycles in substitutes graph cause infinite recursion, crashing API or returning wrong makeable status. **Prevention:** Cycle detection at write time; visited set in traversal; limit recursion depth; graph-based unit tests.

4. **MCP Server Exposed on Home Network with No Authentication** — Binding to `0.0.0.0` with no auth allows any LAN device to create/delete recipes, corrupt database, with no audit trail. **Prevention:** Localhost-only binding by default; reverse proxy with auth for remote access; rate limiting; audit logging for all writes.

5. **Incompatible Substitutes Breaking Makeable Status** — Syrup suggested as substitute for Lime Juice ruins drinks or marks recipe makeable when it shouldn't be. **Prevention:** Require substitutes to match category (or parent/child); tag by compatibility level (Exact/Partial/Emergency); never use Emergency in makeable computation; validate at write time.

Additional moderate pitfalls: Web-search rate limits mid-backfill (implement exponential backoff + resume), stale web-search results (include label/tasting notes in query, require manual confirmation), alphabetical sorting breaking insertion-order assumptions (sort client-side instead), backward compatibility breaks (default to empty arrays for old records).

## Implications for Roadmap

### Suggested Phase Structure

**Phase 1: Hierarchical Categories + Substitution Foundation**
- Hierarchical category schema (parentId FK + Drizzle relations) + migrations with validation
- Updated computeMakeable() for hierarchical category matching
- Ingredient substitution metadata schema + Barback UI for managing substitutes
- Recipe-line preferred-ingredient schema + Barback UI
- Alphabetical sorting on ingredient/recipe lists (addresses table stakes gap)
- Full test coverage for hierarchical queries + backward compatibility with flat categories
- **Delivers:** Schema foundation unblocking 5 downstream features; addresses missing table stakes feature

**Phase 2a: AI-Assisted Substitution Suggestions**
- New endpoint: GET /api/recipes/:recipeId/substitutions
- Claude Sonnet 5 integration for substitution ranking (reuses existing SDK)
- Bartender/Patron UI displaying read-only suggestions on yellow/red lines (no auto-substitution)
- Socket.IO events for suggestion cache invalidation

**Phase 2b: Category Backfill Pass with Mandatory Human Review**
- Claude Vision + web_search integration for category suggestions (reuses Phase 6/8 patterns)
- Two-step reconciliation UI: (1) AI suggests, (2) owner approves/rejects/edits each suggestion
- Comprehensive audit logging (tracks all changes with source/confidence/reason)
- Exponential backoff for web_search rate limits
- Progress tracking + ability to resume partial backfill

**Phase 2c: AI Bottle-Recognition Improvements**
- Enhanced Claude Vision prompts (tasting-notes: specific descriptors, negative examples, confidence scores)
- Web-search verification (existing Phase 8 pattern)
- Auto-assigns hierarchical categories during ingredient add flow

**Phase 3: Optional Enhancements**
- Phase 3a: Preferred-pick UX (Bartender displays "prefers Carpano, but you have Noilly Prat")
- Phase 3b: MCP server (in-process Fastify plugin; localhost-only; rate limiting + audit logging)

### Phase Ordering Rationale

1. **Hierarchical Categories first** — Unblocks 5 downstream features; requires careful migration to avoid orphaning existing recipe lines; once solid, everything else builds cleanly
2. **Substitution metadata + preferred picks in Phase 1** — Both additive schema changes with no inter-dependency; low risk; can test independently
3. **AI suggestions + backfill in Phase 2** — Only make sense after Phase 1 foundation solid; backfill specifically needs two-step review pattern that cannot be added retroactively
4. **Sorting parallel to Phase 1–2** — Independent feature; addresses table stakes gap; low complexity
5. **MCP server last** — Benefits from all other APIs stable and well-tested; good final integration test

### Research Flags

**Phases needing planning-phase research:**
- **Phase 2b (Category Backfill)**: Benchmark Claude's hierarchical category-assignment accuracy on 20–30 real ingredients; establish confidence threshold for review gates
- **Phase 2a/2b (Web Search)**: Confirm organization's web_search rate limit and cost model; may require Anthropic Batches API
- **Phase 2a (Substitution Ranking)**: Clarify bartender domain expertise on how to rank substitution "fit" (flavor profile? ABV? Mouthfeel? Context-dependent?)
- **Phase 3b (MCP Scope)**: Decide which endpoints to expose (CRUD only vs. including AI features like bottle recognition)

**Phases with standard patterns (skip research-phase):**
- **Phase 1 (Hierarchical Categories)**: Drizzle self-referencing FK well-documented; recursive CTE standard SQL; migration strategy follows SQL best practices
- **Phase 2c (Bottle Recognition)**: Claude Vision + web_search proven in Phase 6/8; tasting-notes extraction is prompt engineering (established Anthropic best practices)
- **Phase 3a (Preferred Pick UX)**: Simple read-only display; standard React patterns; no complex state management

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| **Stack** | HIGH | Versions verified live (2026-09-03). Only one new library (@modelcontextprotocol/sdk v1.11.x proven stable, 63k+ dependents). Existing stack already supports all features. |
| **Features** | MEDIUM-HIGH | Table stakes + differentiators validated across multiple cocktail apps. Hierarchical taxonomy confirmed by bartending literature (Diffords, CocktailWonk, Tales of the Cocktail). UX patterns (substitution best practices) rigorous (Baymard Institute grocery research: 76% friction on upfront decisions applies directly). |
| **Architecture** | HIGH | Based on codebase review of existing My Bar schemas and patterns. Drizzle ORM self-referencing FK + many-to-many + recursive CTE well-documented and proven. MCP in-process plugin pattern aligns with existing Fastify bootstrap. No novel integration surprises. |
| **Pitfalls** | MEDIUM | Database migration best practices well-established (SQL docs, Baeldung, SQLite corruption guides). AI data governance from arXiv papers + Anthropic official docs + Cloud Security Alliance guidance. MCP security from Microsoft, TrueFoundry, Trend Micro. Substitution ontology from FoodOn. One gap: no published research on how real bartenders rank substitution "fit"—requires domain expert input during Phase 2a planning. |

**Overall Confidence: MEDIUM-HIGH**

### Gaps to Address During Execution

1. **Substitution ranking criteria** — How do real bartenders score "fit"? Flavor profile? ABV parity? Mouthfeel/body? Context-dependent cocktail balance? Recommend gathering criteria from owner during Phase 2a planning.

2. **Category assignment accuracy benchmark** — Claude's hierarchical category-assignment accuracy untested on this dataset. Recommend Phase 2b planning to test on 20–30 sample bottles; measure precision/recall; establish confidence threshold.

3. **MCP server scope** — Which REST endpoints should MCP server expose? Start narrow (ingredient/recipe CRUD only); expand to AI features (bottle recognition) later if demand justifies.

4. **Brand preference UX placement** — Where should "preferred brand" appear in Bartender/Patron UX (recipe detail page? Ingredient selector? Hint badge?)? Needs design mockup.

5. **Web-search tool rate limits** — Confirm organization's current limit and cost model. Estimate API costs for ~100 ingredient backfill. Consider Anthropic Batches API to spread costs across hours.

## Sources

### Primary (HIGH confidence — official/authoritative)

- npm registry live checks (2026-09-03) — Node.js 22.x LTS, TypeScript 5.x, Fastify 5.x, React 19.x, better-sqlite3 13.x, Drizzle 0.45.x, Socket.IO 4.8.x, @anthropic-ai/sdk 0.116.x
- Anthropic Claude API documentation — Vision input, web_search tool, structured outputs, rate limits, pricing
- Model Context Protocol TypeScript SDK — v1.11.x stable line (63k+ dependent projects); v2.x latest
- Drizzle ORM documentation — Self-referencing FK, many-to-many relations, recursive CTE integration, better-sqlite3 driver
- SQLite official documentation — Recursive CTE syntax and performance (3.8.3+)
- My Bar codebase review — Existing schema (categories, recipeIngredients, ingredients), makeableEngine tri-state logic, Socket.IO event patterns, Fastify bootstrapping

### Secondary (MEDIUM confidence — industry consensus, multiple independent sources)

- Diffords Guide, Tales of the Cocktail, CocktailWonk — Hierarchical liqueur/spirits taxonomy
- Baymard Institute — Online grocery UX research on substitution best practices ("ask only when needed"; 76% friction on upfront decisions)
- FoodOn ontology — Directional substitution relationships and compatibility levels
- LiqueurAuthority — Validated liqueur sub-categories (Amaro/Aperitivo/Herbal distinctions)

### Tertiary (LOW confidence — single source or inference)

- Cocktail Party app — Only publicly documented app with recipe-line brand-preference feature
- TheCocktailDB API — Explicitly lacks substitution field (informs design decision)
