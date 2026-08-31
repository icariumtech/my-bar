---
phase: 08-ai-bottle-web-lookup-verification
plan: 02
subsystem: api
tags: [fastify, drizzle, zod, ingredients, tdd]

requires:
  - phase: 08-ai-bottle-web-lookup-verification (plan 01)
    provides: ingredients table's 5 new nullable columns + shared ingredientInput/ingredient/ingredientPatch Zod schemas
provides:
  - "/api/ingredients GET/POST/PATCH/PATCH-stock read+write abv/volume/tastingNotes/notes/productPhoto"
  - "seed.ts's Bombay Sapphire Gin row demonstrating realistic abv/volume/tastingNotes values"
affects:
  - Plan 08-03 (AddEditIngredientView.tsx form submit — now has a real backend contract to save against)

actuals:
  tokens: 2032
  tasks: 2
  commits: 3

tech-stack:
  added: []
  patterns:
    - "Conditional-write PATCH pattern (`...(patch.field !== undefined && { field: patch.field })`) extended uniformly to all 5 new fields, mirroring the existing `note` field exactly"

key-files:
  created: []
  modified:
    - apps/server/src/routes/ingredients.ts
    - apps/server/src/routes/ingredients.test.ts
    - apps/server/src/db/seed.ts

key-decisions:
  - "None beyond the plan's own instructions — implemented exactly as specified, additive-only, note field never touched"

patterns-established:
  - "Every select projection in ingredients.ts now consistently includes all 10 ingredient columns (5 legacy + 5 new) — future fields should extend the same 4 projection objects together, not just the one route being changed"

requirements-completed: [D-08, D-09]

coverage:
  - id: D1
    description: "POST/PATCH/GET /api/ingredients persist and return abv/volume/tastingNotes/notes/productPhoto, defaulting to null when omitted, leaving legacy note untouched"
    requirement: "D-08"
    verification:
      - kind: unit
        ref: "apps/server/src/routes/ingredients.test.ts#creates an ingredient with abv/volume/tastingNotes/notes present in the response"
        status: pass
      - kind: unit
        ref: "apps/server/src/routes/ingredients.test.ts#creates an ingredient omitting the 5 new fields and returns them as null"
        status: pass
      - kind: unit
        ref: "apps/server/src/routes/ingredients.test.ts#round-trips a productPhoto base64 string unchanged through POST -> GET"
        status: pass
      - kind: unit
        ref: "apps/server/src/routes/ingredients.test.ts#patches only tastingNotes, leaving name/category/note/abv/volume/notes unchanged"
        status: pass
    human_judgment: false
  - id: D2
    description: "Seed data demonstrates the new fields with realistic sample values for local manual spot-checking, without disturbing the existing note value"
    requirement: "D-09"
    verification:
      - kind: other
        ref: "manual scratch-DB db:seed run + PRAGMA-style SELECT abv, volume, tasting_notes FROM ingredients — confirmed non-null realistic values"
        status: pass
    human_judgment: false

duration: 12min
completed: 2026-08-23
status: complete
---

# Phase 8 Plan 2: Ingredient CRUD Field Wiring Summary

Extended all four `/api/ingredients` select projections, the POST insert, and the PATCH conditional-set block to persist and return `abv`/`volume`/`tastingNotes`/`notes`/`productPhoto`, giving Plan 08-03's shared Add/Edit Ingredient form a real, tested backend contract while leaving the legacy `note` field completely untouched.

## Performance

