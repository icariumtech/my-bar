---
phase: 8
slug: ai-bottle-web-lookup-verification
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-08-23
---

# Phase 8 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 4.1.10 (existing, already configured) |
| **Config file** | `apps/server/vitest.config.ts` (Vitest default, part of Vite build) |
| **Quick run command** | `pnpm --filter @my-bar/server test` |
| **Full suite command** | `pnpm test` (runs all workspaces) |
| **Estimated runtime** | ~30 seconds |

---

## Sampling Rate

- **After every task commit:** Run `pnpm --filter @my-bar/server test` (routes/bottles.test.ts) and, for barback tasks, `pnpm --filter @my-bar/barback test` (AddEditIngredientView.test.tsx)
- **After every plan wave:** Run `pnpm test` (all workspaces)
- **Before `/gsd-verify-work`:** Full suite must be green, plus a live UAT scan on a real bottle
- **Max feedback latency:** ~30 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 08-TBD | TBD | TBD | D-02 (web search tool in same call) | — | `extractBottleViaVisionAndWeb()` uses `messages.create()` with `tools` parameter, not `messages.parse()` | unit | `pnpm --filter @my-bar/server test routes/bottles.test.ts -t "uses messages.create"` | ❌ W0 | ⬜ pending |
| 08-TBD | TBD | TBD | D-03 (graceful degradation — empty results) | — | Empty `web_search_tool_result.content: []` returns 200 with label-only fields intact | unit (mocked client) | `pnpm --filter @my-bar/server test routes/bottles.test.ts -t "degradation"` | ❌ W0 | ⬜ pending |
| 08-TBD | TBD | TBD | D-03 (graceful degradation — error) | — | `web_search_tool_result.error_code` returns 200, never 500 | unit (mocked client) | `pnpm --filter @my-bar/server test routes/bottles.test.ts -t "error_code"` | ❌ W0 | ⬜ pending |
| 08-TBD | TBD | TBD | D-01 (no silent override) | — | Response includes both label-read and web-derived values for any differing field; neither is dropped | unit | `pnpm --filter @my-bar/server test routes/bottles.test.ts -t "reconciliation"` | ❌ W0 | ⬜ pending |
| 08-TBD | TBD | TBD | D-08 (field split) | — | Response/schema exposes separate `abv`, `volume`, `tastingNotes`, `notes` fields instead of the combined `note` string | unit | `pnpm --filter @my-bar/server test routes/bottles.test.ts -t "field split"` | ❌ W0 | ⬜ pending |
| 08-TBD | TBD | TBD | D-06 (product photo stored) | — | `productPhoto` persists as a processed (blurred/recompressed) buffer via `fetchAndProcessProductPhoto()` | unit (mocked sharp + fetch) | `pnpm --filter @my-bar/server test utils/imageProcessing.test.ts` | ❌ W0 | ⬜ pending |
| 08-TBD | TBD | TBD | D-10 (source badge honesty) | — | "Verified online" renders only when `webSearchPerformed: true` and no error and results present; otherwise "Label only" | component (React) | `pnpm --filter @my-bar/barback test components/views/AddEditIngredientView.test.tsx -t "badge"` | ❌ W0 | ⬜ pending |
| 08-TBD | TBD | TBD | Schema migration | — | `drizzle-kit generate` produces valid SQL for the new ingredient columns; `drizzle-kit push` applies cleanly | manual | `pnpm --filter @my-bar/server run db:push` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky — Task IDs/Plan/Wave to be filled in once PLAN.md exists.*

---

## Wave 0 Requirements

- [ ] `apps/server/src/routes/bottles.test.ts` — extend Phase 6's existing tests with fixtures for D-02 (`messages.create` + tools), D-03 (empty results, error_code), D-01 (reconciliation), D-08 (field split), D-06 (photo buffer)
- [ ] `apps/server/src/utils/imageProcessing.test.ts` — new file; unit tests for `fetchAndProcessProductPhoto()` with mocked `fetch` + `sharp`
- [ ] `apps/barback/src/components/views/AddEditIngredientView.test.tsx` — extend Phase 6's existing tests with reconciliation UI + source-badge rendering assertions

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Drizzle schema migration applies cleanly | D-08 / D-06 | Migrations are deterministic SQL, not unit-testable in isolation — must run the real CLI against a real (test) SQLite file once | Run `pnpm --filter @my-bar/server run db:push` against a scratch DB copy; verify `ingredients` table has `abv`, `volume`, `tasting_notes`, `notes`, `product_photo` columns via `sqlite3 <db> ".schema ingredients"` |
| Live end-to-end scan quality | D-01 / D-02 / D-03 (per-field accuracy, per AI-SPEC.md Section 5) | Requires a real photo, real Claude API call, real web search — not mockable, and ground truth requires the physical bottle | Scan 2-3 real bottles from inventory (one clear label, one ambiguous/abbreviated), confirm reconciliation UI and badge behave as AI-SPEC.md Section 5 describes |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
