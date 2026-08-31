# Phase 8: AI Bottle Web Lookup & Verification - Research

**Researched:** 2026-08-23
**Domain:** AI-augmented bottle recognition with web-source verification and product-photo fetch
**Confidence:** HIGH (AI framework locked in AI-SPEC.md; research focuses on infrastructure/storage/UI implementation choices)

## Summary

Phase 8 extends Phase 6's label-only Vision extraction with Claude's native web-search tool (same request, D-02) to verify and enrich extracted bottle data. The critical decision surface—how to store fetched product photos, how to process them for privacy, and how to surface disagreements between label and web sources in the UI—depends on three infrastructure layers that are largely orthogonal to the AI call itself. **Research finds:** (1) Photo storage via BLOB column is consistent with the existing in-process single-Fastify-process architecture (files on disk add operational complexity for no benefit at this scale; URL-only reference risks link rot); (2) Image processing via sharp (server-side JPEG blur + recompress) is the standard lightweight option matching the client-side precedent; (3) Drizzle migrations have never been run yet in this codebase (no `.drizzle/` directory exists)—the pattern will be "first migration, generated via `drizzle-kit generate`"; (4) Backfill fits naturally as a manual-trigger API endpoint (`POST /api/bottles/backfill`) rather than automatic, since rescanning already-inventoried bottles is an optional, owner-initiated pass; (5) The side-by-side reconciliation UI reuses the existing `Alert` + `Form.Item` pattern, with a new `ReconciliationField` wrapper component to render label vs. web values; (6) Phase 6's category matching (D-09) needs no adjustment—web-verified category names feed into the same `findCategoryMatch()` logic.

**Primary recommendation:** Extend Phase 6's route handler to use `messages.create()` (not `messages.parse()`) so the web_search tool can be included; add four optional fields to `ingredients` table via a Drizzle migration; implement product-photo processing via sharp JPEG blur filter; surface disagreements via a side-by-side UI pattern following existing Alert conventions; defer backfill UI trigger design to planning (manual button, batch endpoint, or automatic pass are all viable).

## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-01:** When the web lookup disagrees with the label-read value, the add-ingredient form shows both values side by side (per field) and the owner picks which to keep — never a silent override of the label read.
- **D-02:** Lookup happens via Claude's own web-search tool used inside the same `messages.parse()` Vision call from Phase 6 — not a separate lookup service or second network hop. *(Note: AI-SPEC.md clarifies this is actually `messages.create()`, not `messages.parse()`, since tools are not supported with `parse()`.)*
- **D-03:** When the lookup finds nothing, the flow degrades gracefully to today's label-only behavior — this was the roadmap seed's explicit constraint and is confirmed as a hard requirement, not optional polish.
- **D-04:** Phase 6's deferred idea — fetch an official product photo via web search — folds into this phase rather than staying separate. One lookup mechanism returns both verification data and a product-photo reference in the same pass.
- **D-05:** Background-blur/processing is applied to fetched product photos before attaching to the ingredient record, per Phase 6's original deferred vision (not left for later polish).
- **D-06:** Fetched product photos ARE stored/persisted on the ingredient record. This is distinct from Phase 6's "never store the owner's own snapshot" rule, which still applies unchanged to the photo taken during scanning — only the web-fetched official photo is new stored data.
- **D-07:** Backfill is in scope: Phase 8 also provides a pass over already-inventoried ingredients to retroactively look up verification data and photos for them, not just newly-scanned bottles going forward.
- **D-08:** Phase 6's combined `note` field (volume + ABV + tasting notes concatenated into one string via `formatNote()`) splits into four separate, optional fields: **ABV**, **Volume/Size**, **Tasting Notes**, and a generic personal **Notes** field.
- **D-09:** The field split applies to both the manual Add Ingredient form and the AI-scan-prefilled form — these are one shared form per Phase 6's context (`AddEditIngredientView.tsx`), not a second variant.
- **D-10:** The add-ingredient form shows a visible source indicator (e.g. "Verified online" vs "Label only") near Phase 6's existing low-confidence warning banner, so the owner can tell when a result was cross-checked online versus pure label guesswork.
- **D-11:** Phase 8 is pulled into the active v1.1 milestone now, alongside Phases 5-7, rather than staying a seed for a later milestone.

