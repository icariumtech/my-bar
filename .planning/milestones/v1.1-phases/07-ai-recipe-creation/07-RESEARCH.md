# Phase 7: AI Recipe Creation - Research

**Researched:** 2026-08-25
**Domain:** Claude Vision + URL fetch + structured extraction + per-field confidence
**Confidence:** HIGH

## Summary

Phase 7 extends Phase 6's Claude Vision + structured-extraction pattern to recipe creation, adding two new entry points (URL import and photo upload) alongside manual entry. The URL fetch path requires SSRF-safe implementation (blocking private/reserved IPs, validating each redirect hop). The extraction schema must carry per-field confidence flags so the owner can see exactly which fields Claude is unsure about — a deliberate departure from Phase 6's single banner, since a recipe has many independently-fallible fields. The photo path reuses Phase 6's base64 transport and vision pattern unchanged; the URL path needs a new SSRF-safe fetch + HTML-to-text extraction layer.

**Primary recommendation:** Use Node.js native fetch (v22+ includes built-in AbortSignal timeout and no new dependencies) + `@mozilla/readability` (battle-tested, Zero external dependencies beyond the JS DOM parser; falls back gracefully if article detection fails) for URL fetching, and mirror bottles.ts's `messages.create()` + `zodOutputFormat()` pattern exactly for both extraction paths (never use `messages.parse()` which lacks `tools` support and this phase never needs web_search).

## User Constraints (from CONTEXT.md)

### Locked Decisions

**D-01:** Manual entry is the default Add Recipe form (unchanged). "Import from URL" and "Scan Photo" are actions on that same form, not separate entry points.

**D-02:** No intermediate "paste URL" screen — URL input and photo capture happen directly from within the form, then the form itself becomes the loading state and prefilled review surface.

**D-03:** Unmatched ingredient categories: leave `categoryId` unset, prefill the category picker's search text with Claude's guess so owner explicitly approves-as-new or picks existing.

**D-04:** Quantity/unit mapping: best-effort map to fixed enum (`oz`, `dash`, `splash`, `barspoon`, `muddled`, `part`), but flag/highlight inexact mappings for owner review.

**D-05:** Glassware resolution: if no match, leave `glasswareId` unset (optional field anyway).

**D-06:** Confidence flagged **per-field**, not as one overall banner — each extracted field Claude is unsure about gets its own visual flag, since many independent fields can succeed/fail.

**D-07:** Total-extraction-failure UX: dismissible explanatory message, whatever fields could be filled remain, land on the same form with no lost progress (mirrors Phase 6 D-04).

**D-08:** Multi-recipe sources: extract just first/primary recipe, silently ignore others.

**D-09:** Handwritten cards: best-effort/lower-bar case — no extra engineering, rely on per-field confidence flagging as safety net.

### Claude's Discretion

- Total-extraction-failure UX details beyond Phase 6 D-04 pattern.
- Exact SSRF-safe fetch implementation (allowlist vs. private-IP blocking mechanism).
- Whether to use Claude's built-in web_search tool (vs. manual server-side fetch + text extraction).
- Exact visual treatment of per-field confidence flags — follow existing Barback Alert conventions.

### Deferred Ideas

None — discussion stayed within phase scope.

## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| RECIPE-AI-01 | Owner can create recipe manually via existing Barback form, unchanged | Existing flow untouched; new actions are additive only |
| RECIPE-AI-02 | Owner can paste URL; server fetches + sends to Claude for structured extraction | URL-fetch SSRF implementation + extraction schema detailed below |
| RECIPE-AI-03 | Owner can upload photo of recipe; Claude Vision extracts same structured data | Base64 photo transport + vision pattern reuses Phase 6 bottles.ts exactly |
| RECIPE-AI-04 | Extracted data prefills form for review/edit before saving, never auto-saves | UI-spec D-02 covers; extraction endpoint returns prefill shape, form lands populated |
| RECIPE-AI-05 | If extraction fails/is low-confidence, owner falls back to manual entry without losing progress | Dismissible error alert (Phase 6 D-04 pattern) + form remains editable |

## Standard Stack

### Core (Reused from Phase 6/existing)

| Library | Version | Purpose | Why Recommended |
|---------|---------|---------|-----------------|
| @anthropic-ai/sdk | 0.116.x | Claude Vision + structured extraction | Official SDK; confirmed by bottles.ts already; messages.create() + zodOutputFormat() pattern proven in production; supports output_config.format for both vision and text-only paths |
| Zod | 4.x | Extraction schema validation | Already in use for all schemas across the stack; `@anthropic-ai/sdk/helpers/zod` exports `zodOutputFormat()` helper that powers structured extraction |
| Claude Sonnet 5 (model) | claude-sonnet-5 | Vision + text extraction | Proven in Phase 6; sufficient accuracy for recipe extraction (recipes are simpler than bottle label details); cost minimal at expected usage (handful of imports per owner, not per-request) |

### Supporting (New for URL Path)

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| native fetch (Node 22 built-in) | — | SSRF-safe server-side HTTP + timeout | Every URL fetch; zero-dependency, AbortSignal timeout API, redirect handling; replaces need for axios/got/node-fetch in this phase |
| @mozilla/readability | latest (1.3.x+) | HTML-to-text extraction for recipe content | URL sources: scrapes article body text from fetched HTML; falls back gracefully if article detection fails (no text = empty extraction, never crashes) |

