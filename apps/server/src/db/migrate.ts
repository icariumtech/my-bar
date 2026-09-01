import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { db } from './client.js'

// Resolve the migrations folder relative to this module's own location
// (not process.cwd()) so this works identically whether invoked as
// src/db/migrate.ts under tsx (two levels below apps/server) or as the
// compiled dist/db/migrate.js (also two levels below apps/server) — in
// both cases apps/server/drizzle is a sibling of src/dist.
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const migrationsFolder = path.resolve(__dirname, '../../drizzle')

// No try/catch: an uncaught throw here is the desired behavior. This file's
// entire purpose is to run once, at container start, before the server
// begins accepting traffic — docker-entrypoint.sh's `set -e` relies on a
// non-zero exit here to abort startup on a real migration failure rather
// than silently continuing with a stale/partial schema.
migrate(db, { migrationsFolder })

console.log(`[migrate] Applied pending migrations from ${migrationsFolder}`)