- **Duration:** 12 min
- **Started:** 2026-08-23T16:40:00Z (approx)
- **Completed:** 2026-08-23T16:52:00Z (approx)
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments
- `GET /api/ingredients`, and the post-write selects in `POST`, `PATCH`, and `PATCH /:id/stock`, all now project the 5 new columns alongside the existing 5, so every response shape is consistent across all four routes
- `POST /api/ingredients` writes all 5 new fields on insert (defaulting to `null` when the request omits them)
- `PATCH /api/ingredients/:id` writes each new field only when present in the request body — the exact same conditional-write pattern already used for `note`/`name`/`categoryId`, so a PATCH that omits these fields (as Plan 08-03's form will do once it stops sending `note`) never accidentally clears them
- `seed.ts`'s single seeded ingredient (Bombay Sapphire Gin) now demonstrates realistic `abv`/`volume`/`tastingNotes` values for local manual spot-checking, with `notes`/`productPhoto` correctly left `null`

## Task Commits

Each task was committed atomically (Task 1 followed TDD RED → GREEN):

1. **Task 1 RED: add failing tests for new ingredient fields** - `04eb5b5` (test)
2. **Task 1 GREEN: persist and return new ingredient fields on /api/ingredients** - `cd6205a` (feat)
3. **Task 2: seed data demonstrating the new ingredient fields** - `cf3d955` (feat)

_Note: no REFACTOR commit was needed — the GREEN implementation required no post-hoc cleanup._

## Files Created/Modified
- `apps/server/src/routes/ingredients.ts` - Added the 5 new fields to all 4 select projections, the POST insert, and the PATCH conditional-set block
- `apps/server/src/routes/ingredients.test.ts` - Added 4 new tests covering POST round-trip (present + omitted-as-null), productPhoto round-trip through GET, and PATCH-one-field-only behavior; all pre-existing `note`-based tests untouched and still green
- `apps/server/src/db/seed.ts` - Bombay Sapphire Gin seed row now also sets `abv: '40%'`, `volume: '750ml'`, `tastingNotes: 'Juniper-forward, citrus finish'`

## Decisions Made
None - followed plan as specified. Field names, conditional-write pattern, and null-default behavior all matched the plan's explicit instructions exactly.

## Deviations from Plan

None - plan executed exactly as written. One pre-existing environment quirk was encountered and worked around without modifying any plan-scoped file:

- `packages/shared`'s `dist/` output was stale/missing in this fresh worktree (same non-deviation note as Plan 08-01's SUMMARY — `dist/` is gitignored and `apps/server` resolves `@my-bar/shared` via its built output, not `src/`). Ran `pnpm --filter @my-bar/shared run build` before the first test run; no commit required since `dist/` is gitignored.

## Issues Encountered

`pnpm --filter @my-bar/server test` (full suite, not scoped to `ingredients.test.ts`) shows 2 pre-existing failures in `staticBundleFreshness.test.ts` (bartender frontend `dist/` staleness check) — unrelated to this plan's file scope (`apps/bartender/dist` doesn't exist at all in this worktree, since no frontend build has run here). Confirmed pre-existing and out of scope per the deviation rules' scope boundary; not fixed. The plan's own `<verification>` section only requires `ingredients.test.ts` (28/28 pass) and `pnpm --filter @my-bar/server run build` (clean) — both pass.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

Plan 08-03 (AddEditIngredientView.tsx) can now save all 5 new fields through the existing `/api/ingredients` POST/PATCH endpoints without any further backend changes. `packages/shared/src/ingredient.ts`'s `ingredientInput`/`ingredient`/`ingredientPatch` schemas (Plan 08-01) are the single source of truth the frontend form and this backend route both already share — no drift possible between them.

## Self-Check: PASSED

- FOUND: apps/server/src/routes/ingredients.ts (modified)
- FOUND: apps/server/src/routes/ingredients.test.ts (modified)
- FOUND: apps/server/src/db/seed.ts (modified)
- FOUND commit 04eb5b5: test(08-02): add failing tests for new ingredient fields
- FOUND commit cd6205a: feat(08-02): persist and return new ingredient fields on /api/ingredients
- FOUND commit cf3d955: feat(08-02): seed data demonstrating the new ingredient fields

## TDD Gate Compliance

Task 1 (`tdd="true"`) followed the RED/GREEN cycle correctly:
- RED gate: commit `04eb5b5` (`test(08-02): ...`) — 4/28 `ingredients.test.ts` assertions failed at this commit (the 4 new tests), 24 pre-existing assertions passed, confirmed before committing.
- GREEN gate: commit `cd6205a` (`feat(08-02): ...`) — all 28/28 tests pass, confirmed after committing.
- No REFACTOR commit was needed.

---
*Phase: 08-ai-bottle-web-lookup-verification*
*Completed: 2026-08-23*
