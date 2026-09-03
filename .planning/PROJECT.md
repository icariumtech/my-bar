# My Bar

## What This Is

My Bar is a home bar management and ordering system for a personal home bar, used by the owner and their friends/family (not paying customers). It has three linked interfaces — a Patron screen for browsing/ordering drinks, a Bartender screen for recipe lookup, and a Barback screen for inventory tracking — all sharing one live view of what's actually in stock, so every screen agrees on what can and can't currently be made.

## Core Value

The inventory must be the single source of truth: at any moment, the Patron and Bartender screens must correctly show which drinks are makeable right now, and which are missing ingredients — this is what makes the whole system trustworthy.

## Current Milestone: v1.2 Bar Intelligence

**Goal:** Give the inventory model enough structure (substitutes, preferred picks, a hierarchical category taxonomy) that AI-assisted substitution suggestions are actually trustworthy, tighten up the bottle-recognition AI that feeds that data, restore chat-driven access via an MCP server, and clean up rough UI edges.

**Target features:**
- Ingredient substitution metadata — each ingredient can carry a flat list of substitutes (e.g. St. Agrestis Inferno Bitter, Cappelletti can stand in for Campari), with an optional per-recipe-line override for the rare case a specific recipe shouldn't accept the general substitute
- Recipe-line preferred pick — a category-level recipe line (already substitutable) can carry an optional preferred-brand pointer, informational only, doesn't restrict makeable status
- AI-assisted substitution suggestions — when a recipe is missing an ingredient, suggest a reasonable substitute from what's in stock, using the new substitute metadata
- Hierarchical ingredient categories — categories gain parent/child structure (e.g. Apple Brandy / Pear Brandy under Brandy; Amaro / Aperitivo / Herbal Liqueur as distinct siblings) so a recipe calling for the parent category accepts any child, but a recipe calling for a specific child stays precise
- AI bottle-recognition improvements — better tasting-notes extraction and AI-driven assignment into the new granular category taxonomy
- Category backfill pass — owner-triggered re-categorization pass over existing inventory into the new taxonomy, same pattern as the Phase 8 web-lookup backfill
- MCP server — standalone MCP server exposing the recipe/ingredient/category/glassware API to Claude Code (or any MCP client); create a recipe from a pasted link/text/YouTube video, or add/edit ingredients, without opening the Barback UI
- Alphabetical sorting — bottle list and recipe list sorted alphabetically across Barback, Bartender, and Patron

**Note:** AI-assisted patron recommendations remains deferred (not pulled into this milestone). The Barback edit-then-scan-photo bug (editing an ingredient, then adding a new one by photo, reopens edit mode on the previous ingredient) is being fixed separately as a quick task, outside this milestone's roadmap.

## Requirements

### Validated

- [x] Manual recipe entry/editing (owner builds the recipe collection from scratch, no seeded dataset) — Validated in Phase 2: Barback recipe CRUD (name, ingredients, method, glassware, garnish)
- [x] Makeable/not-makeable computation core: server-side, computed once from live inventory, exact missing-ingredient reporting — Validated in Phase 2 (`computeMakeable()` + recipes API); extended to tri-state (green/yellow/substitution-available/red) with per-line specific-ingredient locking in Phase 2.1; surfacing this on Patron/Bartender screens is still Active (Phase 3+)
- [x] Barback navigation and data-entry UX: persistent bottom tab bar, full-screen add/edit/detail flows (no modal-on-modal), unified autocomplete-with-inline-create pickers for categories/glassware/ingredients — Validated in Phase 2.1
- [x] Patron interface (iPad): browse cocktails by category, view recipe/flavor/photo detail (dark-neon cocktail-menu aesthetic), and either just browse or submit an order — browsing validated in Phase 3; order submission ("who's this for" prompt, Order CTA gated on makeable status) validated in Phase 4
- [x] Bartender interface (iPad/Echo Show 8): recipe lookup with full ingredient/method detail, live order queue/tickets from the Patron screen — Validated in Phase 4 (new `apps/bartender` app, two-tab Recipes/Orders shell, batched ticket queue with new → in progress → done lifecycle)
- [x] Makeable/not-makeable status surfaced on Patron and Bartender screens — Patron's 2-state collapse validated in Phase 3; Bartender's full tri-state (green/yellow/red) validated in Phase 4
- [x] Runs on a local home server on the home network; no login/accounts — open kiosk-style access for all three interfaces — Patron kiosk lockdown (fullscreen, wake-lock, 90s inactivity timeout back to browse grid) validated in Phase 4; Bartender/Barback already open-access with no lockdown needed

