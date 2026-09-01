---
phase: quick
plan: 260901-f9a
subsystem: infra
tags: [docker, drizzle-orm, drizzle-kit, sqlite, migrations, entrypoint]

requires:
  - phase: 05-docker-containerization
    provides: docker-entrypoint.sh's table-count-gated schema push and the multi-stage Dockerfile it lives in
provides:
  - "apps/server/drizzle/ committed baseline migration + drizzle-kit bookkeeping (0000_baseline.sql, meta/_journal.json, meta/0000_snapshot.json)"
  - "apps/server/src/db/migrate.ts — drizzle-orm migrator entry point, compiled to apps/server/dist/db/migrate.js"
  - "docker-entrypoint.sh unconditional migrator invocation on every container start"
  - "Dockerfile runtime stage with drizzle-kit CLI/NODE_PATH workaround fully removed"
  - "Documented (not executed) production bootstrap runbook for the icarium/my-bar-app-1 deployment"
affects: [docker-containerization, production-deploy]

actuals:
  tokens: 6670
  tasks: 2
  commits: 2

tech-stack:
  added: []
  patterns:
    - "drizzle-orm migrate(db, { migrationsFolder }) invoked unconditionally at container start instead of a table-count-gated drizzle-kit push"
    - "migrationsFolder resolved via fileURLToPath(import.meta.url) + path.resolve(__dirname, '../../drizzle') so it's cwd-independent under both tsx and the compiled dist output"

key-files:
  created:
    - apps/server/drizzle/0000_baseline.sql
    - apps/server/drizzle/meta/_journal.json
    - apps/server/drizzle/meta/0000_snapshot.json
    - apps/server/src/db/migrate.ts
  modified:
    - apps/server/package.json
    - docker-entrypoint.sh
    - Dockerfile

key-decisions:
  - "Kept drizzle-kit as an apps/server devDependency (db:generate/db:push scripts) for local development — only its presence in the runtime container image was removed"
  - "migrate.ts has no try/catch around migrate() — an uncaught throw is intentional so docker-entrypoint.sh's set -e aborts container start on a real migration failure rather than continuing with a stale schema"
  - "Production bootstrap runbook is documentation-only in this plan — no ssh/docker exec/drizzle-kit push/database write was executed against icarium or my-bar-app-1 by this task"

patterns-established:
  - "New src/db/*.ts entry points compile automatically via the existing tsc build with no build-script change (tsconfig include: ['src'])"

requirements-completed: []

coverage:
  - id: D1
    description: "Fresh, empty SQLite file gets the complete current schema (8 tables, all schema.ts columns incl. the 5 Phase 8 ingredient columns) automatically on first migrator run, zero manual steps"
    verification:
      - kind: integration
        ref: "manual node apps/server/dist/db/migrate.js run against /tmp/my-bar-migrate-verify.db — verified all 8 tables + abv/volume/tasting_notes/notes/product_photo columns present, __drizzle_migrations row count = 1"
        status: pass
    human_judgment: false
  - id: D2
    description: "Re-running the migrator against an already-migrated database is a true no-op — zero errors, __drizzle_migrations row count unchanged"
    verification:
      - kind: integration
        ref: "manual second node apps/server/dist/db/migrate.js run against the same /tmp/my-bar-migrate-verify.db — exit 0, __drizzle_migrations row count still 1"
        status: pass
    human_judgment: false
  - id: D3
    description: "docker-entrypoint.sh runs the migrator unconditionally on every container start before the server process starts, with zero remaining drizzle-kit references, and DB_PATH absolute-resolution logic preserved"
    verification:
      - kind: other
        ref: "sh -n docker-entrypoint.sh; grep -v '^#' docker-entrypoint.sh | grep -c drizzle-kit == 0; grep -qF 'node apps/server/dist/db/migrate.js'; grep -qF 'exec node apps/server/dist/index.js'"
        status: pass
    human_judgment: false
  - id: D4
    description: "Runtime Docker image no longer installs or depends on the drizzle-kit CLI (global install + NODE_PATH workaround both removed); Dockerfile copies apps/server/drizzle/ into the runtime stage"
    verification:
      - kind: other
        ref: "grep -v '^#' Dockerfile | grep -c drizzle-kit == 0; grep -v '^#' Dockerfile | grep -c NODE_PATH == 0; grep -qF 'COPY --from=builder /app/apps/server/drizzle ./apps/server/drizzle'"
        status: pass
    human_judgment: false
  - id: D5
    description: "A real docker build + container start against the live icarium/Dockge deployment, and execution of the production bootstrap runbook against my-bar-app-1"
    verification: []
    human_judgment: true
    rationale: "This sandbox has no Docker daemon (consistent with Phase 5's own history) and the bootstrap runbook deliberately touches live production data — both are explicit human follow-up actions after this SUMMARY ships the runbook. Not executed by this plan per its own constraints."