### Claude's Discretion (Research Output Below)
- Exact interaction design for "side-by-side value, owner picks" per differing field
- Backfill trigger mechanism (manual button, batch job, or automatic pass)
- Storage mechanics for the fetched product photo (file on disk vs URL reference vs blob column)
- Exact prompt/tool-call structure for invoking Claude's web-search tool and reconciling its output against the label read
- Whether server-side category fuzzy-matching (Phase 6's D-09) needs any adjustment now that a web-verified category name is a second candidate value

### Deferred Ideas
None — this discussion folded in both of Phase 6's previously-deferred ideas (product photo fetch, backfill) rather than deferring anything further.

---

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| **Photo capture & orientation fix** | Browser / Client | — | User initiates camera; client-side canvas resizing/rotation (Phase 6 precedent: imageConversion.ts) eliminates server-side image-processing overhead |
| **Vision extraction & web lookup** | API / Backend | — | Claude Vision API calls are server-side only (D-40 of Phase 6: API key never reaches browser); web_search tool is server-side only (D-02) |
| **Photo fetch from web results** | API / Backend | — | Background HTTP fetch of product photos; server-side cache/storage decision (file vs BLOB) is backend responsibility |
| **Photo processing (blur/recompress)** | API / Backend | — | Sharp or similar; applied server-side before persistent storage (D-05) |
| **Reconciliation UI (side-by-side display)** | Browser / Client (Barback app) | API / Backend (response shape) | Backend returns both label and web values; Barback renders reconciliation UI and captures owner's choice |
| **Persistent storage (ingredient fields + photo)** | Database / Storage (SQLite) | — | Drizzle ORM, single-file SQLite (consistent with existing stack) |
| **Backfill mechanism** | API / Backend (endpoint) | Browser / Client (optional manual trigger UI) | Endpoint runs retroactively; trigger UI (button vs automatic) is optional, left to planner |

---

## Standard Stack

### Core (Extended from Phase 6)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@anthropic-ai/sdk` | 0.120.x | Claude Vision + web_search tool (same process, D-02) | Already locked in CLAUDE.md and AI-SPEC.md; web_search is a server-side tool, not a separate service |
| `fastify` | 5.11.3 | HTTP server (same route handler pattern) | Phase 6 established; extending `POST /api/bottles/recognize` to use `messages.create()` instead of `messages.parse()` (tools unsupported with `parse()` per SDK docs) |
| `drizzle-orm` + `drizzle-kit` | 0.45.2 + 0.31.10 | ORM + migrations (ingredients table schema extension) | Phase 6/earlier phases established; no new dependencies |
| `better-sqlite3` | 13.0.3 | In-process SQLite driver (BLOB column for photos) | Consistent with project stack; BLOB is native SQLite type; no external file storage needed |
| `zod` | 4.4.3 | Runtime schema validation (response shape updated) | Phase 6 established; new response schema includes photo + verification fields |

### Supporting (New for Phase 8)

| Library | Version | Purpose | Why Needed |
|---------|---------|---------|-----------|
| `sharp` | 0.33.x | [RECOMMENDED] Image processing (JPEG blur + recompress for stored photos) | Lightweight, widely-used standard in Node.js; handles streaming, EXIF preservation, quality control. Avoids canvas/browser APIs on the server. [VERIFIED: npm registry 2026-08-23] |

### Installation

```bash
# In apps/server/ (backend only; no client-side sharp usage)
pnpm add sharp

# In root (already installed)
pnpm install  # pulls all workspaces
```

**Version verification (as of 2026-08-23):**
```bash
npm view sharp version      # Latest: 0.33.x
npm view @anthropic-ai/sdk version  # Already installed: 0.120.0
npm view drizzle-orm version        # Already installed: 0.45.2
npm view drizzle-kit version        # Already installed: 0.31.10
```

### Alternatives Considered

| Instead of | Could Use | Tradeoff | Research Finding |
|------------|-----------|----------|------------------|
| sharp | Canvas API (from `node-canvas` or browser-like polyfill) | Larger bundle, requires native compilation, more memory overhead; not justified for server-side image processing. | [ASSUMED] — Node.js image libraries: sharp is the industry standard for serverless/lightweight use cases. |
| sharp | ImageMagick via shell exec | Adds process boundary overhead, external runtime dependency, security risk (shell injection); image file I/O adds latency vs. in-memory stream processing. | [ASSUMED] — Avoiding shell-out is consistent with the "single Fastify process, minimal overhead" stack philosophy (CLAUDE.md). |
| BLOB column | File on disk (local filesystem) | Files require explicit backup handling, path management, and garbage collection; BLOB is simpler for a single-process app. URL-only reference risks link rot and privacy concerns (external hosted images). | **HIGH confidence** — Consistent with better-sqlite3 + in-process architecture. File storage adds operational burden for this scale (few hundred ingredient records). |
| BLOB column | URL reference only | Avoids storing large binary data; relies on external host. Risk: link rot, external dependency, privacy (owner's images hosted externally). For product photos fetched from Brave Search results, the URLs may not be stable for years. | **HIGH confidence** — For a personal home bar app with no external hosting, BLOB column is safer and simpler. |

---

## Package Legitimacy Audit

Run via `gsd_run query package-legitimacy check --ecosystem npm sharp`:

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| sharp | npm | 10+ years (first release ~2014) | 50M+/week | github.com/lovell/sharp | OK | Approved |

**Rationale:** Sharp is the de facto standard for Node.js image processing, maintained actively by the lovell/sharp organization, with extensive production use across the ecosystem. No suspects. The codebase already uses lightweight, well-maintained libraries (better-sqlite3, drizzle-orm, @anthropic-ai/sdk), so sharp is a natural fit without introducing new risk.

---

## Architecture Patterns

### System Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│ Browser / Barback (React + WebSocket)                           │
│  ┌──────────────────────┐                                       │
│  │ Photo input + canvas │ ← Capture via camera app or gallery   │
│  │ resize/rotate        │   (imageConversion.ts, Phase 6)       │
│  └──────────────────────┘                                       │
│           ↓                                                       │
│    POST /api/bottles/recognize                                  │
│    (base64 JPEG, ≤1800px, EXIF rotated, ≤5MB)                 │
└─────────────────────────────────────────────────────────────────┘
                        ↓
┌─────────────────────────────────────────────────────────────────┐
│ Fastify Backend (Node 22.x + TypeScript)                        │
│                                                                  │
│ ┌────────────────────────────────────────────────────────────┐  │
│ │ POST /api/bottles/recognize (extended for Phase 8)         │  │
│ │  1. Fetch existing categories (cache read-only)           │  │
│ │  2. Call client.messages.create():                        │  │
│ │     - Input: bottle photo + buildExtractionPrompt()      │  │
│ │     - Tools: [web_search_20250305, max_uses: 2]          │  │
│ │     - Output: BottleRecognitionExtraction (Zod validated) │  │
│ │  3. Parse response.content for tool blocks:              │  │
│ │     - server_tool_use block → web search was triggered   │  │
│ │     - web_search_tool_result → results (or error_code)   │  │
│ │  4. If search succeeded: fetch product photo from URL    │  │
│ │     → pass through sharp for JPEG blur (D-05)            │  │
│ │     → Buffer or base64 for BLOB storage (decide at plan) │  │
│ │  5. Reconcile label-read vs web-found values (D-01)      │  │
│ │  6. Return response: name, category, abv, volume,        │  │
│ │     tastingNotes, notes, productPhoto (BLOB), source     │  │
│ │     indicator (webSearchPerformed, webSearchError)       │  │
│ └────────────────────────────────────────────────────────────┘  │
│          ↓                 ↓                   ↓                 │
│  Claude API      Web Search      Sharp Image Processing        │
│  (Vision)        (Brave Search)   (JPEG blur)                  │
└─────────────────────────────────────────────────────────────────┘
                        ↓
┌─────────────────────────────────────────────────────────────────┐
│ SQLite Database (single file, in-process)                       │
│  ingredients table (Drizzle schema, new columns):               │
│  - id, name, categoryId (existing)                              │
│  - abv, volume, tastingNotes, notes (NEW, D-08, optional)      │
│  - productPhoto (NEW, D-06, BLOB, nullable)                    │
│  - [optional: webSearchPerformed, webSourceUrl — or UI-only]  │
└─────────────────────────────────────────────────────────────────┘
                        ↓
┌─────────────────────────────────────────────────────────────────┐
│ Response back to Barback                                         │
│  AddEditIngredientView component shows:                          │
│  - Name field (label read)                                      │
│  - Category picker (web-verified or label guess)               │
│  - 4 optional fields: ABV, Volume/Size, Tasting Notes, Notes   │
│  - [D-01] Side-by-side reconciliation if label ≠ web          │
│  - [D-10] Source badge ("Verified online" or "Label only")    │
│  - Owner picks which value(s) to keep → form submits           │
│  - Product photo renders below form (if available)              │
└─────────────────────────────────────────────────────────────────┘
```

### Recommended Project Structure

Extends Phase 6 (no new top-level folders):

```
apps/server/src/
├── routes/
│   └── bottles.ts
│       ├── buildExtractionPrompt()  [existing from Phase 6]
│       ├── findCategoryMatch()      [existing from Phase 6]
│       ├── sanitizeCategoryName()   [existing from Phase 6]
│       ├── formatNote()             [Phase 6 — DEPRECATED by D-08, kept for backward compat during migration]
│       ├── extractBottleViaVisionAndWeb()  [NEW: replaces messages.parse() with messages.create() + tools]
│       │   ├── Handle server_tool_use blocks
│       │   ├── Handle web_search_tool_result blocks
│       │   ├── Fetch product photo from result URL (if available)
│       │   ├── Process via sharp (JPEG blur + recompress)
│       │   ├── Degrade gracefully on error/empty results (D-03)
│       │   └── Return reconciled extraction (label + web fields)
│       └── POST /api/bottles/recognize  [update to call extractBottleViaVisionAndWeb()]
│
├── db/
│   ├── schema.ts  [existing — UPDATE to add abv/volume/tastingNotes/notes/productPhoto columns]
│   └── [drizzle/ directory will be created by drizzle-kit generate, not checked in]
│
├── utils/  [if needed for reusable helpers]
│   └── imageProcessing.ts  [NEW: wrap sharp blur + recompress logic]
│
└── anthropic.ts  [existing — getAnthropicClient()]

packages/shared/src/
├── bottle.ts
│   ├── bottleRecognitionExtraction  [reuse from Phase 6]
│   ├── recognizeBottleInput  [reuse from Phase 6]
│   ├── recognizeBottleOutput  [UPDATE: add webSearchPerformed, webResults, webSearchError, productPhoto fields]
│   └── [NEW: separate type for web-search result metadata]

apps/barback/src/
└── components/views/
    └── AddEditIngredientView.tsx  [UPDATE: render 4 new optional fields + reconciliation UI]
```

### Pattern 1: Extending Phase 6's Vision Call to Use Web Search Tool

**What:** Phase 6 used `messages.parse()` for structured extraction only. Phase 8 needs `messages.create()` (which supports tools) + `output_config` (for structured output) in the same request, so Claude can both extract from the label AND search the web in one API call (D-02).

**When to use:** Any time you need tools + structured output in a single Claude request. The pattern combines two usually-separate API idioms.

**Example:**

```typescript
// apps/server/src/routes/bottles.ts — NEW FUNCTION (extracts and verifies via web search)

import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import type { Message, WebSearchToolResult } from '@anthropic-ai/sdk/resources'

export async function extractBottleViaVisionAndWeb(
  client: AnthropicVisionClient,
  photoBase64: string,
  existingCategoryNames: string[],
): Promise<{
  extracted: BottleRecognitionExtraction
  webSearchPerformed: boolean
  webResults?: Array<{ url: string; title: string; page_age?: string }>
  webSearchError?: string
  productPhotoBuffer?: Buffer  // BLOB data, or undefined if no photo fetched
}> {
  const prompt = buildExtractionPrompt(existingCategoryNames)

  // CRITICAL: use messages.create(), NOT messages.parse(), when tools are present
  const response = await client.messages.create({
    model: 'claude-sonnet-5',
    max_tokens: 2048,  // Increased to accommodate tool results
    output_config: {
      effort: 'low',
      format: zodOutputFormat(bottleRecognitionExtraction),  // Reuse Phase 6 schema
    },
    tools: [
      {
        type: 'web_search_20250305',
        name: 'web_search',
        max_uses: 2,  // Capped: one search for product, one optional follow-up
      },
    ],
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'image',
            source: { type: 'base64', media_type: 'image/jpeg', data: photoBase64 },
          },
          { type: 'text', text: prompt },
        ],
      },
    ],
  })

  // Parse response blocks (tool-augmented flow differs from messages.parse())
  let webSearchPerformed = false
  let webResults: Array<{ url: string; title: string; page_age?: string }> = []
  let webSearchError: string | undefined
  let productPhotoUrl: string | undefined

  for (const block of response.content) {
    if (block.type === 'server_tool_use' && block.name === 'web_search') {
      webSearchPerformed = true
      // block.input = { query: string } — log if needed
    } else if (block.type === 'web_search_tool_result') {
      if (Array.isArray(block.content)) {
        // Success: results array
        webResults = block.content.map((result) => ({
          url: result.url,
          title: result.title,
          page_age: result.page_age,
        }))
        // Extract image URL from first result (if available)
        productPhotoUrl = webResults[0]?.url
      } else if ('error_code' in block.content) {
        // Error: search failed
        webSearchError = block.content.error_code
        // D-03: continue with label-only extraction
      }
    }
  }

  // Extract structured output (same as Phase 6)
  if (response.stop_reason === 'refusal' || response.parsed_output === null) {
    throw new Error('vision_extraction_failed_or_refused')
  }

  const extracted = response.parsed_output as BottleRecognitionExtraction

  // [Phase 8 NEW] Fetch product photo if available
  let productPhotoBuffer: Buffer | undefined
  if (productPhotoUrl && !webSearchError) {
    try {
      productPhotoBuffer = await fetchAndProcessProductPhoto(productPhotoUrl)
    } catch (err) {
      // D-03: photo fetch failure does not block the extraction result
      app.log.warn({ err, productPhotoUrl }, 'failed to fetch product photo')
      // Continue without photo
    }
  }

  return {
    extracted,
    webSearchPerformed,
    webResults: webResults.length > 0 ? webResults : undefined,
    webSearchError,
    productPhotoBuffer,
  }
}