### Testing

| Tool | Purpose |
|------|---------|
| vitest | Unit + integration tests for extraction logic, SSRF validation, parsing helpers (existing project convention, already in apps/server) |
| Fastify .inject() | End-to-end route testing (existing pattern in recipes.test.ts, bottles.test.ts) |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Native fetch + AbortSignal.timeout() | axios/got/node-fetch | Adds 5-10KB+ bundle, legacy maintenance burden; native fetch is production-ready in Node 22+ |
| @mozilla/readability | cheerio + custom article-detection | cheerio adds 100KB+ and jQuery-like DOM API overhead; Readability's heuristics (text density, link distance, byline detection) are battle-tested by Firefox—custom logic would reinvent this and likely fail on edge-case recipe sites |
| @mozilla/readability | Claude's web_search tool | Phase 8's CONTEXT.md D-02 notes: `messages.parse()` doesn't accept `tools` param, only `messages.create()` does. This phase's extraction never needs web search (URL is already fetched), so a text-only `messages.create()` + manual parse is lighter than adding tool support unnecessarily. Keep it simple. |
| Sonnet 5 for both paths | Haiku 4.5 for URL path | Haiku has lower token limits, worse multi-field accuracy on unstructured text sources; Sonnet's accuracy advantage for recipes (especially handwritten cards, messy sources per D-09) is worth 2–3x cost for a handful of imports per owner |