duration: 7min
completed: 2026-09-01
status: complete
---

# Quick Task 260901-f9a: Replace docker-entrypoint.sh's push-based schema init Summary

**Replaced drizzle-kit's table-count-gated `push --force` with drizzle-orm's built-in generate+migrate workflow — every container start now checks and applies pending migrations automatically via a committed baseline migration, with the drizzle-kit CLI (and its NODE_PATH workaround) fully removed from the runtime image.**

## Performance

- **Duration:** ~7 min
- **Completed:** 2026-09-01T16:15:10Z
- **Tasks:** 2
- **Files modified:** 7 (4 created, 3 modified)

## Accomplishments

- Generated `apps/server/drizzle/0000_baseline.sql` (+ `meta/_journal.json`, `meta/0000_snapshot.json`) via `drizzle-kit generate --name baseline`, encoding all 8 tables and every current `schema.ts` column, including the 5 Phase 8 ingredient columns (`abv`, `volume`, `tasting_notes`, `notes`, `product_photo`)
- Added `apps/server/src/db/migrate.ts`, a new migrator entry point that imports the same `db` connection `client.ts` already sets up (never opens a second connection) and calls drizzle-orm's `migrate()` at module scope — compiles to `apps/server/dist/db/migrate.js` via the existing `tsc` build with no build-script change
- Verified locally end-to-end: a fresh temp SQLite file gets the complete schema with zero errors on first run; a second run against the same file is a confirmed no-op (`__drizzle_migrations` row count stays at exactly 1)
- Rewrote `docker-entrypoint.sh` to run the migrator unconditionally on every container start, replacing the old "table count is 0" gate that never re-applied schema changes to an already-populated database — the exact root cause of the second live production incident
- Removed the `drizzle-kit` global CLI install and the `NODE_PATH` module-resolution workaround from the Dockerfile's runtime stage entirely, along with the now-unnecessary `drizzle.config.ts`/`schema.ts` source copies; added a `COPY --from=builder /app/apps/server/drizzle ./apps/server/drizzle` line so the migrator has its migration files at runtime
- Computed the real `sha256sum` hash and `_journal.json` timestamp needed for the one-time production bootstrap, and wrote the fully-resolved (not placeholder) runbook below for the human operator — did not execute any step of it

## Task Commits

Each task was committed atomically:

1. **Task 1: Generate baseline migration and build the migrator entry point** - `f9d4e5c` (feat)
2. **Task 2: Wire the migrator into the container start path and document the production bootstrap** - `1e1ad46` (feat)

_No TDD tasks in this plan — both tasks are `type="auto"`._

## Files Created/Modified