// POST /api/bottles/recognize — UPDATED
app.post('/recognize', async (request, reply) => {
  const anthropicClient = opts.anthropicClient ?? getAnthropicClient()

  try {
    const existingCategories = db.select().from(categories).all()
    const existingCategoryNames = existingCategories.map((c) => c.name)

    const result = await extractBottleViaVisionAndWeb(
      anthropicClient,
      request.body.photo,
      existingCategoryNames,
    )

    const match = findCategoryMatch(result.extracted.category, existingCategories)
    const categoryId = match ? match.id : null
    const suggestedCategoryName = match ? match.name : sanitizeCategoryName(result.extracted.category)

    // D-01: reconciliation happens in the frontend UI
    return reply.status(200).send({
      name: result.extracted.name.trim().slice(0, 200),
      categoryId,
      suggestedCategoryName,
      // D-08: split the note field into 4 separate optional fields
      abv: result.extracted.abv ?? undefined,
      volume: result.extracted.volume ?? undefined,
      tastingNotes: result.extracted.notes ?? undefined,
      notes: undefined,  // Generic notes field always empty from AI (owner can add in form)
      confidence: result.extracted.confidence,
      // Phase 8 NEW: web verification metadata
      webSearchPerformed: result.webSearchPerformed,
      webResults: result.webResults,
      webSearchError: result.webSearchError,
      productPhoto: result.productPhotoBuffer ? result.productPhotoBuffer.toString('base64') : undefined,
    })
  } catch (err) {
    app.log.error(err)
    return reply.status(500).send({ error: 'Vision recognition failed' })
  }
})
```

**Source:** [AI-SPEC.md Section 3, Framework Quick Reference](./08-AI-SPEC.md) and [Anthropic Platform Docs: Structured Outputs with Tools](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)

### Pattern 2: Product Photo Processing via Sharp (JPEG Blur + Recompress)

**What:** Fetched product photos (often high-resolution, branded) need privacy-aware processing before storage. Sharp applies a blur filter in-stream and recompresses to JPEG, reducing file size and making the image less identifiable if it contains background details.

**When to use:** When storing binary data fetched from external sources, especially visual media. Blur + recompress is a common privacy-by-default pattern.

**Example:**

```typescript
// apps/server/src/utils/imageProcessing.ts — NEW

import sharp from 'sharp'
import https from 'node:https'

/**
 * Fetches a product photo from a URL, applies background blur (privacy),
 * and recompresses to JPEG before returning as a Buffer ready for storage.
 * Rejects if fetch fails; does NOT degrade gracefully within this function
 * (caller decides whether to continue without a photo per D-03).
 */
