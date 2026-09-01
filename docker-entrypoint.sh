#!/bin/sh
set -e

DB_PATH="${DB_PATH:-./data/my-bar.db}"
mkdir -p "$(dirname "$DB_PATH")"

# Resolve to an absolute path and export it BEFORE the migrator call below
# (needed so `require('better-sqlite3')` resolves — the module has no file
# context to walk up from in a `node -e` eval). Without this, a relative
# DB_PATH (including the default above, when the operator leaves DB_PATH
# unset in .env) would be re-derived against /app/apps/server by the
# migrator's own './data/my-bar.db' fallback instead of /app — the cwd
# apps/server/src/db/client.ts actually resolves its own relative default
# against once the real server process starts. That mismatch means
# "directory does not exist" for the migrator, and would silently
# initialize the WRONG database file. Exporting one absolute value makes
# every consumer agree regardless of cwd.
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