- [x] Live shared inventory across all three interfaces via Socket.IO push + TanStack Query invalidation — inventory changes and order status changes propagate without manual refresh — Validated in Phase 3 (SYNC-01) and Phase 4 (SYNC-02)
- [x] Containerized deployment: Dockerfile + docker compose file so the server (and all three built frontend bundles) run as a single container on the home server — Validated in Phase 5; deployed and confirmed live on the actual production target (Ubuntu VM on Proxmox) via 10/10 passing UAT tests, including a real container recreate persistence check and a real GHCR CI publish
- [x] AI-assisted recipe import: owner can create a recipe via URL paste, photo (camera or library), or manual entry; Claude (structured extraction / Vision) returns a per-field-confidence prefill for review before saving, and every failure mode degrades to a dismissible alert with no lost form progress — Validated in Phase 7 (RECIPE-AI-01..05, 16/16 UAT passed, threats_open: 0)
- [x] AI-assisted bottle photo recognition: owner photographs a bottle from their phone, Claude Vision identifies it (name, category, and other identifiable details) and prefills the add-ingredient form for review/confirmation before saving — replaces UPC barcode scanning — Validated in Phase 6 (BOTTLE-01..05)
- [x] AI bottle web-lookup verification: Claude's native web-search tool cross-checks the label read against real product info in the same Vision call, shows a side-by-side reconciliation UI when they disagree (owner picks which value to keep, never a silent override), fetches an official product photo with SSRF guards, and offers an owner-triggered backfill pass over already-inventoried ingredients — Validated in Phase 8 (BOTTLE-WEB-01..06)
- [x] Ingredient record field split: ABV/Volume-Size/Tasting-Notes/Notes as four distinct optional fields (replacing one combined note field), shared by both manual and AI-prefilled Add/Edit Ingredient forms, plus a source-honesty badge (web-verified vs. label-only) — Validated in Phase 8

### Active

- [ ] AI-assisted patron recommendations: when a requested/desired drink can't be made, suggest a makeable alternative the patron would likely enjoy, using Claude API — deferred, not part of v1.2
- [ ] Ingredient substitution metadata: each ingredient can carry a flat list of substitutes, with an optional per-recipe-line override
- [ ] Recipe-line preferred pick: a category-level recipe line can carry an optional preferred-brand pointer, informational only
- [ ] AI-assisted substitution suggestions for the bartender/barback: when a recipe is missing an ingredient, suggest a reasonable substitution from what's in stock, using the new substitute metadata
- [ ] Hierarchical ingredient categories: parent/child category structure (e.g. Apple Brandy under Brandy) so a recipe calling for the parent accepts any child
- [ ] AI bottle-recognition improvements: better tasting-notes extraction, AI-driven assignment into the new granular category taxonomy
- [ ] Category backfill pass: owner-triggered re-categorization of existing inventory into the new taxonomy
- [ ] MCP server exposing the recipe/ingredient/category/glassware API to Claude Code (or any MCP client), so the owner can send a recipe link, pasted recipe, or YouTube video and have a recipe created, or add/edit ingredients, without opening the Barback UI — descoped from v1.1 Phase 7 in favor of in-app recipe creation; pulled into v1.2
- [ ] Alphabetical sorting: bottle list and recipe list sorted alphabetically across Barback, Bartender, and Patron

### Out of Scope

- User accounts / authentication — home network only, trusted users, adds friction with no real benefit — reconsider only if the app is ever exposed outside the home network
- Payments / billing — friends and family, not a commercial bar
- Seeded/imported open cocktail dataset (e.g. TheCocktailDB) — owner wants to build their own curated recipe collection, possibly revisit later if manual entry proves too slow
- Dedicated physical barcode scanner hardware — camera-based scanning in-browser covers this; revisit only if camera scanning proves unreliable
- UPC barcode scanning / UPC database lookup — most UPC databases with usable alcohol coverage are paid/rate-limited; replaced with AI photo-based bottle recognition (Claude Vision), which needs no third-party database at all

## Context

- Reference design: two photos of an existing tablet cocktail-menu app (dark navy background, orange neon accents, left icon rail for categories like Cocktails/Wine/Beer/Spirits/Luxury, drink cards with name/price/flavor-tag triplet, tap-through detail view with photo, description, and origin story). This is the direct visual/UX reference for the Patron interface.
- Collection size: roughly medium — ~50-100 bottles/ingredients, ~100+ cocktail recipes expected over time.
- Hardware: Patron interface on an iPad (likely wall-mounted or bar-mounted), Bartender interface on a second iPad behind the bar, Barback/inventory tasks (including AI-assisted bottle photo capture) done from the owner's phone. All interfaces are browser-based to stay flexible across these devices.
- AI: Claude API is the chosen provider for all AI-assisted features (recommendations, substitutions, recipe-image parsing).
- Deployment: runs on a local home server on the home network — no dependency on internet access for core features to work; AI features will need internet access for the Claude API specifically. Confirmed production target (as of Phase 5): an Ubuntu VM on a Proxmox host, managed via Dockge — not a Raspberry Pi, despite "Pi" being used as shorthand in earlier planning docs (ROADMAP.md/CLAUDE.md). This means no ARM64/cross-compilation concerns; the single-arch `linux/amd64` GHCR image already matches the deploy target.