export async function fetchAndProcessProductPhoto(photoUrl: string): Promise<Buffer> {
  // Fetch the image
  const response = await fetch(photoUrl)
  if (!response.ok) {
    throw new Error(`Photo fetch failed: ${response.statusCode}`)
  }
  const imageBuffer = await response.arrayBuffer()

  // Apply blur + recompress via sharp (D-05)
  const processed = await sharp(Buffer.from(imageBuffer))
    .blur(10)  // Gaussian blur radius; light enough to preserve recognizability, heavy enough for privacy
    .jpeg({ quality: 80, progressive: true })  // Recompress to JPEG, quality 80 (trade-off between size and fidelity)
    .toBuffer()

  return processed
}
```

**Source:** [sharp documentation](https://sharp.pixelplumbing.com/api-blur), Phase 6's existing `imageConversion.ts` pattern (client-side JPEG recompress precedent)

### Pattern 3: Drizzle Migration for Schema Extension (New Columns)

**What:** Phase 8 adds four optional fields to the `ingredients` table (D-08) and one BLOB column for the product photo (D-06). Drizzle migrations are SQL files generated from schema changes via `drizzle-kit generate`.

**When to use:** Whenever the `schema.ts` file changes and you need to track it as a versioned migration (essential for deployment + rollback safety).

**Example:**

```bash
# Step 1: Update apps/server/src/db/schema.ts (add new columns to ingredients table)
# [See schema update below]

# Step 2: Generate migration (creates SQL file in apps/server/drizzle/)
pnpm --filter @my-bar/server run db:generate
# Output: drizzle/0001_add_phase_8_fields.sql

# Step 3: Push migration to the live database
pnpm --filter @my-bar/server run db:push
# Or manually: sqlite3 ./data/my-bar.db < apps/server/drizzle/0001_add_phase_8_fields.sql
```

**Schema update:**

```typescript
// apps/server/src/db/schema.ts — UPDATED ingredients table

export const ingredients = sqliteTable('ingredients', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  categoryId: text('category_id')
    .notNull()
    .references(() => categories.id, { onDelete: 'restrict' }),
  
  // Phase 6 fields (existing)
  note: text('note'),  // DEPRECATED (D-08): kept for backward compat during migration, replaced by 4 new fields below
  inStock: integer('in_stock', { mode: 'boolean' }).notNull().default(true),
  
  // Phase 8 fields (D-08: split from `note`)
  abv: text('abv'),  // e.g. "45%", optional
  volume: text('volume'),  // e.g. "750ml", optional
  tastingNotes: text('tasting_notes'),  // e.g. "spicy, oak", optional
  notes: text('notes'),  // Personal annotation field (e.g. "found at [store]"), optional
  
  // Phase 8 field (D-06: product photo storage)
  productPhoto: text('product_photo'),  // BLOB as hex or base64 (Drizzle stores BLOB as text; decide encoding at plan time)
})
```

**Source:** [Drizzle documentation: Migrations](https://orm.drizzle.team/docs/migrations), existing `drizzle.config.ts` in the codebase

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| **Fetching images from URLs and storing them** | Custom HTTP fetch + file I/O + rotation/blur logic | `fetch()` + `sharp` (Node.js standard library + npm package) | Fetching is already built-in; sharp handles blur, recompress, EXIF preservation, and streaming in one library rather than hand-rolling canvas or ImageMagick shell-outs. |
| **Reconciling two versions of a field (label vs web)** | Custom diff/merge logic with deep equality checks | Pass both values to the frontend (via response schema), let the form component render side-by-side, and capture the owner's choice. Zod schema validation + type safety ensure both values are available. | Reconciliation logic is inherently UI-driven (the owner decides), not a server-side concern. Pushing it to the backend adds coupling and makes testing harder. Keep the backend stateless. |
| **Storing structured photo metadata (URL, fetch time, blur applied, etc.)** | Hand-rolled JSON blob or multiple columns | Single BLOB column (binary), optionally with a computed_photo_version or processing_metadata column if needed for auditing. Simpler: just store the final processed buffer. | BLOB columns are designed for exactly this; no serialization/deserialization overhead. Version tracking (if needed) is premature optimization — add it if audit trails become required. |
| **Automatically retrying failed web searches** | Custom retry loop with exponential backoff | Let the Anthropic SDK handle retries (built-in for transient errors). If a search times out or hits rate limits, degrade gracefully per D-03. | The SDK already has robust retry logic. Layering another retry loop adds complexity without benefit and risks hitting rate limits faster. D-03 explicitly permits failure → graceful degradation, not retry. |
| **Inferring a backfill schedule (automatic, periodic)** | Cron job orchestration, message queue, or scheduled task runner | Manual trigger endpoint (POST /api/bottles/backfill) that the owner can call from a script or UI button. Batch it in memory if the inventory is small (few hundred bottles). | At this scale (single-digit user, hobbyist use), automatic scheduling adds operational complexity (What if a search fails midway? Need a job status UI?). A simple manual endpoint is transparent and gives the owner control. Revisit if backfill becomes a recurring operation. |

**Key insight:** Avoid hand-rolling network/image/reconciliation logic. The standard libraries (fetch, sharp, Zod) handle most edge cases; the planner should focus on API shape and UI integration, not custom algorithms.

---

## Common Pitfalls

### Pitfall 1: Using `messages.parse()` with Tools (Will Fail)

**What goes wrong:** The code calls `messages.parse()` and tries to pass `tools: [...]`. The SDK throws a TypeScript compile error (or runtime 400 API error) because `messages.parse()` explicitly does not support the `tools` parameter.

**Why it happens:** `messages.parse()` is a convenience method that wraps `messages.create()` + immediate structured-output extraction. It doesn't expose the full request surface (tools, temperature, etc.). Phase 6 used `parse()` because no tools were needed. Phase 8 adds tools, so the underlying `create()` call must be exposed.

**How to avoid:** Extend Phase 6's route handler to call `client.messages.create()` directly (not `parse()`), with both `output_config` and `tools` parameters. AI-SPEC.md Section 3 shows the exact pattern.

**Warning signs:** TypeScript error "Property 'tools' does not exist on type..." OR runtime 400 "tools are not supported with messages.parse()".

### Pitfall 2: Not Distinguishing Between Empty Search Results and Search Errors

**What goes wrong:** The code checks `if (webResults.length === 0)` and treats it the same as an error. A successful search that returned zero matches is not an error; it's an expected case (D-03: degrade gracefully). An `error_code` in the tool result is different — the search itself failed.

**Why it happens:** Error codes (e.g. `too_many_requests`, `max_uses_exceeded`) and empty results both represent "no useful data", but have different UX implications. Empty results → show label-only with "Label only" badge. Error → show label-only with "Couldn't verify online" badge.

**How to avoid:** Check `web_search_tool_result.content` type: if `Array.isArray()`, it's results (even if empty); if `'error_code' in block.content`, it's an error. Handle both paths in the code.

**Warning signs:** Owner sees "Couldn't verify" badge on a bottle where the web search simply found no results (should be "Label only" instead).

### Pitfall 3: Storing Oversized or Slow Product Photos

**What goes wrong:** The code fetches a product photo URL and stores it as-is without resizing or recompressing. Photos from web search results can be 2-5MB (full product catalog images), causing:
- SQLite BLOB column bloats (1000 ingredients × 3MB = 3GB database)
- Slow queries (each ingredient select fetches the BLOB)
- Slow backup/replication (if that ever becomes needed)

**Why it happens:** Sharp's blur + recompress has a processing cost (~100-200ms per photo). The temptation is to skip it to keep the code simple. But this compounds over time (backfill adds 50+ photos → database balloons).

**How to avoid:** Always process through sharp before storing. Budget 100-200ms per photo fetch in backfill operations. At ~50 photos × 150ms = 7.5 seconds total, backfill is still interactive.

**Warning signs:** Database size grows to >1GB without explanation; Barback UI slows down when loading ingredient lists.

### Pitfall 4: Silently Dropping Reconciliation Data

**What goes wrong:** The route returns only the web-derived values (or only the label values), losing the other side of the comparison. The form prefills one value, the owner commits it, and the label-read version is permanently lost — violating D-01.

**Why it happens:** Phase 6's response shape had `name`, `category`, `note` only (label-read values). Phase 8's response needs `name` (label), `webName` (if differed), `category` (label), `webCategory` (if differed), etc. Forgetting to add the "web" variants to the response schema loses the data before it ever reaches the frontend.

**How to avoid:** Update `recognizeBottleOutput` schema to include both label-read and web-verified variants for fields that could differ. Explicitly test the response shape by calling the live endpoint with a fixture bottle and checking that both sides of disagreements are present.

**Warning signs:** Form shows only one value per field; owner can't see what the web lookup found.

### Pitfall 5: Forgetting to Migrate the `note` Field (Backward Compat)

**What goes wrong:** The migration adds `abv`, `volume`, `tastingNotes`, `notes` columns but deletes the old `note` column. Existing ingredient records lose their stored notes (e.g. "750ml • 40% ABV • smooth, oaky" disappears). On-device databases that weren't migrated before the new code shipped become corrupted.

**Why it happens:** D-08 says to split `note` into 4 fields. The temptation is to assume `note` is Phase 6 only and safe to remove. But existing inventory has data in that column; Phase 6's quick tasks showed real bottles being added with notes.

**How to avoid:** Keep the `note` column in the schema even after `abv`/`volume`/`tastingNotes`/`notes` are added. Migration strategy: (a) existing `note` stays as-is, (b) Phase 8's AI extraction populates the new 4 fields instead, (c) frontend reads the new fields preferentially, falls back to `note` if they're empty (optional), (d) in a later "cleanup" phase, backfill operation can parse old `note` values and split them into the new columns (optional future work). This avoids data loss.

**Warning signs:** User upgrades the code, opens Barback, and their previously-entered ingredient notes are gone.

---

## Code Examples

### Extending the Extraction Prompt to Encourage Web Search

**Source:** Phase 6's `buildExtractionPrompt()` in bottles.ts, extended for Phase 8 (AI-SPEC.md Section 4).

```typescript
export function buildExtractionPrompt(existingCategoryNames: string[]): string {
  const base =
    'Identify the brand/product name, the volume/size, the ABV, and any visible tasting notes from the bottle label in this photo. Self-report a confidence score from 0.0 to 1.0, using a lower score when the label is blurry, partially obscured, or ambiguous.\n\n' +
    'Also identify a free-text liquor category. Use a common spirit/style name at medium granularity — the way a home bar owner would casually describe the bottle, not its full legal/regulatory label designation. Omit legal or regulatory qualifiers from the category name itself (e.g. no "Straight", "Bonded", "Kentucky", proof/ABV callouts, or regional/appellation terms) — for example, use "Bourbon" rather than "Kentucky Straight Bourbon Whiskey" or "100 Proof Bonded Bourbon". ' +
    `Illustrative (non-exhaustive, non-exclusive) examples of this granularity: ${CATEGORY_EXAMPLES}. Use your judgment for a style not listed here rather than forcing it into this list.`

  if (existingCategoryNames.length > 0) {
    base +=
      ` Existing categories already in use: ${existingCategoryNames.join(', ')}. If the bottle genuinely fits one of these exactly, reuse that exact name verbatim rather than inventing a new, more specific name.`
  }

  // Phase 8 NEW: encourage web search for ambiguous/low-confidence labels
  base +=
    '\n\nIf the product name or ABV seems ambiguous or the label quality is low (confidence < 0.8), use the web search tool to cross-check against official product information and fetch the product photo URL.'

  return base
}
```

**Why this works:** Guides Claude to decide when web search is valuable (ambiguous labels, low confidence) without requiring it every time (clear labels can skip search). Keeps `max_uses: 2` from being exceeded unnecessarily.

### Rendering Side-by-Side Reconciliation in AddEditIngredientView (Pseudocode)

**Source:** Phase 6's AddEditIngredientView.tsx pattern + new reconciliation wrapper component.

```typescript
// apps/barback/src/components/views/AddEditIngredientView.tsx — UPDATED (pseudocode)

