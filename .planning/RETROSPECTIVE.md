# Project Retrospective

*A living document updated after each milestone. Lessons feed forward into future planning.*

## Milestone: v1.0 — MVP

**Shipped:** 2026-08-19
**Phases:** 5 (4 planned + 1 inserted urgent) | **Plans:** 31 | **Tasks:** 69

### What Was Built
- Barback: full mobile-first inventory management (add/edit/toggle-stock/search/filter bottles and categories) with a swipe-to-toggle gesture and deferred-commit undo
- Recipe collection and a server-side tri-state (green/yellow/red) makeable engine, with per-line specific-ingredient locking distinct from category-level substitution
- A full Barback navigation rebuild (Phase 2.1, inserted mid-milestone): bottom tab bar, full-screen add/edit/detail flows, and a single autocomplete-with-inline-create picker pattern replacing static dropdowns everywhere
- Patron browse experience matching the dark-neon reference design, with live Socket.IO sync so inventory changes propagate without refresh
- Bartender console: recipe lookup, live order queue with new → in progress → done lifecycle, batching, and elapsed-time tickets
- Cross-screen order flow: Patron submits an order (with optional "who's this for"), it appears live in Bartender's queue, and status changes propagate both directions
- Patron kiosk lockdown: fullscreen, wake-lock, and inactivity timeout back to the browse grid