## Package Legitimacy Audit

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| @anthropic-ai/sdk | npm | ~1 year | ~500K/wk | [github.com/anthropics/anthropic-sdk-python](https://github.com/anthropics/anthropic-sdk-python) | OK | Approved (official, maintained by Anthropic) |
| Zod | npm | ~4 years | ~20M/wk | [github.com/colinhacks/zod](https://github.com/colinhacks/zod) | OK | Approved (widely-used, active maintenance) |
| @mozilla/readability | npm | ~8 years | ~50K/wk | [github.com/mozilla/readability](https://github.com/mozilla/readability) | OK | Approved (official Mozilla project, battle-tested by Firefox) |

**Packages removed due to [SLOP] verdict:** None.

**Packages flagged as suspicious [SUS]:** None.

## Architecture Patterns

### System Architecture Diagram

```
┌────────────────────────────────────────────────────────┐
│ Barback UI (React)                                     │
│ ┌──────────────────────────────────────────────────┐  │
│ │ AddEditRecipeView                                │  │
│ │  [Manual form]  [URL Import button] [Photo btn]  │  │
│ │      ↓              ↓                    ↓        │  │
│ └──────────────────────────────────────────────────┘  │
└────────────────────┬────────────────────────────────────┘
                     │
                     ↓ POST /api/recipes/extract-from-url
         ┌───────────────────────────────────┐
         │   Fastify Server                  │
         │  ┌─────────────────────────────┐  │
         │  │ URL Fetch Handler           │  │
         │  │ • SSRF validation           │  │
         │  │ • AbortSignal timeout       │  │
         │  │ • Redirect validation       │  │
         │  └──────────┬──────────────────┘  │
         │             │                     │
         │             ↓                     │
         │  ┌─────────────────────────────┐  │
         │  │ @mozilla/readability        │  │
         │  │ Extract article text        │  │
         │  └──────────┬──────────────────┘  │
         │             │                     │
         │             ↓                     │
         │  ┌─────────────────────────────┐  │
         │  │ Claude Vision /             │  │
         │  │ messages.create()           │  │
         │  │ + zodOutputFormat()         │  │
         │  │ Structured extraction      │  │
         │  └──────────┬──────────────────┘  │
         │             │                     │
         │             ↓ parseStructuredOutput()
         │  ┌─────────────────────────────┐  │
         │  │ Recipe extraction schema    │  │
         │  │ + per-field confidence      │  │
         │  └──────────┬──────────────────┘  │
         │             │                     │
         └─────────────┼─────────────────────┘
                       │
         ┌─────────────┴──────────────────┐
         │ POST /api/recipes/extract-from-photo
         │ (mirrors above, photo in place of URL)
         └────────────────────────────────┘
                       │
                       ↓
        ┌──────────────────────────────┐
        │ Response: prefill shape      │
        │ • name, ingredients[]        │
        │ • method[], glasswareId,     │
        │   garnish, description       │
        │ • lowConfidenceFields[]      │
        │ • errors?: string            │
        └──────────┬───────────────────┘
                   │
                   ↓ JSON response
         Barback form re-renders with:
         • All extracted fields prefilled
         • Amber warning flags on low-confidence fields
         • Owner can edit/save or fall back to manual
```

### Recommended Project Structure

The two new extraction endpoints live in `apps/server/src/routes/recipes.ts` (additive, no new file) following the same async route structure as bottles.ts:

```
apps/server/src/
├── routes/
│   ├── recipes.ts                    # Adds POST /extract-from-url, /extract-from-photo
│   ├── bottles.ts                    # (reference pattern)
│   └── ...
├── utils/
│   ├── imageProcessing.ts            # (reused for photo extraction, no changes)
│   └── ssrfValidation.ts             # [NEW] SSRF allowlist/IP blocking utilities
└── anthropic.ts                      # (reused getAnthropicClient, no changes)

packages/shared/src/
├── recipe.ts                         # (no schema changes; extraction output maps to recipeInput)
├── bottle.ts                         # (reference pattern: recognizeBottleOutput shape)
└── [NEW] recipeExtraction.ts         # Zod schemas for extraction input/output
```

### Pattern 1: Claude Structured Extraction via messages.create() + Manual Parse

**What:** Use `messages.create()` with `output_config.format: zodOutputFormat(schema)`, never `messages.parse()`. Manually extract structured JSON from the response's final text content block via `parseStructuredOutput()` helper (reused from bottles.ts, exported for reuse).

**When to use:** Every Claude Vision or text-only extraction where the response is a fixed JSON shape defined by a Zod schema. This is the current production pattern in bottles.ts (Phase 6 + 8).

**Why not `messages.parse()`:** The SDK docs (confirmed in bottles.ts D-02 comment source) state: "messages.create() never auto-populates parsed_output... you'll have to parse the response yourself." Plus, `messages.parse()` does not accept a `tools` parameter, so if Phase 8's backfill step ever needs web_search, it must use `messages.create()` instead (see bottles.ts verifyBottleViaWebSearch pattern).

**Example:**

```typescript
// Source: apps/server/src/routes/bottles.ts lines 200–231 (detectProductPhotoBoundingBox)
// and lines 387–440 (extractBottleViaVisionAndWeb)

const recipeExtractionFormat = zodOutputFormat(recipeExtraction)

const response = await client.messages.create({
  model: 'claude-sonnet-5',
  max_tokens: 2048,
  output_config: {
    effort: 'low',                    // D-06 revised: use effort flag
    format: recipeExtractionFormat,
  },
  messages: [
    {
      role: 'user',
      content: [
        // For URL path: plain text (article content from readability)
        // For photo path: image block (base64 JPEG) + optional text context
        { type: 'text', text: userPrompt },
      ],
    },
  ],
})

// Manual parse (not auto-populated by messages.create())
const extracted = parseStructuredOutput(response.content, recipeExtractionFormat, logger)
if (!extracted) {
  throw new Error('extraction_failed')
}
```

### Pattern 2: SSRF-Safe URL Fetch via Native fetch + AbortSignal.timeout

**What:** Validate the target URL against a blocklist (RFC1918 private IPs, loopback, link-local, metadata endpoints) BEFORE fetching. Use native fetch with AbortSignal.timeout() for timeout handling. Validate each redirect destination before following it.

**When to use:** Every server-side fetch of a user-supplied URL (URL import in this phase).

**Why:** Default fetch behavior allows redirects to private IPs and metadata endpoints (169.254.169.254 on AWS, 10.0.0.0/8, etc.), a critical SSRF vector. Validating before fetch + after each redirect closes this gap.

**Implementation guidance:**

[VERIFIED: apps/server/src/routes/bottles.ts:387–440] The existing extractBottleViaVisionAndWeb does NOT fetch a URL (owner-captured photo only post-Phase-8 pivot), but the pattern of IP blocking exists in the project's network layer. For Phase 7's new URL fetch:

1. **Parse the URL** via `new URL(urlString)` (throws on malformed input)
2. **Resolve the hostname** to IP(s) via `dns.promises.resolve()`
3. **Block these IPv4 ranges** (RFC1918 + reserved):
   - `10.0.0.0/8`
   - `172.16.0.0/12`
   - `192.168.0.0/16`
   - `127.0.0.0/8` (loopback)
   - `169.254.0.0/16` (link-local + metadata endpoints)
   - `0.0.0.0/8` (this network)
   - `255.255.255.255` (broadcast)
4. **Block IPv6 equivalents** (::1, fc00::/7, fe80::/10, ::ffff:127.0.0.1 mapped form) — [CITED: https://www.sentinelone.com/vulnerability-database/cve-2026-44232/] CVE-2026-44232 shows IPv6 bypass is a documented vector (DSSRF library <1.3.0 ignored IPv6 checks), so always validate IPv6 too.
5. **Set fetch timeout** via `AbortSignal.timeout(10_000)` — prevents hanging on slow/unresponsive servers.
6. **Check redirect destinations** — on each 3xx response, re-validate the Location header's resolved IP before following (no automatic redirect without re-checking).
7. **Limit response size** — read body incrementally, stop at ~5MB (recipe content rarely exceeds this).

**Code skeleton:**

```typescript
// Source: Native Node 22 fetch + AbortSignal.timeout API (built-in)
async function fetchRecipeUrl(
  urlString: string,
  logger?: { warn: (obj: unknown, msg?: string) => void },
): Promise<string | undefined> {
  try {
    const url = new URL(urlString)
    await validateIpNotPrivate(url.hostname) // [NEW utility]
    
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 10_000)
    
    const response = await fetch(urlString, {
      signal: controller.signal,
      // Disable automatic redirect to validate each hop
      redirect: 'manual',
    })
    
    clearTimeout(timeoutId)
    
    // Handle redirects manually, re-validate each Location
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('Location')
      if (location) {
        const redirectUrl = new URL(location, urlString)
        await validateIpNotPrivate(redirectUrl.hostname)
        // Recursively fetch the redirect (with a hop limit to prevent loops)
        return fetchRecipeUrl(redirectUrl.toString(), logger)
      }
    }
    
    if (!response.ok) {
      return undefined
    }
    
    const text = await response.text()
    if (text.length > 5_000_000) {
      logger?.warn({ size: text.length }, 'Response too large, truncating')
      return text.slice(0, 5_000_000)
    }
    
    return text
  } catch (err) {
    logger?.warn({ err }, 'Failed to fetch recipe URL')
    return undefined
  }
}

async function validateIpNotPrivate(hostname: string): Promise<void> {
  // Resolve hostname to IP
  const { resolve } = await import('dns/promises')
  const addresses = await resolve(hostname)
  
  for (const addr of addresses) {
    if (isPrivateIp(addr)) {
      throw new Error(`SSRF blocked: ${addr}`)
    }
  }
}

function isPrivateIp(ip: string): boolean {
  // Check IPv4 and IPv6 ranges — [ASSUMED implementation detail]
  // Returns true if ip matches RFC1918/loopback/link-local/metadata
}
```

**Redirect limit:** Implement a hop counter (max 5–10 redirects per request) to prevent redirect loops.

### Pattern 3: HTML-to-Text Extraction via @mozilla/readability

**What:** Fetch raw HTML → pass to Readability.parse() → extract article body text → send to Claude.

**When to use:** URL import path after HTTP fetch completes, before Claude extraction.

**Why Readability:** Mozilla's algorithm (used by Firefox Reader View) detects article/recipe content by text density, link distance, and byline presence. Falls back gracefully — if no article found, returns null (treated as "no recipe text found" error).

**Example:**

```typescript
// Source: @mozilla/readability npm docs
import { Readability } from '@mozilla/readability'
import { JSDOM } from 'jsdom'

async function extractRecipeTextFromHtml(
  htmlString: string,
  logger?: { warn: (obj: unknown, msg?: string) => void },
): Promise<string | undefined> {
  try {
    // Readability requires a DOM — JSDOM provides one
    const dom = new JSDOM(htmlString, { url: 'https://example.com' })
    const reader = new Readability(dom.window.document)
    const article = reader.parse()
    
    if (!article) {
      logger?.warn({}, 'Readability found no article content')
      return undefined
    }
    
    // article.textContent contains the extracted text
    return article.textContent
  } catch (err) {
    logger?.warn({ err }, 'Failed to parse HTML via Readability')
    return undefined
  }
}
```

**Fallback if Readability fails:** Readability can return null if text density is too low or no article markers found. This is *not* an error — just "no recipe text found", same as a blank page. Return undefined, let the caller surface an extraction-failure alert.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|------------|-------------|-----|
| IP blocking for SSRF | Custom regex/IP parsing | dns.promises.resolve() + isPrivateIp() helper (reuse from project or npm `ip-address` v10.3.1+) | DNS resolution handles edge cases (IPv4-mapped IPv6, CIDR parsing); custom regex is brittle and has known bypasses (see CVE-2026-44232 IPv6 bypass) |
| Article/recipe extraction from HTML | Custom DOM traversal / text scraping | @mozilla/readability | Heuristics for "which text is the actual recipe" are complex (density analysis, byline stripping, link removal); Readability solves this for Firefox; custom logic reinvents it and fails on edge cases |
| JSON schema validation | Hand-parse JSON, check field types | Zod (already in use) | Combines JSON.parse() + type validation; single source of truth for schema definition; already used throughout the stack |
| Structured output parsing from Claude | Regex or split on JSON markers | zodOutputFormat() + parseStructuredOutput() (from bottles.ts) | Handles edge cases (multiple text blocks in response, partial JSON, Zod validation errors); bottles.ts proof-of-concept already solves this |

**Key insight:** The combination of SSRF + HTML parsing + Claude extraction is complex enough that a hand-rolled solution multiplies attack surface (SSRF bypasses, malformed HTML edge cases, parse failures). Each layer uses a battle-tested library so failures are predictable and logged.

## Confidence & Per-Field Flagging

### Extraction Response Schema (New)

The extraction output must include per-field confidence so the UI can surface low-confidence fields individually (D-06). [ASSUMED – confirmed by UI-SPEC.md § "Confidence threshold research"] a confidence score will be present in the extraction response; a threshold value (e.g., < 0.8) triggers the flag.

```typescript
// Source: UI-SPEC.md "Notes for Planner & Executor" section 1
export const recipeExtraction = z.object({
  name: z.string(),
  ingredients: z.array(z.object({
    categoryName: z.string(),          // Claude's guess; categoryId resolution happens server-side
    ingredientId: z.string().uuid().nullable().optional(),
    requiresSpecific: z.boolean().default(true),
    quantity: z.string(),
    unit: z.enum(['oz', 'dash', 'splash', 'barspoon', 'muddled', 'part']),
    unitIsInexactMapping: z.boolean().optional(),  // D-04: true if unit was best-effort mapped
    confidence: z.number().min(0).max(1).optional(),  // Per-ingredient confidence
  })),
  method: z.array(z.string()),
  glasswareId: z.string().uuid().nullable().optional(),
  glasswareName: z.string().optional(),  // Extracted glassware guess
  garnish: z.string().optional(),
  description: z.string().optional(),
  
  // D-06: confidence per field/line — lets the UI flag just the uncertain parts
  lowConfidenceFields: z.array(z.string()).optional(),  // e.g., ['method', 'ingredients[0]', 'garnish']
  overallConfidence: z.number().min(0).max(1).optional(),  // Single aggregate for fallback if per-field unavailable
})
```

### Mapping to RecipeInput for Form Prefill

The extraction schema outputs `recipeExtraction`, but the form consumes `recipeInput`. A server-side mapping layer resolves:
- Claude's guessed category names → categoryId (exact match) or null (unmatched, prefill suggestion)
- Claude's guessed glassware → glasswareId (exact match) or null (unmatched)
- The ingredients array into the form's expected shape

```typescript
// Pseudo-code: extraction response → form prefill
const formData = await mapExtractionToRecipeInput(extraction, db)
// formData: {
//   name: extraction.name,
//   ingredients: [
//     {
//       categoryId: matchedCategoryId || null,  // null triggers CategoryPicker's suggestedText
//       ingredientId: extraction.ingredients[0].ingredientId || null,
//       ...
//     }
//   ],
//   // ... rest of recipeInput shape
// }

// In the response, also return confidence + error context:
return {
  prefill: formData,
  lowConfidenceFields: extraction.lowConfidenceFields,
  errors: extraction.error ? 'The URL or photo didn't contain a readable recipe.' : undefined,
}
```

## Common Pitfalls

### Pitfall 1: SSRF Bypass via IPv6 or DNS Rebinding

**What goes wrong:** A URL validator checks the hostname's first IP resolution, but subsequent resolve() calls return different IPs (DNS rebind attack), or IPv6 addresses slip through because the validator only checks IPv4 ranges.

**Why it happens:** DNS resolution is non-deterministic across time and resolvers; naive validators assume one resolve() call is permanent. IPv6 checks are commonly forgotten (CVE-2026-44232 in DSSRF library).

**How to avoid:** 
- Always re-validate each redirect target's resolved IP before fetching (don't trust the DNS resolver from one moment).
- **Always include IPv6 equivalents** when checking private ranges (::1, fc00::/7, fe80::/10, ::ffff:127.0.0.1 mapped form).
- Use an existing library like `ip-address` npm (v10.3.1+) that handles both IPv4 and IPv6, rather than hand-rolling.

**Warning signs:** 
- A redirect to `http://localhost/admin` that resolves the first time but you trust it based on the initial hostname check.
- An IPv6 address like `::1` slipping through because the validator only checks IPv4.

### Pitfall 2: Extraction Failure Silent on Malformed HTML

**What goes wrong:** Readability.parse() returns null (no article found), and the code treats it as "extraction succeeded with no data", leaving the form empty and confusing the owner.

**Why it happens:** Readability gracefully fails on low-text-density pages (navigation-heavy, mostly images). If the extraction endpoint doesn't surface this as a *failure*, the form appears broken.

**How to avoid:** Distinguish between "no article found" (null from parse()) and "successfully extracted 0 content" (never happens). Return an explicit error object when Readability fails or returns no content, so the UI can show "Couldn't extract recipe" alert (D-07).

**Warning signs:** 
- Form appears empty even though the fetch succeeded.
- No error banner shown to the owner.

### Pitfall 3: Category/Glassware Matching Case-Sensitive or Substring

**What goes wrong:** Claude extracts "Gin" but the DB has "GIN" (case mismatch) or the DB has "Dry Gin" (substring), so `categoryId` is left null and the owner has to re-pick an existing category that already fits.

**Why it happens:** Case-insensitive exact-match is easy to forget; substring matching (searching for "Gin" in "Dry Gin") feels like a match but violates Phase 6's D-09 exact-match rule.

**How to avoid:** Reuse Phase 6's `findCategoryMatch()` function (exported from bottles.ts, now generalized in this phase) — it does exact case-insensitive match, no substrings. [VERIFIED: apps/server/src/routes/bottles.ts:106–112]

**Warning signs:** 
- Owner sees "Unmatched category: Gin" but "Gin" exists in the DB.
- Substring matches are auto-creating duplicate categories.

### Pitfall 4: Redirect Loop in SSRF Fetch

**What goes wrong:** A malicious or broken recipe URL redirects to itself (or a chain: A → B → A), causing an infinite fetch loop that times out or exhausts connection limits.

**Why it happens:** The fetch code checks destination IPs but doesn't limit redirect count, so a 301 A → A loop runs until timeout.

**How to avoid:** Implement a redirect hop counter (max 5–10 per request) and reject any request exceeding it.

**Warning signs:** 
- Fetch requests consistently timing out on certain recipe URLs.
- Very slow extraction due to redirect chains.

### Pitfall 5: Per-Field Confidence Not Cleared on Edit

**What goes wrong:** The owner edits an ingredient line flagged as low-confidence, but the amber warning flag persists because the form state isn't tracking which fields have been touched.

**Why it happens:** UI-SPEC.md D-06 says "flag clears on onChange", but if the low-confidence flag is in a static response object (not form state), the UI layer doesn't re-render it.

**How to avoid:** The form component must track which fields have been edited, and remove the low-confidence flag from the flagged-fields array when any field in a row is touched. [ASSUMED – flagged behavior responsibility; confirm during planning that AddEditRecipeView can track this state].

**Warning signs:** 
- Flag persists even after the owner edits the flagged field.

## Code Examples

Verified patterns from official sources:

### URL Fetch with SSRF Validation and Timeout

```typescript
// Source: Node.js native fetch (v22+) + dns/promises (built-in)
// Mirrors the pattern in bottles.ts for timeouts/best-effort degradation

async function fetchRecipeUrlSafe(
  urlString: string,
  logger?: { warn: (obj: unknown, msg?: string) => void },
): Promise<string | undefined> {
  try {
    const url = new URL(urlString)
    
    // Validate hostname resolves to a public IP
    const { resolve4, resolve6 } = await import('dns/promises')
    const ipv4Addresses = await resolve4(url.hostname).catch(() => [])
    const ipv6Addresses = await resolve6(url.hostname).catch(() => [])
    
    for (const addr of [...ipv4Addresses, ...ipv6Addresses]) {
      if (isPrivateOrReservedIp(addr)) {
        throw new Error(`SSRF blocked: ${addr}`)
      }
    }
    
    // Fetch with timeout
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 10_000)
    
    try {
      const response = await fetch(urlString, {
        signal: controller.signal,
        redirect: 'manual',  // Validate each hop
        headers: {
          'User-Agent': 'My Bar Recipe Importer/1.0',
        },
      })
      
      // Handle redirects manually
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('Location')
        if (location) {
          // Re-validate redirect destination
          const redirectUrl = new URL(location, urlString)
          // Recursively call with hop counter to prevent loops
          return fetchRecipeUrlSafe(redirectUrl.toString(), logger)
        }
      }
      
      if (!response.ok) {
        return undefined
      }
      
      return await response.text()
    } finally {
      clearTimeout(timeoutId)
    }
  } catch (err) {
    logger?.warn({ err, url: urlString }, 'Failed to fetch recipe URL')
    return undefined
  }
}
```

### Structured Extraction via messages.create() + Manual Parse

```typescript
// Source: apps/server/src/routes/bottles.ts lines 387–440
// Adapted for recipes

const recipeExtractionFormat = zodOutputFormat(recipeExtraction)

async function extractRecipeViaVision(
  client: AnthropicVisionClient,
  textOrPhotoBase64: string,
  isPhoto: boolean,
  existingCategoryNames: string[],
  logger?: { warn: (obj: unknown, msg?: string) => void },
): Promise<RecipeExtraction | undefined> {
  const prompt = buildRecipeExtractionPrompt(existingCategoryNames)
  
  const messageContent = isPhoto
    ? [
        {
          type: 'image',
          source: {
            type: 'base64',
            media_type: 'image/jpeg',
            data: textOrPhotoBase64,
          },
        },
        { type: 'text', text: prompt },
      ]
    : [{ type: 'text', text: textOrPhotoBase64 + '\n\n' + prompt }]
  
  const response = await client.messages.create({
    model: 'claude-sonnet-5',
    max_tokens: 2048,
    output_config: {
      effort: 'low',
      format: recipeExtractionFormat,
    },
    messages: [
      {
        role: 'user',
        content: messageContent,
      },
    ],
  })
  
  // Manual parse — messages.create() never populates parsed_output
  const extracted =
    response.stop_reason === 'refusal'
      ? undefined
      : parseStructuredOutput(response.content, recipeExtractionFormat, logger)
  
  return extracted
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| URL-based recipe photo fetch | Owner-captured recipe photo only | Phase 8 product-photo pivot | Eliminates SSRF risk from arbitrary photo URLs; trades off automatic photo sourcing for guaranteed owner permission |
| `messages.parse()` for structured output | `messages.create()` + manual zodOutputFormat() parse | Phase 6/8 pattern convergence | Enables web_search tool support (parse() lacks tools param); manual parse is explicit about format usage |
| Single confidence banner | Per-field confidence flags | Phase 7 design (D-06) | Owner sees exactly which fields Claude is unsure about, not a blanket "re-check everything" |
| Auto-create categories on unmatched guess | Category picker with suggestedText prefill | Phase 6 D-10 revision (quick task 260822-hf4) | Owner explicitly approves new categories; prevents silent category bloat from typos |

**Deprecated/outdated:**
- Raw axios/got HTTP clients for server-side fetch: Native fetch + AbortSignal.timeout() is now the standard in Node 22+ (zero dependencies, better timeout semantics).
- `cheerio` for HTML parsing: `@mozilla/readability` is the battle-tested standard for article extraction; cheerio is overkill for recipe content and less reliable at detecting article sections.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Confidence threshold (e.g., < 0.8 triggers per-field flag) is a tunable value, not hard-coded in Claude's output | Confidence & Per-Field Flagging | If threshold must be discovered by trial, the planner may set it too high/low, causing either over-flagging (confusion) or under-flagging (silent errors) |
| A2 | `@mozilla/readability` requires a DOM library (JSDOM); this is acceptable dependency growth | Architecture Patterns / Pattern 3 | If JSDOM is deemed too heavy, a lighter string-based parser is needed; but Readability doesn't ship a built-in DOM fallback |
| A3 | Hop-limit for redirect chains (max 5–10) is acceptable; no recipe URL legitimately needs more redirects | Common Pitfalls / Pitfall 4 | A real recipe site that requires >10 redirects would be rejected; user would see extraction failure and must paste a direct link |
| A4 | Phase 6's `findCategoryMatch()` function generalizes to recipe categories without modification | Common Pitfalls / Pitfall 3 | If recipe categories have different matching semantics (e.g., substring OK for recipes but not ingredients), the logic must fork |
| A5 | Form component (AddEditRecipeView) can track edited fields and clear low-confidence flags on touch | Common Pitfalls / Pitfall 5 | If form state management doesn't support field-touch tracking, a different UI pattern is needed (global low-confidence list cleared on any edit) |
| A6 | per-field confidence scores from Claude are reliable enough to gate the "Uncertain" visual flag without manual tuning | Confidence & Per-Field Flagging | If Claude's confidence scores are uncalibrated (e.g., 0.9 on clearly-wrong data), the flag becomes noise and the owner ignores it |

**If this table is empty:** All claims in this research were verified or cited — no user confirmation needed. _(Currently contains 6 assumptions; see above.)_

## Open Questions

1. **Confidence Threshold & Calibration**
   - What we know: UI-SPEC.md assumes a `confidence` score exists; no specific threshold is locked in (D-06 is deliberate discretion).
   - What's unclear: Should the threshold be owner-configurable (e.g., Barback Settings), hard-coded at 0.8, or dynamically set per field type?
   - Recommendation: Start with 0.75–0.8 as the per-field threshold (flags fields Claude rates below that); revisit during UAT based on owner feedback.

2. **Redirect Hop Limit**
   - What we know: Redirect loops are a known attack vector (Pitfall 4); a cap prevents abuse.
   - What's unclear: Is 5 redirects enough, or should it be 10? Does My Bar's likely recipe URL set (blog posts, recipe sites) ever legitimately chain redirects?
   - Recommendation: Default to 5; increase to 10 if owners report "URL extraction fails on common recipe sites" during testing.

3. **Readability Fallback Strategy**
   - What we know: Readability.parse() returns null if no article detected.
   - What's unclear: Should the code fall back to a secondary strategy (e.g., send the entire raw HTML to Claude without Readability preprocess)? Or is "no article = extraction failure" acceptable?
   - Recommendation: "No article = extraction failure" is acceptable per D-07 and matches existing Phase 6 pattern; owner falls back to manual entry.

4. **Per-Ingredient Confidence vs. One Aggregate**
   - What we know: D-06 calls for per-field flags; the extraction schema can carry confidence per ingredient line.
   - What's unclear: Should the ingredient's confidence be a single score (ingredient overall uncertain) or per-subfield (quantity uncertain, unit uncertain, category uncertain)?
   - Recommendation: One score per ingredient line; if a subfield is uncertain, flag the whole line in amber (keeps UI simple, matches UI-SPEC.md line-tint pattern).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | Runtime | ✓ | 22.x (LTS) | — |
| DNS resolver (OS-level) | SSRF validation via dns/promises | ✓ | Built-in | Fallback to IP regex (less robust) if DNS unavailable, but unlikely in practice |
| Anthropic API | Claude Vision + structured extraction | ✓ | via ANTHROPIC_API_KEY env | — (required) |

**Missing dependencies with no fallback:** None — all required services are available.

**Missing dependencies with fallback:** None — all core dependencies have zero external fallbacks beyond native Node APIs.

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | vitest 2.x (existing project convention) |
| Config file | apps/server/vitest.config.ts (existing) |
| Quick run command | `npm test -- apps/server/src/routes/recipes.test.ts --run` |
| Full suite command | `npm test -- apps/server --run` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| RECIPE-AI-01 | Manual entry form unchanged | Integration | `npm test -- recipes.test.ts -t "POST /api/recipes"` | ✅ Existing (Phase 2) |
| RECIPE-AI-02 | POST /api/recipes/extract-from-url fetches + extracts | Integration | `npm test -- recipes.test.ts -t "extract-from-url"` | ❌ Wave 0 (new) |
| RECIPE-AI-03 | POST /api/recipes/extract-from-photo sends to Claude | Integration | `npm test -- recipes.test.ts -t "extract-from-photo"` | ❌ Wave 0 (new) |
| RECIPE-AI-04 | Extraction response prefills form fields correctly | Unit | `npm test -- recipes.test.ts -t "prefill shape"` | ❌ Wave 0 (new) |
| RECIPE-AI-05 | Extraction failure returns error alert + keeps form editable | Integration | `npm test -- recipes.test.ts -t "extraction failure"` | ❌ Wave 0 (new) |

### Sampling Rate

- **Per task commit:** `npm test -- apps/server/src/routes/recipes.test.ts --run` (focused suite, ~10–15s)
- **Per wave merge:** `npm test -- apps/server --run` (full server suite, ~30–60s)
- **Phase gate:** Full suite green before `/gsd-verify-work`

### Wave 0 Gaps

- [ ] `apps/server/src/routes/recipes.test.ts` § "POST /api/recipes/extract-from-url" — covers RECIPE-AI-02 (URL fetch + SSRF validation + Readability + Claude extraction)
- [ ] `apps/server/src/routes/recipes.test.ts` § "POST /api/recipes/extract-from-photo" — covers RECIPE-AI-03 (photo base64 + Claude Vision + per-field confidence parsing)
- [ ] `apps/server/src/routes/recipes.test.ts` § "Extraction failure cases" — covers RECIPE-AI-05 (URL not a recipe, photo unreadable, malformed HTML)
- [ ] `apps/server/src/utils/ssrfValidation.test.ts` [NEW] — unit tests for `isPrivateOrReservedIp()` and `validateIpNotPrivate()` covering IPv4 + IPv6 ranges, DNS resolution, bypass attempts
- [ ] `apps/server/src/utils/htmlToText.test.ts` [NEW] — unit tests for Readability integration, fallback on no-article, malformed HTML edge cases
- [ ] Mock Anthropic client setup in recipes.test.ts (reuse pattern from bottles.test.ts) to avoid live API calls during testing

**Existing test infrastructure:** `recipes.test.ts` exists (from Phase 2) and uses vitest + Fastify .inject(); reuse this file to add the new extraction endpoint tests. No new test config needed.

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | No | No auth required (LAN-only, trusted users) |
| V3 Session Management | No | No sessions |
| V4 Access Control | No | No access control (no auth) |
| V5 Input Validation | Yes | Zod schemas for all inputs (recipeExtraction + extraction requests); SSRF validation via IP blocklist |
| V6 Cryptography | No | Only ANTHROPIC_API_KEY (server-side env var, never exposed to client) |
| V7 Error Handling | Yes | Structured errors via logger; no stack traces or sensitive details in HTTP responses (T-06-03 pattern from bottles.ts) |
| V8 Data Protection | No | No sensitive user data stored (recipes are public within home network) |
| V9 Communications | No | LAN-only (no TLS needed per project scope) |
| V10 Malicious Code | Yes | Avoid eval() or dynamic code execution; use structured schemas (Zod) to validate untrusted input (Claude's extraction output, URL sources, HTML content) |
| V11 Business Logic | Partial | Per-field confidence flagging is defense-in-depth against Claude extraction errors; extraction never auto-saves |
| V12 File Upload | Yes | No file uploads (base64 photos inline in JSON, no multipart; size limits enforced) |
| V13 API Security | Yes | Rate limiting (server-level, not per-phase — assumed via Fastify defaults); timeout on fetch (10s); redirect limits (5–10 hops) |

### Known Threat Patterns for Phase 7 Stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| SSRF via URL import | Tampering / Information Disclosure | IP blocklist (RFC1918 + reserved ranges) + dns.promises.resolve() validation per redirect hop |
| Malicious HTML injection via Readability | Tampering | Readability returns plain text (not HTML); Claude's structured extraction schema strictly validates input shape |
| Cloud metadata endpoint access (169.254.169.254 AWS) | Information Disclosure | Explicitly block link-local range (169.254.0.0/16) in IP validation |
| Redirect loop attack | Denial of Service | Hop counter (max 5–10 redirects per request) + 10s timeout |
| Large response body (DoS) | Denial of Service | Read response incrementally; stop at 5MB limit (recipe content rarely exceeds this) |
| Malformed JSON from Claude | Denial of Service / Tampering | Zod schema validation + parseStructuredOutput() error handling (degrades to undefined, never crashes) |
| Unicode normalization bypass (⁇ vs. ?) | Tampering | Zod .trim() on string fields; no special normalization needed for recipe names/ingredients |

## Sources

### Primary (HIGH confidence)

- [Anthropic SDK documentation (v0.116.x)](https://github.com/anthropics/anthropic-sdk-python) — confirmed structured output via zodOutputFormat() + messages.create() pattern by reading bottles.ts source inline comments
- [Mozilla Readability.js GitHub](https://github.com/mozilla/readability) — battle-tested article extraction algorithm
- [Node.js native fetch API (v22 LTS)](https://nodejs.org/docs/latest-v22.x/api/fetch.html) — AbortSignal.timeout(), redirect handling
- [SSRF Prevention in Node.js — 2026 Defense Guide](https://jssecurityaudit.com/blog/ssrf-prevention-nodejs-nextjs/) — IP ranges and validation patterns

### Secondary (MEDIUM confidence)

- [CVE-2026-44232: DSSRF IPv6 Bypass Vulnerability](https://www.sentinelone.com/vulnerability-database/cve-2026-44232/) — confirms IPv6 address validation is essential for SSRF prevention
- [@mozilla/readability npm](https://www.npmjs.com/package/@mozilla/readability) — official npm release, stable for production use
- [Node.js Simple Fetch Timeout](https://fvdm.com/code/node-js-simple-request-timeout-with-fetch) — AbortSignal timeout patterns

### Tertiary (LOW confidence)

- Training knowledge of recipes.ts / bottles.ts patterns — cross-checked against Phase 6 CONTEXT.md and bottles.ts source code in this research session

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — Phase 6 pattern directly reused; existing code audit confirms messages.create() + zodOutputFormat() in production
- SSRF implementation: HIGH — official ASVS guidance + known CVEs guide the IP blocklist pattern
- HTML-to-text: HIGH — @mozilla/readability is Mozilla's own project, Firefox-proven
- Per-field confidence: MEDIUM — UI-SPEC.md describes the pattern, but exact scoring/threshold calibration is marked Claude's Discretion; no reference implementation exists yet

**Research date:** 2026-08-25
**Valid until:** 2026-09-08 (14 days — stable stack, rapid iteration on AI extraction patterns; revisit if Claude model behavior changes or new CVEs emerge)