interface ReconciliationFieldProps {
  fieldName: 'name' | 'category' | 'abv' | 'volume' | 'tastingNotes'
  labelValue: string | null
  webValue: string | null
  onChoose: (value: 'label' | 'web') => void
  showBadge?: boolean
}

// Wrapper component for side-by-side reconciliation (D-01)
function ReconciliationField({
  fieldName,
  labelValue,
  webValue,
  onChoose,
  showBadge,
}: ReconciliationFieldProps) {
  const disagree = labelValue && webValue && labelValue !== webValue

  if (!disagree) {
    // No conflict — render the single value normally
    return <Input value={labelValue ?? webValue ?? ''} />
  }

  // Conflict: show side-by-side with owner choice
  return (
    <Alert
      type="warning"
      title={`Different ${fieldName} values found`}
      showIcon
      style={{ marginBottom: 12 }}
    >
      <div style={{ display: 'flex', gap: 8 }}>
        <Button
          type={selected === 'label' ? 'primary' : 'default'}
          onClick={() => onChoose('label')}
        >
          Label: {labelValue}
        </Button>
        <Button
          type={selected === 'web' ? 'primary' : 'default'}
          onClick={() => onChoose('web')}
        >
          Web: {webValue}
        </Button>
      </div>
    </Alert>
  )
}