### What Worked
- Vertical-slice phasing (pairing a backend capability with the UI that exposes it, e.g. Phase 2's recipe CRUD + makeable engine together) meant every phase produced something immediately demonstrable rather than a backend-only or UI-only phase
- The debug-session workflow (find_root_cause_only mode) cleanly separated root-causing from fixing — both Phase 2 UAT bugs (recipe save 400, stale makeable badge) were root-caused with high-confidence evidence chains, then closed by dedicated gap-closure plans (02-07, 02-08) in the same phase
- Established cross-entity TanStack Query invalidation pattern (a mutation that changes data another query key derives from must invalidate both keys) was consistently applied once discovered, and audit at milestone close confirmed it held even for the one historical outlier (useToggleStock)
- Decimal phase insertion (Phase 2.1) cleanly absorbed a scope change (recipe UI navigation rebuild) without disrupting phase numbering or requiring a rewrite of the roadmap

### What Was Inefficient
- Two debug sessions (recipe-save-fails-connection, stale-makeable-badge) were root-caused and fixed via later plans, but their debug session files were never updated to `status: resolved` — this created false "open work" signal at milestone close that required manual verification against git history to clear
- A known flaky-test race condition (WAL lock contention between parallel Vitest workers sharing the production db file's module-level pragma call) was correctly identified and deferred in Phase 01 but never revisited before v1.0 shipped — low-risk since it doesn't affect correctness, but is exactly the kind of test-infra debt that compounds if untouched into v1.1

### Patterns Established
- Full-screen views with a back action (not modals) for all add/edit/detail flows across every interface — established in Phase 2.1, should be the default going forward rather than reintroducing modals for new flows
- Single autocomplete-with-inline-create field pattern for any picker (category, glassware, ingredient, tag) — replaces static `<Select>` dropdowns project-wide
- Server-side makeable/status computation is the sole source of truth everywhere — no screen independently recomputes it, and order submission re-validates server-side rather than trusting client-cached state

### Key Lessons
1. When a debug session's root cause gets fixed by a later plan (not the debugging session itself), explicitly go back and mark the debug file `status: resolved` with the fixing commit — otherwise it surfaces as false open work at the next milestone-close audit.
2. Deferred tech debt with a clear "why it's safe to defer" note (like the WAL-lock race) is fine to carry across a milestone boundary, but should get an explicit decision (fix now vs. carry again) at each milestone close rather than silently rolling forward.
3. Decimal phase insertion is a good tool for absorbing urgent scope changes mid-milestone without roadmap churn — worth using again if v1.1 surfaces a similar "this needs to happen now, out of sequence" need.

### Cost Observations
- Sessions: multiple sessions across 2026-08-09 to 2026-08-19 (10 days)
- Notable: 338 commits, ~15,900 LOC TypeScript, 359 files touched in the milestone's full diff — high plan-to-commit density suggests the TDD RED/GREEN-per-task convention (seen throughout SUMMARY.md decisions) kept changes well-scoped

---

## Milestone: v1.1 — AI Vision & Deploy

**Shipped:** 2026-08-31
**Phases:** 4 (5, 6, 7, 8) | **Plans:** 15 | **Tasks:** 36

### What Was Built
- Docker Containerization: multi-stage Dockerfile + compose.yml packaging the full monorepo into one image, deployed live to the actual production target (Ubuntu VM on Proxmox via Dockge), with a GHCR CI/CD publish pipeline
- AI Bottle Photo Recognition: owner photographs a bottle, Claude Vision extracts structured data and prefills the add-ingredient form, with HEIC-to-JPEG client-side conversion and graceful manual-entry fallback — fully replacing UPC barcode scanning
- AI Bottle Web Lookup & Verification: extended bottle recognition with Claude's native `web_search_20250305` tool in the same Vision call, a side-by-side reconciliation UI (owner picks label vs. web value, never a silent override), official product photo fetch with SSRF guards, and an owner-triggered backfill pass over existing inventory
- AI Recipe Creation: recipes can be created by URL paste, photo (camera or library), or manual entry, with per-field confidence flagging (not one overall banner) that clears on edit, and SSRF-safe fetch hardening for the URL path
- Ingredient data model split: one combined note field became four (ABV, Volume/Size, Tasting Notes, Notes), shared by manual and AI-prefilled forms, plus a source-honesty badge

### What Worked
- Reusing Phase 6's Claude Vision + structured-output pattern (schema, prompt-building, prefill-mapping) directly in Phase 7 (recipe extraction) and Phase 8 (web-lookup) meant each subsequent AI phase was materially cheaper than the first — the pattern, not just the code, transferred
- Per-field confidence flagging (established in Phase 7, foreshadowed by Phase 6/8's reconciliation UI) consistently beat a single overall-confidence banner for pointing the owner at exactly what needs review
- Threat modeling at plan time (Phase 7's SSRF-safe fetch, `<threat_model>` blocks in PLAN.md) meant the milestone-close security gate short-circuited at ASVS L1 grep-depth with zero new auditor spawns needed — the threats were already closed by the time verification ran
- Phases shipped out of strict numeric order (Phase 8 completed 2026-08-23, before Phase 7 completed 2026-08-29) with no coordination problems — each phase's dependencies were on Phase 6, not on each other, so parallel/reordered execution was safe by construction

### What Was Inefficient
- REQUIREMENTS.md's traceability table for BOTTLE-01..05 (Phase 6) was never flipped from Pending to Complete when Phase 6 shipped — discovered only at milestone close when a `/gsd-plan-phase 8` attempt surfaced that Phase 8 was already Complete and prompted a milestone-readiness check. A phase's own transition should always update REQUIREMENTS.md's traceability row, not just its own requirements-completed frontmatter — this is the second time in this project a phase's paperwork lagged its actual shipped state (BOTTLE-WEB-01..06 had the same gap, caught and fixed by a dedicated quick task 260826-n40).
- A `git stash --include-untracked` was run in error during Phase 07-01 execution (a destructive-git-prohibition violation) while investigating an unrelated worktree-identity discrepancy — recovered cleanly (inspected before popping, confirmed no data loss), but is a reminder that worktree-identity confusion during parallel/background execution is a real risk surface worth a preflight check, not just careful recovery after the fact.
- Multiple phases (03/04-era carried debt, 07-01) hit the same "fresh worktree has no built `packages/shared/dist/` or frontend `dist/` output" issue, each time re-discovered and worked around locally rather than fixed once at the tooling level — worth a `pnpm --filter @my-bar/shared build` (and frontend builds) preflight step for fresh worktree checkouts, or a `staticBundleFreshness.test.ts` skip-when-absent fix, so this stops costing a rediscovery each time.

### Patterns Established
- Per-field confidence (`lowConfidenceFields: string[]`) as the standard shape for any AI-extraction result requiring owner review, superseding a single "low confidence" banner project-wide
- SSRF-safe outbound fetch (private/reserved-range blocking including IPv6, per-redirect-hop re-validation, streaming size cap with early cancellation) as the required shape for any server-side fetch of an owner-supplied URL
- Web-search-verified AI recognition never silently overrides a label/user-supplied value — always a side-by-side reconciliation UI, established in Phase 8 and immediately generalizable to any future "AI cross-checks something the owner already told us" feature
- A single reusable `extractXViaVision`/`mapExtractionToPrefill`/`buildXExtractionPrompt` function triple, first established in Phase 6, is the template for adding a new Claude Vision/structured-output extraction pipeline — Phase 7's recipe extraction and Phase 8's web-lookup both followed this shape directly

### Key Lessons
1. When a phase completes, its transition step must update REQUIREMENTS.md's traceability table in the same commit — this project has now hit the same "shipped but still marked Pending" paperwork gap twice (Phase 6, then Phase 8/BOTTLE-WEB before a quick-task fix), and both times it was caught by accident at a later boundary rather than by the transition workflow itself.
2. A worktree-shared build artifact gap (`packages/shared/dist/`, frontend `dist/`) that has now surfaced in at least two separate phases' Issues Encountered sections is tech debt worth fixing at the tooling level (a preflight build step or a graceful-skip test), not re-discovering per phase.
3. Out-of-order phase completion is safe when dependencies are declared accurately in ROADMAP.md (`Depends on:`) — Phase 8 shipping before Phase 7 caused no issues because both only depended on Phase 6, never on each other.

### Cost Observations
- Sessions: multiple sessions across 2026-08-20 to 2026-08-31 (11 days, including the milestone-close session)
- Model mix: sonnet (planner/executor), haiku (researcher/checker) per this project's `budget` model profile
- Notable: codebase grew from ~15,900 to ~35,600 LOC TypeScript (+124%) in 4 phases — most of that growth is the three AI-integration phases and their test suites, not the Docker phase

---

## Cross-Milestone Trends

### Process Evolution

| Milestone | Sessions | Phases | Key Change |
|-----------|----------|--------|------------|
| v1.0 | multiple | 5 (4 + 1 inserted) | Initial milestone — vertical-slice phasing, decimal phase insertion, TDD RED/GREEN task convention established |
| v1.1 | multiple | 4 (5, 6, 7, 8) | First milestone with AI-integration phases (Claude Vision/web-search/structured-extraction); threat-model-at-plan-time paid off at security gate; requirements traceability paperwork lag surfaced twice |

### Cumulative Quality

| Milestone | Tests | Coverage | Zero-Dep Additions |
|-----------|-------|----------|-------------------|
| v1.0 | 333+ (per Phase 4 verification) | not separately tracked | — |
| v1.1 | 176+ (Phase 7 server suite alone) | not separately tracked | @mozilla/readability, jsdom, heic2any, piexifjs |

### Top Lessons (Verified Across Milestones)

1. Mark debug sessions `resolved` the moment their root cause is actually fixed, even if the fix lands in a different plan than the one that diagnosed it.
2. A phase's transition step must update REQUIREMENTS.md's traceability table in the same commit that marks the phase complete — confirmed twice now (v1.1 Phase 6, and Phase 8/BOTTLE-WEB before its quick-task fix) as a recurring paperwork gap, not a one-off.
