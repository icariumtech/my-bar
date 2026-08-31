---
phase: 7
slug: ai-recipe-creation
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-08-25
---

# Phase 7 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest 2.x (existing project convention) |
| **Config file** | apps/server/vitest.config.ts (existing) |
| **Quick run command** | `npm test -- apps/server/src/routes/recipes.test.ts --run` |
| **Full suite command** | `npm test -- apps/server --run` |
| **Estimated runtime** | ~10-15s (quick), ~30-60s (full) |

---

## Sampling Rate

- **After every task commit:** Run `npm test -- apps/server/src/routes/recipes.test.ts --run`
- **After every plan wave:** Run `npm test -- apps/server --run`
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 60 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 07-04-T1 | 04 | 3 | RECIPE-AI-01 | — | Manual entry form unchanged | integration | `npm test -- recipes.test.ts -t "POST /api/recipes"` | ✅ Existing (Phase 2) | ⬜ pending |
| 07-01-T2 | 01 | 1 | RECIPE-AI-02 | T-07-01 | Server-side URL fetch rejects private/reserved IPs, re-validates on each redirect hop | integration | `npm test -- recipes.test.ts -t "extract-from-url"` | ❌ Wave 0 | ⬜ pending |
| 07-02-T1 | 02 | 2 | RECIPE-AI-03 | — | Photo sent to Claude Vision via base64, structured output validated by Zod | integration | `npm test -- recipes.test.ts -t "extract-from-photo"` | ❌ Wave 0 | ⬜ pending |
| 07-01-T2 | 01 | 1 | RECIPE-AI-04 | — | Extraction response prefills form fields correctly (ingredients, quantities, units, category, method, glassware, garnish) | unit | `npm test -- recipes.test.ts -t "prefill shape"` | ❌ Wave 0 | ⬜ pending |
| 07-01-T3 | 01 | 1 | RECIPE-AI-05 | T-07-04 | Extraction failure/low-confidence returns error/warning without discarding form progress | integration | `npm test -- recipes.test.ts -t "extraction failure"` | ❌ Wave 0 | ⬜ pending |
| 07-01-T3 | 01 | 1 | RECIPE-AI-02 | T-07-01 / T-07-02 | `isPrivateOrReservedIp()` / `resolveHostIsPrivate()` block RFC1918, loopback, link-local, IPv4-mapped IPv6, metadata endpoint (169.254.169.254) | unit | `npm test -- ssrfValidation.test.ts` | ❌ Wave 0 (new file) | ⬜ pending |
| 07-01-T3 | 01 | 1 | RECIPE-AI-02 | T-07-03 | Readability-based HTML-to-text extraction falls back gracefully when no article detected | unit | `npm test -- htmlToText.test.ts` | ❌ Wave 0 (new file) | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

*Task IDs above are the real task IDs from PLAN.md (`{phase}-{plan}-T{n}`), assigned by the planner; the Requirement/Secure-Behavior/Command mapping is preserved unchanged from the original seed. RECIPE-AI-04's frontend-side prefill/error-handling and per-field confidence-flag behaviors additionally land in Plan 07-04's Tasks 1-3 (`apps/barback/src/components/views/AddEditRecipeView.test.tsx`), and RECIPE-AI-04's low-confidence row tint in Plan 07-03's Tasks 1-2 (`IngredientPicker.test.tsx`/`IngredientListForm.test.tsx`) — not restated as separate rows here since this table's Requirement column tracks the backend contract, and 07-01/07-02's PLAN.md files own the authoritative per-task test breakdown.*

---

## Wave 0 Requirements

- [ ] `apps/server/src/routes/recipes.test.ts` § "POST /api/recipes/extract-from-url" — covers RECIPE-AI-02 (URL fetch + SSRF validation + Readability + Claude extraction)
- [ ] `apps/server/src/routes/recipes.test.ts` § "POST /api/recipes/extract-from-photo" — covers RECIPE-AI-03 (photo base64 + Claude Vision + per-field confidence parsing)
- [ ] `apps/server/src/routes/recipes.test.ts` § "Extraction failure cases" — covers RECIPE-AI-05 (URL not a recipe, photo unreadable, malformed HTML)
- [ ] `apps/server/src/utils/ssrfValidation.test.ts` [NEW] — unit tests for `isPrivateOrReservedIp()` and `validateIpNotPrivate()` covering IPv4 + IPv6 ranges, DNS resolution, bypass attempts
- [ ] `apps/server/src/utils/htmlToText.test.ts` [NEW] — unit tests for Readability integration, fallback on no-article, malformed HTML edge cases
- [ ] Mock Anthropic client setup in recipes.test.ts (reuse pattern from bottles.test.ts) to avoid live API calls during testing

**Existing test infrastructure:** `recipes.test.ts` exists (from Phase 2) and uses vitest + Fastify `.inject()`; reuse this file to add the new extraction endpoint tests. No new test config needed.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Photo capture UX on iPad Safari (camera permission, orientation) | RECIPE-AI-03 | Requires physical device + camera hardware, not simulatable in vitest | Open Barback screen on iPad Safari, tap "photo" recipe entry, grant camera permission, capture a cookbook page, confirm form prefills |
| Per-field low-confidence visual flagging (amber borders/row tints) | RECIPE-AI-04, RECIPE-AI-05 | Visual/UX judgment call not asserted by DOM snapshot tests in this phase's scope | Extract a recipe with an intentionally ambiguous/blurry photo, confirm low-confidence fields are visually distinguishable and editable |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 60s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