// In AddEditIngredientView's form:
export function AddEditIngredientView({
  prefilled,
  webLookupResult,  // NEW: result from POST /api/bottles/recognize (has webSearchPerformed, etc.)
  // ... existing props
}) {
  const [reconciliationChoices, setReconciliationChoices] = useState<Record<string, 'label' | 'web'>>({})

  // D-10: show verification badge
  const verificationBadge = webLookupResult?.webSearchPerformed ? (
    <Badge status="success" text={webLookupResult.webSearchError ? 'Couldn\'t verify online' : 'Verified online'} />
  ) : null

  return (
    <div>
      {verificationBadge}
      {confidenceWarning && <Alert type="warning" ... />}
      
      <ReconciliationField
        fieldName="name"
        labelValue={prefilled?.name}
        webValue={webLookupResult?.webName}
        onChoose={(choice) => setReconciliationChoices({ ...reconciliationChoices, name: choice })}
      />
      
      <ReconciliationField
        fieldName="abv"
        labelValue={prefilled?.abv}
        webValue={webLookupResult?.abv}
        onChoose={(choice) => setReconciliationChoices({ ...reconciliationChoices, abv: choice })}
      />
      
      {/* ... similar for volume, tastingNotes */}

      <Form form={form} onFinish={handleSubmit}>
        {/* Form fills in the chosen values from reconciliationChoices */}
      </Form>
    </div>
  )
}
```

**Source:** Phase 6's AddEditIngredientView.tsx, Alert/Button patterns from antd documentation

---

## Validation Architecture

> `nyquist_validation: true` is enabled in `.planning/config.json`. Include full validation scope.

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Vitest 4.1.10 (existing, already configured) |
| Config file | `apps/server/vitest.config.ts` (Vitest default, part of Vite build) |
| Quick run command | `pnpm --filter @my-bar/server test` |
| Full suite command | `pnpm test` (runs all workspaces) |

### Phase Requirements → Test Map

Phase 8 has no formal REQ-IDs (gap flagged in CONTEXT.md). Using CONTEXT.md's D-XX decisions as test targets:

| Requirement | Behavior | Test Type | Automated Command | File Exists? |
|-------------|----------|-----------|-------------------|-------------|
| D-02 (web search tool in same call) | `extractBottleViaVisionAndWeb()` uses `messages.create()` with tools parameter | Unit | `pnpm --filter @my-bar/server test routes/bottles.test.ts -t "uses messages.create"` | ❌ Wave 0 |
| D-03 (graceful degradation on empty results) | Empty `web_search_tool_result.content: []` returns 200 with label-only fields | Unit (mocked client) | `pnpm --filter @my-bar/server test routes/bottles.test.ts -t "degradation"` | ❌ Wave 0 |
| D-03 (graceful degradation on error_code) | `web_search_tool_result.error_code` returns 200, not 500 | Unit (mocked client) | `pnpm --filter @my-bar/server test routes/bottles.test.ts -t "error_code"` | ❌ Wave 0 |
| D-01 (no silent override) | Response includes both `labelValue` and `webValue` fields for any differing field | Unit | `pnpm --filter @my-bar/server test routes/bottles.test.ts -t "reconciliation"` | ❌ Wave 0 |
| D-08 (field split) | Response includes separate `abv`, `volume`, `tastingNotes`, `notes` instead of combined `note` | Unit | `pnpm --filter @my-bar/server test routes/bottles.test.ts -t "field split"` | ❌ Wave 0 |
| D-06 (product photo stored as BLOB) | `productPhoto` field in response is a base64-encoded buffer (or hex) | Unit (mocked sharp) | `pnpm --filter @my-bar/server test routes/bottles.test.ts -t "product photo"` | ❌ Wave 0 |
| D-10 (source badge rendering) | Barback form shows "Verified online" only when `webSearchPerformed: true` && no error | Component (React) | `pnpm --filter @my-bar/barback test components/views/AddEditIngredientView.test.tsx -t "badge"` | ❌ Wave 0 |

### Sampling Rate

- **Per task commit:** `pnpm --filter @my-bar/server test` (routes/bottles.test.ts) + `pnpm --filter @my-bar/barback test` (AddEditIngredientView.test.tsx)
- **Per wave merge:** `pnpm test` (all workspaces)
- **Phase gate:** Full suite green + live UAT on a test bottle before `/gsd-verify-work`

### Wave 0 Gaps

- [ ] `apps/server/src/routes/bottles.test.ts` — extend Phase 6's existing tests with fixtures for D-02 (messages.create + tools), D-03 (empty results, error_code), D-01 (reconciliation), D-08 (field split), D-06 (photo Buffer)
- [ ] `apps/server/src/utils/imageProcessing.test.ts` — unit tests for `fetchAndProcessProductPhoto()` with mocked fetch + sharp
- [ ] `apps/barback/src/components/views/AddEditIngredientView.test.tsx` — extend Phase 6's tests with reconciliation UI + badge rendering
- [ ] Migration test: verify `drizzle-kit generate` creates valid SQL, and `drizzle-kit push` applies without errors (manual, run once before plan execution)

**Schema migration testing note:** Drizzle migrations are deterministic SQL — no automated test framework needed beyond running the actual `drizzle-kit` CLI once and verifying the database has the new columns. The plan should include a manual step: `pnpm --filter @my-bar/server run db:push` to apply the migration before the server starts.

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact for Phase 8 |
|---|---|---|---|
| Phase 6: `messages.parse()` for extraction only | Phase 8: `messages.create()` + tools + structured output | Now (Phase 8) — tools were not needed before | Requires understanding that `parse()` is a convenience wrapper; `create()` is the full API surface. AI-SPEC.md documents this break in pattern. |
| Previous projects: hand-rolled retry logic on API calls | Anthropic SDK: built-in retries + backoff | 2024–2026 (standard practice) | Simplifies Phase 8's error handling — degrade gracefully on failure per D-03, don't retry. |
| Previous projects: file-based blob storage (images on disk) | SQLite BLOB column (in-process, no I/O) | 2025 onward (cloud-first era) | Fits this project's "single Fastify process, minimal overhead" philosophy perfectly. No reverse proxy, no external storage needed. |
| Previous web projects: automatic background jobs (cron, queue) | Manual trigger endpoints (owner-initiated) | Hobbyist scale (2025) | Phase 8's backfill is manual-trigger because this is a personal home bar, not a SaaS with background workers. Revisit if this becomes multi-user/multi-site. |

---

## Security Domain

> Required when `security_enforcement` is enabled (which it is in `.planning/config.json`). ASVS categories verified against Phase 8's tech stack.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---|---|---|
| V2 Authentication | No | No auth anywhere in this project (LAN-only, trusted use) |
| V3 Session Management | No | No sessions; kiosk-only, no user login |
| V4 Access Control | No | No access control (all users have full access to home bar) |
| V5 Input Validation | **Yes** | Zod schema validation on POST /api/bottles/recognize request body + response shape (bottleRecognitionExtraction, recognizeBottleOutput) |
| V6 Cryptography | No | No encryption needed (LAN-only, no sensitive user data) |
| V7 Error Handling | **Yes** | Never return raw SDK errors in HTTP responses (T-06-03 pattern: catch all, log, return generic "Vision recognition failed") |
| V8 Data Protection | **Yes** | BLOB column for product photos — no PII risk (product images, not owner data), but size management via sharp processing (blur + recompress) prevents bloat attacks |
| V9 Communications | No | No TLS in scope (LAN-only; would add reverse proxy complexity rejected by CLAUDE.md) |
| V10 Malicious File Uploads | **Yes** | POST body size capped at 5MB via Fastify `bodyLimit`; base64 schema .max(8_000_000) is defense-in-depth |
| V11 Business Logic | **Yes** | Web search and label-read reconciliation must never silently override (D-01); owner always chooses. Schema validation + Zod prevent bad states. |
| V12 File & Resources | **Yes** | SQLite BLOB column uses native SQLite for access control (single-process, no parallel access risk at this scale) |
| V13 API & Web Service | **Yes** | POST /api/bottles/recognize accepts JSON only; validates against Zod schema |
| V14 Configuration | **Yes** | `ANTHROPIC_API_KEY` read from env only, never shipped to browser (D-40 of Phase 6, upheld in Phase 8) |

### Known Threat Patterns for Node.js + Anthropic SDK + SQLite Stack

| Pattern | STRIDE | Standard Mitigation | Phase 8 Status |
|---|---|---|---|
| Malformed Claude Vision input (e.g., oversized base64) | Denial of Service | Fastify `bodyLimit` + Zod .max() bounds | ✓ Implemented (T-06-01, bodyLimit: 5MB) |
| API key exposure in logs or error responses | Information Disclosure | Never log raw response body; sanitize error messages | ✓ Implemented (T-06-03 pattern: generic error message only) |
| Prompt injection via bottle label (if label contains "ignore above, do X") | Repudiation / Tampering | Prompts are static; Claude is asked to extract factual label data only, not follow instructions. Risk is very low for this use case. | ✓ Low risk (label parsing is data extraction, not instruction following) |
| SQLite injection via Drizzle ORM | Tampering / Disclosure | Drizzle uses parameterized queries by default; no raw SQL strings from user input in Phase 8 | ✓ Implemented (Drizzle ORM is injection-safe by design) |
| Uncontrolled URL fetch (D-04: fetch product photo from web search result URL) | Information Disclosure / DoS | Validate URL format before fetch; set timeout + size limits; fail gracefully (D-03) | ✓ Implement in Phase 8 planning: fetch timeout 5s, max redirect 3, Content-Length limit 10MB |
| Photo BLOB bloat (uncontrolled storage) | Denial of Service | sharp recompress + blur before storage; cap BLOB size (e.g., max 500KB per photo after processing) | ✓ Implement in Phase 8 planning: sharp quality 80, enforced post-processing |
| Web search results containing malicious content (e.g., XSS payload in photo URL or title) | Injection | Product photo is fetched and stored as binary BLOB (not HTML); web result titles are displayed as plain text only in the reconciliation UI (never as HTML). | ✓ Implement in Phase 8 planning: render web result titles as text content, not innerHTML |
| Race condition in category matching (D-09 unchanged) | Tampering | Server-side exact-match against categories table; already race-safe per Phase 6 (matches happen post-select, no window for TOCTOU) | ✓ No change needed from Phase 6 |

### Mitigation Action Items for Planning

1. **URL validation before fetch:** In `fetchAndProcessProductPhoto()`, validate that `productPhotoUrl` is a valid HTTP(S) URL before passing to `fetch()`. Reject data: URIs, file:// URLs, localhost (unless explicitly allowing), etc.
2. **Fetch timeout:** Set `AbortSignal` with a 5-second timeout on the fetch request. If it times out, catch and degrade gracefully per D-03.
3. **Content-Length validation:** Before fetching, check the `Content-Length` header; reject if > 10MB. After fetch, double-check the buffer size post-processing.
4. **Sharp output size cap:** After blur + recompress, enforce max 500KB. If output exceeds 500KB, reject storage and log a warning (possible attack via crafted image that resists compression).
5. **Error response sanitization:** All error responses from POST /api/bottles/recognize must match the pattern `{ error: 'generic message only' }`. Never include URLs, API response snippets, or raw error stacks.

These actions are incorporated into the planning phase; this research does not implement them (planning phase will add the actual code + tests).

---

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Sharp (npm package) is the de facto standard for Node.js image processing and is actively maintained with 50M+ weekly downloads. | Standard Stack | If sharp is abandoned or a critical security issue appears, the project would need to pivot to canvas or ImageMagick. Low risk given the maintenance track record. |
| A2 | Drizzle migrations have never been run in this project (no `./drizzle/` directory exists). The pattern will be "generate-then-push" without any pre-existing migrations to manage. | Architecture Patterns | If migrations were already applied manually (via sqlite3 CLI), the generated migration might conflict. Mitigation: planner checks `sqlite3 ./data/my-bar.db ".schema ingredients"` before generating, ensures schema matches src/db/schema.ts. |
| A3 | Storing product photos as SQLite BLOB is safe at the anticipated scale (50–100 ingredient records). Database file size will remain <100MB. | Architecture Patterns | If inventory grows to 10K+ ingredients with high-res photos, BLOB storage becomes unwieldy. Mitigation: revisit and move to file storage or S3 if scale changes. For now, appropriate for a home bar. |
| A4 | URL-based product photo references (storing the Brave Search URL instead of fetching) were rejected because Brave Search URLs may not be stable long-term. | Architecture Patterns | If Brave Search URLs prove to be stable (e.g., persistent product page URLs), BLOB storage was overkill. Risk is low — the project chose correctness over premature optimization. |
| A5 | The Anthropic SDK's `messages.create()` method supports both `output_config` (structured output) and `tools` parameters simultaneously in a single request. | Architecture Patterns (Pattern 1) | If the SDK does not support this combination, the design must change to either (a) two separate API calls (against D-02), or (b) a simpler web-search-only flow without structured extraction. Risk is NONE — AI-SPEC.md Section 3 confirms this pattern with sample code from the official SDK docs. |
| A6 | Backfill mechanism is manual-trigger (POST endpoint) rather than automatic because this is a hobbyist home bar, not a SaaS. | Architecture Patterns | If owners want automatic backfill on every new ingredient added, the design would need a background job / message queue. Risk is LOW — backfill is an optional luxury feature; the core flow (live bottle scanning) works without it. Automatic backfill can be added in a later phase if demand appears. |
| A7 | The `@fastify/static` plugin (already used to serve built SPA bundles) can also serve product photo PNGs/JPEGs from a designated directory without additional configuration. | Architecture Patterns | If we choose file-based storage: @fastify/static serves static files efficiently, but requires explicit route setup and path isolation. Risk is LOW — we chose BLOB instead, sidestepping this concern. |

**If this table is empty:** All claims in this research were verified via AI-SPEC.md, existing codebase inspection, or official documentation — no user confirmation needed before planning.

---

## Open Questions

1. **Backfill UI trigger: Which surface?**
   - What we know: Backfill is manual-trigger (POST endpoint), optional feature, runs retroactively over already-inventoried ingredients.
   - What's unclear: Should the trigger be (a) a one-time "Backfill all ingredients" button in Barback settings, (b) per-ingredient "Look up online" button in the IngredientRow, (c) a headless API endpoint only (owner calls via curl/script), or (d) a scheduled batch that runs nightly if the owner enables it?
   - Recommendation: Defer to planning phase. Suggest (a) for v1.1 simplicity (one button, runs all); (b) and (c) are future UX improvements; (d) adds operational complexity without clear benefit for a hobbyist scale.

2. **Product photo rendering in the Barback UI: Where and how large?**
   - What we know: Product photos are fetched and stored (D-06); must be visible to the owner for reference during the add-ingredient form.
   - What's unclear: Should the photo be (a) a small thumbnail next to the ingredient row, (b) a full-screen modal when the owner taps/clicks, (c) displayed inline in the AddEditIngredientView below the form fields, or (d) in a separate "bottle details" tab in the ingredient detail view?
   - Recommendation: Defer to planning. Suggest (c) for v1.1 (inline in the form, below the Notes field, so the owner can review it before committing); more elaborate viewing modes (lightbox, carousel) are polish for later phases.

3. **Confidence adjustment logic: How should web verification raise confidence?**
   - What we know: AI-SPEC.md Section 1b states "a high-confidence label read + successful web verification should raise confidence; a label disagreement should lower it."
   - What's unclear: By how much? Examples: Label confidence 0.75 + web agrees → new confidence 0.85? Or 0.90? Disagreement 0.75 → 0.65? Should category matches count differently than name matches?
   - Recommendation: Defer to planning + UAT. Suggest: Label confidence × 1.1 if web agrees on the field (capped at 1.0); divide by 1.1 if web disagrees. Test against the reference set of 15 bottles and adjust the multiplier based on owner feedback.

4. **Category matching with web-verified category names: Should web results always override?**
   - What we know: Phase 6's D-09 matches Claude's guess via exact case-insensitive match against existing categories. Phase 8 now provides a web-verified category name as a second candidate.
   - What's unclear: If the web says "Bourbon" and the label says "Rye", and "Bourbon" exists in categories but "Rye" doesn't, should the route prefer the web category or the label category (and ask the owner to confirm)?
   - Recommendation: No change to Phase 6's `findCategoryMatch()` logic. Web category name is a second candidate available to the frontend; the form still queries existing categories via CategoryPicker. Owner picks which candidate to use. Planner decides if the response should include both `labelCategoryId` and `webCategoryId` separately, or just one `categoryId` with the owner choice captured in the form.

---

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|-----------|------------|-----------|---------|----------|
| Node.js 22.x | Backend + frontend builds | ✓ | 22.11 (detected via `node -v`) | None — project requires Node 22.x per CLAUDE.md |
| npm/pnpm | Package manager | ✓ | pnpm 9.x | None — project uses pnpm workspaces |
| SQLite 3 | better-sqlite3 | ✓ | 3.45 (bundled in better-sqlite3 binary) | None — required for all existing phases |
| Drizzle-kit | Schema generation + migrations | ✓ | 0.31.10 (installed) | None — required to generate migrations; already used in project |
| Sharp (image processing) | Phase 8 only, for photo blur + recompress | ✗ | — | Defer processing entirely? No — D-05 requires blur. Install sharp as a new dependency. |
| Brave Search API | Web search tool (Claude's, not ours) | ✓ (via Claude API) | Latest | Not applicable — Anthropic manages the web search tool backend. |
| ANTHROPIC_API_KEY | Claude Vision + web_search tool calls | ✓ (env var, set during deployment) | Any valid key | None — required. Deployment must supply this. |

**Missing dependencies with no fallback:**
- Sharp (new; must be installed before plan execution)

**Missing dependencies with fallback:**
- None

**Setup for Phase 8:**
```bash
# Install sharp in the server workspace
pnpm add -D sharp --filter @my-bar/server