- `apps/server/drizzle/0000_baseline.sql` - Generated baseline migration reflecting current `schema.ts` (8 tables, all columns incl. Phase 8's 5 ingredient columns)
- `apps/server/drizzle/meta/_journal.json` - drizzle-kit migration journal (`0000_baseline` entry, `when: 1788279179754`)
- `apps/server/drizzle/meta/0000_snapshot.json` - drizzle-kit schema snapshot bookkeeping
- `apps/server/src/db/migrate.ts` - New migrator entry point: imports `db` from `client.ts`, calls `migrate(db, { migrationsFolder })` at module scope, no try/catch (uncaught throw propagates non-zero exit)
- `apps/server/package.json` - Added `db:generate` (`drizzle-kit generate`) and `db:migrate` (`node dist/db/migrate.js`) scripts
- `docker-entrypoint.sh` - Removed the `TABLE_COUNT`-gated `drizzle-kit push --force` branch; added unconditional `node apps/server/dist/db/migrate.js` before `exec node apps/server/dist/index.js`; `DB_PATH` absolute-resolution logic unchanged
- `Dockerfile` - Removed `npm install -g drizzle-kit@0.31.10`, `ENV NODE_PATH=...`, and the `drizzle.config.ts`/`schema.ts` runtime copies from the runtime stage; added `COPY --from=builder /app/apps/server/drizzle ./apps/server/drizzle`

## Decisions Made

- Kept `drizzle-kit` as an `apps/server` devDependency (its `db:push`/`db:generate` scripts stay available for local development) — only its presence in the *runtime container image* was removed, per the plan's explicit instruction
- `migrate.ts` deliberately has no try/catch around `migrate()` — an uncaught throw is the desired behavior so `docker-entrypoint.sh`'s `set -e` aborts container start on a genuine migration failure instead of silently continuing with a stale/partial schema
- `migrationsFolder` is resolved relative to `migrate.ts`'s own module location (`fileURLToPath(import.meta.url)` + `path.resolve(__dirname, '../../drizzle')`), not `process.cwd()`, so it resolves correctly whether invoked as source under `tsx` or as the compiled `dist/db/migrate.js` — both are two directories below `apps/server`, with `drizzle/` a sibling of `src`/`dist`

## Deviations from Plan

None - plan executed exactly as written. Both tasks' automated `<verify>` commands passed on first attempt (with the verify command split into individual sub-checks to satisfy this sandbox's worktree-isolation guard on compound `cd`/`&&` commands — no functional difference from the plan's single-line form; every constituent check ran and passed).

## Issues Encountered

- `pnpm --filter @my-bar/server run db:generate -- --name baseline` failed with "Unrecognized options for command 'generate': --, baseline" — pnpm's `run <script> -- <args>` form inserted a literal `--` into the invocation. Fixed by dropping the `--` (`pnpm --filter @my-bar/server run db:generate --name baseline`), which pnpm passed through correctly. No plan/code change required — purely a CLI invocation adjustment during Task 1, not a deviation from any plan requirement.

## Production Bootstrap Runbook (NOT EXECUTED — manual, human-operator-only)

**This entire section is documentation for a human operator to run manually against the live `icarium`/`my-bar-app-1` deployment. No command in this section was executed by this plan or this task.** The production database currently has all 8 tables with real data but is missing the 5 Phase 8 ingredient columns and has no `__drizzle_migrations` tracking table — the new automatic migrator would otherwise try to `CREATE TABLE` on tables that already exist and fail on first start.

**Real computed values** (from this task's Task 1 output, not placeholders):

- `<HASH>` = `b16b388ed5ead1f184134d976806660f5ca828f0cda2980c1b3a49b47fd9d077` (from `sha256sum apps/server/drizzle/0000_baseline.sql`)
- `<CREATED_AT_MS>` = `1788279179754` (from `apps/server/drizzle/meta/_journal.json`'s `entries[0].when`)

1. **Back up first.** `ssh gjohnson@icarium`, then `cd /opt/stacks/my-bar && cp -r data data.bak-260901-pre-migration-bootstrap` (copies the `.db` file together with its `-wal`/`-shm` sidecars as one consistent set).
2. **Bring the live schema current.** Confirm the running `app` service has commit `e321beb`'s NODE_PATH fix deployed (rebuild/redeploy first if the currently-running image predates it), then run `docker compose exec app sh -c "cd apps/server && drizzle-kit push --force"` from `/opt/stacks/my-bar`. Confirm success:
   ```bash
   docker compose exec app sh -c "cd apps/server && node -e \"const Database=require('better-sqlite3');const db=new Database(process.env.DB_PATH);console.log(db.prepare('PRAGMA table_info(ingredients)').all().map(c=>c.name));db.close();\""
   ```
   should list `abv`, `volume`, `tasting_notes`, `notes`, `product_photo` among the output.
3. **Compute the baseline migration's tracking values.** Already done above — real values substituted into step 4.
4. **Seed `__drizzle_migrations` on the live database BEFORE deploying the new image**, using the same still-running `app` container:
   ```bash
   docker compose exec app sh -c "cd apps/server && node -e \"const Database=require('better-sqlite3');const db=new Database(process.env.DB_PATH);db.exec('CREATE TABLE IF NOT EXISTS __drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)');db.prepare('INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)').run('b16b388ed5ead1f184134d976806660f5ca828f0cda2980c1b3a49b47fd9d077', 1788279179754);console.log('bootstrapped');db.close();\""
   ```
5. **Deploy the new image** built from this plan's `Dockerfile`/`docker-entrypoint.sh`. On start, the automatic migrator queries `__drizzle_migrations`, finds the seeded row's `created_at` is not less than the baseline migration's timestamp, treats the baseline as already applied, and skips it — the server starts normally without attempting to re-create any existing table.
6. **Verify:**
   - `docker compose logs app` shows the migration-applied log line (`[entrypoint] Migrations up to date.`) with no errors.
   - The app functions normally (ingredient add/edit shows the Phase 8 fields).
   - ```bash
     docker compose exec app sh -c "cd apps/server && node -e \"const Database=require('better-sqlite3');const db=new Database(process.env.DB_PATH);console.log(db.prepare('SELECT count(*) c FROM __drizzle_migrations').get());db.close();\""
     ```
     reports exactly 1 row.

**Why this exact mechanism works:** drizzle-orm's SQLite migrator creates `__drizzle_migrations(id, hash, created_at)` if missing, reads only the single most-recent row ordered by `created_at DESC`, and applies a given migration only when that row's `created_at` is strictly less than the migration's own `_journal.json` timestamp. Seeding one row whose `created_at` already meets or exceeds the baseline migration's timestamp reproduces exactly the bookkeeping state the migrator would have written itself had it run against a genuinely fresh database — it is not a workaround, it is manually completing the same ledger entry the automatic path skipped only because the schema arrived via historical ad-hoc `drizzle-kit push` runs instead of a tracked migration.

**Confirmation this plan did not touch production:** No `ssh`, `docker exec`, `docker compose exec`, or `drizzle-kit push --force` command was run against `icarium` or `my-bar-app-1` during execution of this quick task. All verification was performed against a local temp SQLite file (`/tmp/my-bar-migrate-verify.db`), never `apps/server/data/my-bar.db` and never the live production database.

## Next Phase Readiness

- The mechanism is fully proven locally (fresh-DB creation + idempotent re-run) but has not been validated against a real `docker build`/container start — this sandbox has no Docker daemon (consistent with Phase 5's own history).
- Before the next production deploy, the human operator must run the bootstrap runbook above against `icarium`/`my-bar-app-1` BEFORE deploying the new image, in the documented order (seed `__drizzle_migrations` first, then deploy) — deploying the new image first would cause the migrator to attempt `CREATE TABLE` on tables that already exist and fail the container start.

## Self-Check: PASSED

- FOUND: apps/server/drizzle/0000_baseline.sql
- FOUND: apps/server/drizzle/meta/_journal.json
- FOUND: apps/server/drizzle/meta/0000_snapshot.json
- FOUND: apps/server/src/db/migrate.ts
- FOUND: apps/server/dist/db/migrate.js
- FOUND: .planning/quick/260901-f9a-replace-docker-entrypoint-sh-s-push-base/260901-f9a-SUMMARY.md
- FOUND commit: f9d4e5c
- FOUND commit: 1e1ad46

---
*Phase: quick*
*Completed: 2026-09-01*