### v1.0 Shipped State (2026-08-19)

- Codebase: pnpm monorepo — `apps/server` (Fastify + Drizzle/better-sqlite3 + Socket.IO), `apps/barback`, `apps/patron`, `apps/bartender` (React 19 + Vite + antd, dark theme), `packages/shared` (Zod contracts). ~15,900 LOC TypeScript across 338 commits over 10 days (2026-08-09 → 2026-08-19).
- All 31 v1 requirements shipped and verified across 5 phases (4 integer + 1 inserted urgent phase, 31 plans, 69 tasks).
- Two debug sessions from Phase 2 (recipe-save 400 on every save; stale makeable badge after stock toggle) were root-caused during Phase 2 and fixed in later gap-closure plans (02-07, 02-08) — confirmed still fixed in the shipped code at milestone close.

### v1.1 Shipped State (2026-08-31)

- Codebase: ~35,600 LOC TypeScript, up from ~15,900 at v1.0 — growth driven mostly by the three AI integration phases (bottle recognition, web-lookup verification, recipe creation) and their test suites.
- All 22 v1.1 requirements shipped and verified across 4 phases (5, 6, 7, 8 — 15 plans, 36 tasks), 2026-08-20 → 2026-08-29.
- Deployed live on production (Ubuntu VM on Proxmox via Dockge) with a working GHCR CI/CD publish pipeline.
- Known tech debt carried forward: the v1.0 WAL-lock race in `pnpm --filter server test` (still open, documented below and in STATE.md Deferred Items) plus a new, pre-existing (not v1.1-caused) `staticBundleFreshness.test.ts` failure mode in worktrees with no built frontend `dist/` — both non-blocking, acknowledged at this milestone close.
- One resolved debug session during v1.1 (`youtube-url-import-fails` — Readability found no article text on YouTube's JS-hydrated watch pages; fixed with a YouTube-specific description-extraction path, regression-tested) — see `.planning/debug/knowledge-base.md`.

## Constraints

- **Tech stack**: Browser-based UI across all three interfaces (iPad Safari + phone browser) — no native app builds
- **Network**: Runs on local home network; local server must be reachable from all three devices without needing internet, except for AI calls
- **AI provider**: Claude API only, for recommendations, substitutions, recipe-image parsing, and bottle-photo recognition
- **Access model**: No authentication anywhere — must not require login friction for guests using the Patron screen

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Three separate interfaces (Patron, Bartender, Barback) sharing one inventory backend | Matches the three real roles/devices in use; keeps each screen focused on its job | ✓ Good — shipped v1.0, all three apps share one Fastify/SQLite backend cleanly |
| No user accounts/login | Home network, trusted friends/family, no commercial concerns | ✓ Good — kiosk-style access worked as intended, no friction reported |
| Build recipe collection manually (no seeded dataset) | Owner wants a curated, personal recipe set rather than a generic imported database | ✓ Good — Validated in Phase 2 |
| Camera-based UPC scanning in-browser, no dedicated scanner hardware | Avoids extra hardware purchase/setup; modern phone/tablet cameras handle this well | ⚠️ Revisit — superseded before build: most UPC databases with usable alcohol coverage are paid/rate-limited, so this was replaced with AI photo-based bottle recognition instead of ever being built |
| AI photo-based bottle recognition (Claude Vision) replaces UPC scanning for adding inventory | UPC database coverage for alcohol is poor and mostly paywalled; Claude Vision needs no third-party database and the app already uses Claude for recipe-photo parsing, so this reuses an established pattern | ✓ Good — Validated in Phase 6, extended with web-search verification in Phase 8 |
| Claude API for all AI features | Chosen provider for recommendations, substitutions, recipe photo/screenshot parsing, and bottle-photo recognition | ✓ Good — bottle recognition (Phase 6), web-lookup verification (Phase 8), and recipe extraction (Phase 7) all shipped on Claude Sonnet 5 |
| Local home server deployment | No need for internet dependency on core features; keeps data private and on-premises | ✓ Good — no internet dependency for any core v1.0 feature |
| Patron order flow supports both browsing-only and full order submission to bartender queue | Owner wants flexibility — sometimes just look up a drink, sometimes place a real order | ✓ Good — Validated in Phase 4 |
| Recipe ingredient lines can lock to one specific, non-substitutable ingredient (not just a category) | Booze categories are naturally substitutable, but mixers like lemon vs. lime juice are not — a plain category match was too coarse | ✓ Good — Validated in Phase 2.1, tri-state (green/yellow/red) makeable status works as intended |
| Bottom tab bar + full-screen add/edit/detail flows replacing modal-on-modal navigation (Barback) | Stacked modals became unwieldy as Barback's flows grew; a persistent bottom tab bar with full-screen views is a clearer mobile navigation model | ✓ Good — Validated in Phase 2.1 |
| Socket.IO for live cross-screen sync (inventory + order status) rather than polling | Kiosk iPads sleep/lock/roam wifi — Socket.IO's reconnect handling avoids silent staleness that plain polling risks | ✓ Good — Validated in Phase 3 (SYNC-01) and Phase 4 (SYNC-02) |
| Patron screen runs kiosk-locked (fullscreen + wake-lock + inactivity timeout back to browse) | Wall-mounted, unauthenticated tablet needs to behave like an appliance, not a browser tab that can be backgrounded or left on a stale screen | ✓ Good — Validated in Phase 4 |
| Multi-stage Dockerfile: fresh `pnpm install --prod --filter` in the runtime stage, not `pnpm prune --prod` + cross-stage `node_modules` copy | The prune+copy approach (original Phase 5 plan) silently dropped `fastify` at runtime on first real deployment (`ERR_MODULE_NOT_FOUND`) — pnpm's workspace symlink tree didn't survive the prune+copy reliably. A fresh scoped install in the runtime stage avoids the whole class of cross-stage symlink-integrity risk | ✓ Good — fixed and confirmed working via live Dockge deployment |
| `docker-entrypoint.sh` auto-runs `drizzle-kit push --force` on container start, but only when the database has zero tables | A fresh `docker compose up -d` created an empty SQLite file but never initialized its schema — every query failed ("Couldn't load inventory"). Scoped strictly to the empty-DB case so it never risks altering/losing data on an already-initialized deployment; schema evolution on existing data stays a manual step, same as local dev | ✓ Good — fixed and confirmed working live; new image self-initializes on a genuinely fresh deploy |
| CI test-server sockets bind explicitly to `host: '127.0.0.1'` | `app.listen({ port: 0 })` with no host can bind IPv6-only on a GitHub Actions runner while the test client hardcodes `127.0.0.1`, hanging past any hook timeout instead of failing fast — root cause of the first two failed CI runs | ✓ Good — fixed, CI green since |
| Production deploy target is an Ubuntu VM on Proxmox, not a Raspberry Pi | User corrected this directly after Phase 5 shipped; earlier planning docs used "Pi" as shorthand from the janus-console pattern this phase was modeled on | ✓ Confirmed — no ARM/cross-compile handling needed, matches the single-arch amd64 image already built |
| Recipe extraction carries per-field confidence flags (not one overall banner) so owner review can be targeted at the specific fields Claude was unsure about | A single banner forces the owner to re-check every field; per-field flags (amber border/row tint, cleared on edit) point directly at what needs a second look | ✓ Good — Validated in Phase 7, reused across both URL and photo extraction paths |
| Import from URL / Scan Photo are Popover-triggered actions on the existing Add Recipe form, never a Modal | Keeps the extraction flow inline with manual entry rather than a separate modal workflow; matches Phase 6's bottle-recognition UX precedent | ✓ Good — Validated in Phase 7 |
| Server-side SSRF-safe fetch (private/reserved-range blocking, per-redirect-hop re-validation, streaming size cap) guards the owner-supplied recipe URL before it's ever fetched | The URL-extraction endpoint makes an outbound request on the server's behalf from arbitrary owner input — a classic SSRF surface that needed hardening, not just a happy-path fetch | ✓ Good — Validated in Phase 7, threats_open: 0 |
| Bottle web-lookup uses Claude's native `web_search_20250305` tool in the same Vision API call, rather than a separate lookup step/service | One call keeps label-read and web-verification atomic (same request, same model turn) instead of orchestrating two round-trips and reconciling their results client-side | ✓ Good — Validated in Phase 8 |
| Web-lookup disagreements are surfaced via a side-by-side reconciliation UI (owner picks label vs. web value per field) rather than auto-preferring either source | Label read and web search can each be wrong in different ways (blurry label vs. a wrong product match); the owner has ground truth (they're holding the bottle) and should never have a value silently overridden | ✓ Good — Validated in Phase 8, D-01 "never silent override" held through both the scan flow and the backfill pass |
| Ingredient combined note field split into ABV / Volume-Size / Tasting Notes / Notes, shared by manual and AI-prefilled forms | The web-lookup and label-read pipelines return distinct structured fields (ABV, volume, tasting notes); cramming them into one free-text note field would lose the structure the AI extraction already provides | ✓ Good — Validated in Phase 8, additive-only migration, legacy `note` field left untouched |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-09-03 after starting v1.2 milestone*