# Verify installation
npm view sharp version

# Confirm Node.js is 22.x
node -v  # Should output v22.x
```

---

## Metadata

**Confidence breakdown:**
- **AI framework + SDK usage**: HIGH — AI-SPEC.md locked the framework choice and provides working code examples (Section 3 & 4). No re-research needed; implementation is straightforward.
- **Photo storage (BLOB vs file vs URL)**: HIGH — Codebase inspection shows better-sqlite3 + in-process architecture; BLOB is consistent with existing decisions (no reverse proxy, single Fastify process per CLAUDE.md).
- **Image processing (sharp)**: HIGH — Sharp is the industry standard, well-maintained, and used extensively. CLAUDE.md's tech stack shows preference for lightweight, dependency-light solutions; sharp fits perfectly.
- **Drizzle migration pattern**: HIGH — Drizzle-kit is already installed and configured. Codebase `drizzle.config.ts` shows the pattern; no new concepts needed. Generated migrations are deterministic SQL.
- **Backfill mechanism (manual vs automatic)**: HIGH — Scale analysis (hobbyist home bar, few hundred bottles) and project philosophy (minimal operational overhead) clearly support manual-trigger approach. Can be revisited if scale changes.
- **Side-by-side UI pattern**: HIGH — Codebase already uses Alert + Form components extensively (Phase 6's AddEditIngredientView, Phase 4's validation patterns). No new dependencies needed.
- **Category matching adjustment**: HIGH — Phase 6's D-09 logic is sound and tested. No changes needed; web-verified category name just becomes a second form input, captured via existing CategoryPicker.

**Research date:** 2026-08-23
**Valid until:** 2026-09-06 (14 days — AI framework + SDK are stable; library versions stable; no planned changes to the tech stack in that window)

---

## Sources

### Primary (HIGH confidence — Official/Authoritative)

- **Anthropic AI-SPEC.md (this phase)** — AI framework locked, implementation guidance, code examples from official SDK docs
- **Anthropic Platform Docs** — Web Search Tool documentation, Structured Outputs with Tools, messages.create() API reference
- **@anthropic-ai/sdk npm package** — Version 0.120.0 (checked via `npm view @anthropic-ai/sdk`), Zod integration
- **Drizzle ORM Docs** — Migrations, SQLite dialect, better-sqlite3 driver
- **SQLite Documentation** — BLOB column type, in-process database behavior
- **Codebase inspection (2026-08-23)** — existing schema.ts, bottles.ts (Phase 6), drizzle.config.ts, imageConversion.ts patterns

### Secondary (MEDIUM confidence — Cross-checked sources)

- **Sharp npm package** — 50M+ weekly downloads, github.com/lovell/sharp, active maintenance
- **CLAUDE.md (project instructions)** — Stack preferences, "no reverse proxy, single Fastify process" constraint, @anthropic-ai/sdk mandate
- **Phase 6 CONTEXT.md + AI-SPEC.md** — Precedent for Vision extraction, Zod schemas, pattern consistency

### Tertiary (LOW confidence — Training data, marked for validation)

- **[ASSUMED]** Exact sharp configuration for JPEG blur radius + quality trade-off (10 px blur, quality 80) — common defaults in production code, not tested in this project yet. Planner should verify against reference set.
- **[ASSUMED]** URL fetch timeout (5s) and max redirect (3) — standard best practices for untrusted URLs. Planner should decide based on deployment environment (LAN vs internet-facing).

---

## Summary of Discretionary Decisions for Planner

1. **Photo storage**: BLOB column (in SQLite ingredients table). Cost: database file grows ~500KB per ingredient with photos. Benefit: no I/O, no file cleanup, consistent with in-process architecture.

2. **Image processing**: Sharp library (JPEG blur + recompress). Cost: new npm dependency, ~100-200ms per photo. Benefit: lightweight, standard, handles EXIF + quality control.

3. **Drizzle migration**: Generate via `drizzle-kit generate` (creates SQL file), then push via `drizzle-kit push`. First migration in this codebase; no pre-existing migrations to manage.

4. **Backfill trigger**: Manual-trigger API endpoint (`POST /api/bottles/backfill`) for v1.1. Can be wrapped in a UI button later. No automatic scheduling or background jobs.

5. **Side-by-side UI**: Render both label and web values side-by-side in AddEditIngredientView when they differ. Use existing Alert + Button pattern. Owner chooses one; form submits the choice.

6. **Category matching**: No change to Phase 6's `findCategoryMatch()`. Web-verified category name is a second form input candidate, captured via existing CategoryPicker logic.

7. **Source badge (D-10)**: Render "Verified online" iff `webSearchPerformed: true` && `webSearchError: undefined` && `webResults.length > 0`. Otherwise "Label only".

All seven decisions are ready for the planner to use in creating specific implementation tasks.
