#!/bin/sh
set -e

DB_PATH="${DB_PATH:-./data/my-bar.db}"
mkdir -p "$(dirname "$DB_PATH")"

# Resolve to an absolute path and export it before anything below opens the
# database. Everything here (this script, the migrator, and the exec'd
# server) already runs from a consistent cwd (/app, WORKDIR), so this isn't
# masking a cwd mismatch — it's just making the resolved path explicit and
# unambiguous in the startup log, and guarding against any future step that
# might change cwd before opening the database.
DB_PATH=$(cd "$(dirname "$DB_PATH")" && pwd)/$(basename "$DB_PATH")
export DB_PATH

# Unconditionally apply any pending migrations on every container start.
# This replaced the old "table count is 0" gate, which only initialized a
# genuinely empty database and never re-applied schema changes to an
# already-populated one — that gate is what caused the production database
# to silently miss Phase 8's 5 new ingredient columns for weeks after they
# shipped. drizzle-orm's migrate() tracks applied migrations in
# __drizzle_migrations and is a safe no-op when nothing is pending.
echo "[entrypoint] Applying pending migrations at $DB_PATH..."
node apps/server/dist/db/migrate.js
echo "[entrypoint] Migrations up to date."

exec node apps/server/dist/index.js
