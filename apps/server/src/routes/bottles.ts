import type { FastifyPluginAsync, FastifyPluginOptions } from 'fastify'
import type { ZodTypeProvider } from '@fastify/type-provider-zod'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { eq, inArray } from 'drizzle-orm'
import sharp from 'sharp'
import { z } from 'zod'
import {
  backfillBottlesInput,
  backfillBottlesOutput,
  bottleRecognitionExtraction,
  processProductPhotoInput,
  processProductPhotoOutput,
  recognizeBottleInput,
  recognizeBottleOutput,
  webOnlyVerificationExtraction,
  type BackfillBottleResult,
  type BottleRecognitionExtraction,
  type WebVerifiedFields,
} from '@my-bar/shared'
import { db as defaultDb } from '../db/client.js'
import { categories, ingredients } from '../db/schema.js'
import { getAnthropicClient } from '../anthropic.js'
import { processProductPhoto, type ProductPhotoBoundingBox } from '../utils/imageProcessing.js'

// Narrow interface covering only the shape this route actually calls — lets
// tests inject a vi.fn()-backed stub without ever instantiating the real
// Anthropic SDK class (never call getAnthropicClient() in tests).
//
// D-02: messages.create() replaces messages.parse() entirely this phase —
// parse() does not accept a `tools` parameter, so every recognition call
// (scan or future backfill) now goes through create(), which returns raw
// content blocks (tool use/results) only. Unlike messages.parse(), create()
// does NOT populate a parsed_output field — confirmed against the SDK's own
// zodOutputFormat() helper source ("This can be passed directly to the
// .create() method but will not result in any automatic parsing, you'll
// have to parse the response yourself."). Structured output must be
// extracted from the final text content block via parseStructuredOutput().
export interface AnthropicVisionClient {
  messages: {
    create(params: unknown): Promise<{
      stop_reason: string | null
      content: Array<{ type: string; [key: string]: unknown }>
    }>
  }
}

// Reused zodOutputFormat objects — built once so the same `.parse()`
// function used to build output_config.format at request time is reused to
// manually parse the response's text block afterward (messages.create()
// never auto-populates parsed_output; see AnthropicVisionClient above).
const bottleRecognitionExtractionFormat = zodOutputFormat(bottleRecognitionExtraction)
const webOnlyVerificationExtractionFormat = zodOutputFormat(webOnlyVerificationExtraction)

// Owner-requested (post-08 follow-up): rather than a plain resize, a
// dedicated vision call locates the bottle within the raw fetched product
// photo so imageProcessing.ts can crop to it before the aspect-preserving,
// black-padded resize — the bottle fills as much of the final square as
// possible instead of whatever crop the source retailer photo happened to
// use. Not part of the shared package's public API contract (unlike the
// extraction schemas above) since it's purely an internal processing detail
// never returned to a client.
const productPhotoCropExtraction = z.object({
  boundingBox: z
    .object({
      left: z.number().min(0).max(1),
      top: z.number().min(0).max(1),
      width: z.number().min(0).max(1),
      height: z.number().min(0).max(1),
    })
    .optional(),
})
const productPhotoCropExtractionFormat = zodOutputFormat(productPhotoCropExtraction)

// Extracts and validates the model's structured JSON output from the final
// text content block(s) of a messages.create() response. Concatenates all
// text blocks (normally exactly one, at the end, after any tool-use/result
// blocks) and runs it through the same zodOutputFormat object's .parse()
// method that messages.parse() would have called automatically — JSON.parse
// + Zod validation, throwing AnthropicError on either failure. A parse
// failure (malformed JSON, schema violation, or no text block at all)
// degrades to undefined rather than throwing, matching this phase's D-03
// graceful-degradation contract — the caller decides whether "no structured
// output" is a hard failure (scan) or a soft "nothing found" (backfill).
export function parseStructuredOutput<T>(
  content: Array<{ type: string; [key: string]: unknown }>,
  format: { parse: (text: string) => T },
  logger?: { warn: (obj: unknown, msg?: string) => void },
): T | undefined {
  const text = content
    .filter((block): block is { type: 'text'; text: string } => block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('')
  if (!text) return undefined
  try {
    return format.parse(text)
  } catch (err) {
    logger?.warn({ err }, 'Failed to parse structured output from response text block')
    return undefined
  }
}

// D-09: exact, case-insensitive category matching (not substring) — mirrors
// CategoryPicker's client-side matching semantics, reimplemented
// server-side per 06-CONTEXT.md. Exported pure function, unit-testable in
// isolation from the HTTP route.
export function findCategoryMatch(
  guess: string,
  categoryRows: { id: string; name: string }[],
): { id: string; name: string } | undefined {
  const normalized = guess.trim().toLowerCase()
  return categoryRows.find((c) => c.name.toLowerCase() === normalized)
}

// Quick task 260826-uw4: mirrors findCategoryMatch's exact-match semantics
// (case-insensitive, trimmed, no fuzzy/substring matching) — a wrong match
// to an unrelated bottle is worse than none, which safely falls back to
// "not in inventory". Generic (rather than the concrete `{id,name}` shape
// findCategoryMatch uses) so recipes.ts's mapExtractionToPrefill can pass
// rows that also carry categoryId/categoryName without a second,
// near-duplicate matching function.
export function findIngredientMatch<T extends { name: string }>(
  guess: string,
  ingredientRows: T[],
): T | undefined {
  const normalized = guess.trim().toLowerCase()
  return ingredientRows.find((i) => i.name.toLowerCase() === normalized)
}

// D-10: sanitizes Claude's raw category guess to match categoryInput's
// .trim().min(1).max(60) bound exactly, so the sanitized value always
// parses. A blank/whitespace-only guess falls back to 'Uncategorized'
// rather than ever attempting to insert an empty category name.
export function sanitizeCategoryName(raw: string): string {
  const trimmed = raw.trim().slice(0, 60)
  return trimmed.length === 0 ? 'Uncategorized' : trimmed
}

// D-09/D-10/T-06-04: resolves (or auto-creates) the category for a raw
// Claude category guess. Race-safe: two requests racing to auto-create the
// same sanitized name never both fail and never create a duplicate row —
// the losing insert's UNIQUE-constraint failure is caught and the request
// re-selects the now-existing category instead of erroring (mirrors
// categories.ts's existing UNIQUE-constraint 409-translation pattern,
// adapted here to self-heal rather than surface an error to the caller).
// Quick task 260822-hf4: this function is no longer called by the
// /recognize route below — auto-create was replaced with an
// owner-confirmation step (suggestedCategoryName + CategoryPicker's
// suggestedText prop). It remains exported and unit-tested for its
// race-safe create semantics in case a future flow needs it, but is
// otherwise unreferenced in this file.
export function resolveCategoryId(
  db: typeof defaultDb,
  rawGuess: string,
): { categoryId: string; created: boolean } {
  const sanitized = sanitizeCategoryName(rawGuess)
  const allCategories = db.select().from(categories).all()
  const match = findCategoryMatch(sanitized, allCategories)
  if (match) {
    return { categoryId: match.id, created: false }
  }

  const id = crypto.randomUUID()
  try {
    db.insert(categories).values({ id, name: sanitized }).run()
    return { categoryId: id, created: true }
  } catch (err) {
    if (err instanceof Error && /UNIQUE constraint failed/i.test(err.message)) {
      // A racing insert landed between our select and our insert — the
      // category now exists; re-select it rather than erroring.
      const [existing] = db.select().from(categories).where(eq(categories.name, sanitized)).all()
      if (existing) {
        return { categoryId: existing.id, created: false }
      }
    }
    throw err
  }
}

// Builds the note field from the parts Claude extracted beyond name/category
// (volume/ABV/tastingNotes), in a fixed order, joined and bounded to match
// ingredientInput's existing note.max(200) so a later POST /api/ingredients
// save (from the prefilled add-ingredient form) can never fail validation.
export function formatNote({
  volume,
  abv,
  tastingNotes,
}: {
  volume?: string
  abv?: string
  tastingNotes?: string
}): string {
  const parts = [volume, abv, tastingNotes].filter(
    (part): part is string => typeof part === 'string' && part.length > 0,
  )
  return parts.join(' • ').slice(0, 200)
}

// Owner-requested crop step: a lightweight vision call on the owner's own
// captured photo, asking Claude for a tight bounding box around just the
// bottle so imageProcessing.ts can crop to it before the final resize+pad.
// Best-effort only — mirrors this file's existing D-03 degrade pattern: any
// failure (refusal, parse failure, no box found, thrown error) returns
// undefined and the caller falls through to the plain resize with no crop,
// never blocking the photo entirely. Always re-encodes to JPEG first since
// the input buffer could be any image format the client captured, and
// Claude's vision input requires a known, supported media type.
export async function detectProductPhotoBoundingBox(
  client: AnthropicVisionClient,
  imageBuffer: Buffer,
  logger?: { warn: (obj: unknown, msg?: string) => void },
): Promise<ProductPhotoBoundingBox | undefined> {
  try {
    const jpegBuffer = await sharp(imageBuffer).jpeg({ quality: 85 }).toBuffer()

    const response = await client.messages.create({
      model: 'claude-sonnet-5',
      max_tokens: 512,
      output_config: {
        effort: 'low',
        format: productPhotoCropExtractionFormat,
      },
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: 'image/jpeg',
                data: jpegBuffer.toString('base64'),
              },
            },
            {
              type: 'text',
              text:
                'This is a product photo. Return a tight bounding box (fractional coordinates from 0 to 1, ' +
                'measured from the top-left) around just the bottle/product itself, excluding background ' +
                'and any surrounding whitespace, so the bottle fills as much of the box as possible while ' +
                'its full extent (cap to base) stays inside it. If you cannot identify one clear ' +
                'bottle/product in the image, omit boundingBox entirely.',
            },
          ],
        },
      ],
    })

    if (response.stop_reason === 'refusal') return undefined
    const parsed = parseStructuredOutput(response.content, productPhotoCropExtractionFormat, logger)
    return parsed?.boundingBox
  } catch (err) {
    logger?.warn({ err }, 'Failed to detect product photo bounding box, continuing without a crop')
    return undefined
  }
}

// Illustrative (non-exhaustive, non-exclusive) examples of the target
// medium-granularity category style — the way a home bar owner would
// casually describe a bottle, not its full legal/regulatory label
// designation. Claude should use judgment for a style not listed here
// rather than force-fitting it into this list.
const CATEGORY_EXAMPLES = [
  'Vodka',
  'Gin',
  'Rum',
  'Tequila',
  'Mezcal',
  'Bourbon',
  'Rye',
  'Scotch',
  'Irish Whiskey',
  'Blended Whiskey',
  'Brandy',
  'Cognac',
  'Liqueur',
  'Vermouth',
  'Amaro',
  'Wine',
  'Bitters',
].join(', ')

// Fix for the "Old Grand-Dad Bonded" incident (quick task 260821-w92): a
// too-specific Claude guess (e.g. "Kentucky Straight Bourbon Whiskey") never
// exact-matches an existing "Bourbon" category row (D-09), silently
// auto-creating a bloat row (D-10). This prompt asks for medium-granularity,
// common-style category names only, and offers existing category names back
// to Claude so an exact-fit bottle reuses the existing name verbatim.
//
// D-02: also instructs Claude to use the web_search tool when the label is
// ambiguous, to verify against official product info, and populate
// webVerified only when it actually searches and finds something useful —
// this makes the structured-output schema the single source of the
// reconciliation data (never hand-parsed raw web_search_tool_result
// snippets, 08-RESEARCH.md's "Don't Hand-Roll"). Owner-requested pivot: web
// search is text-verification only now — the product photo always comes
// from the owner's own captured photo (AI-cropped, see
// detectProductPhotoBoundingBox), never a web-search-discovered image, so
// the prompt no longer asks Claude to find or judge a photo URL at all.
export function buildExtractionPrompt(existingCategoryNames: string[]): string {
  const base =
    'Identify the brand/product name, the volume/size, the ABV, and any visible tasting notes from the bottle label in this photo. Self-report a confidence score from 0.0 to 1.0, using a lower score when the label is blurry, partially obscured, or ambiguous.\n\n' +
    'Also identify a free-text liquor category. Use a common spirit/style name at medium granularity — the way a home bar owner would casually describe the bottle, not its full legal/regulatory label designation. Omit legal or regulatory qualifiers from the category name itself (e.g. no "Straight", "Bonded", "Kentucky", proof/ABV callouts, or regional/appellation terms) — for example, use "Bourbon" rather than "Kentucky Straight Bourbon Whiskey" or "100 Proof Bonded Bourbon". ' +
    `Illustrative (non-exhaustive, non-exclusive) examples of this granularity: ${CATEGORY_EXAMPLES}. Use your judgment for a style not listed here rather than forcing it into this list.`

  const webSearchGuidance =
    ' If the product name or ABV seems ambiguous or the label quality is low, use the web search tool to verify against official product information. ' +
    'When you do search and confirm details, populate the "webVerified" object with whatever fields you can confirm (name, category, abv, volume, tastingNotes). ' +
    'Leave "webVerified" entirely absent when you do not search, or when the search finds nothing useful.'

  if (existingCategoryNames.length === 0) {
    return base + webSearchGuidance
  }

  return (
    base +
    ` Existing categories already in use: ${existingCategoryNames.join(', ')}. If the bottle genuinely fits one of these exactly, reuse that exact name verbatim rather than inventing a new, more specific name.` +
    webSearchGuidance
  )
}

// D-03: distinguishes "search ran, found nothing" (empty content array) from
// "search errored" (error_code present) from "search never happened" (no
// tool blocks at all) — these are three distinct, deliberately-handled
// states, never collapsed into a single boolean.
export function parseWebSearchToolBlocks(content: Array<{ type: string; [key: string]: unknown }>): {
  webSearchPerformed: boolean
  webSearchError: string | undefined
  webResultsFound: boolean
} {
  let webSearchPerformed = false
  let webSearchError: string | undefined
  let webResultsFound = false

  for (const block of content) {
    if (block.type === 'server_tool_use' && block.name === 'web_search') {
      webSearchPerformed = true
    } else if (block.type === 'web_search_tool_result') {
      const resultContent = block.content
      if (Array.isArray(resultContent)) {
        if (resultContent.length > 0) {
          webResultsFound = true
        }
      } else if (
        resultContent &&
        typeof resultContent === 'object' &&
        'error_code' in resultContent
      ) {
        webSearchError = String((resultContent as { error_code: unknown }).error_code)
      }
    }
  }

  return { webSearchPerformed, webSearchError, webResultsFound }
}

// AI-SPEC.md Critical Failure Mode #4: confidence must rise when web
// verification agrees with the label read, and fall when it disagrees —
// never the reverse. Comparison is case-insensitive and trimmed so
// formatting differences (extra whitespace, casing) don't register as a
// disagreement.
export function adjustConfidenceForWebVerification(
  baseConfidence: number,
  webVerified: WebVerifiedFields | undefined,
  label: { name?: string; category?: string; abv?: string; volume?: string; tastingNotes?: string },
): number {
  if (webVerified === undefined) {
    return baseConfidence
  }

  const fieldKeys = ['name', 'category', 'abv', 'volume', 'tastingNotes'] as const
  let anyChecked = false
  let allAgree = true

  for (const key of fieldKeys) {
    const webValue = webVerified[key]
    if (webValue === undefined) continue
    const labelValue = label[key]
    anyChecked = true
    const normalizedWeb = webValue.trim().toLowerCase()
    const normalizedLabel = (labelValue ?? '').trim().toLowerCase()
    if (normalizedWeb !== normalizedLabel) {
      allAgree = false
    }
  }

  if (!anyChecked) {
    return baseConfidence
  }

  return allAgree ? Math.min(1, baseConfidence * 1.1) : Math.max(0, baseConfidence / 1.1)
}

// D-02: the tracer function proving Claude Vision + web_search + structured
// output can run in ONE call and reconcile cleanly. Builds the prompt, calls
// messages.create() (never parse() — see AnthropicVisionClient above),
// parses tool blocks, adjusts confidence, and — best-effort, D-03 —
// AI-crops and processes the owner's own captured photo (photoBase64) into
// the stored product photo. Owner-requested pivot: the product photo always
// comes from the photo the owner just took, never a web-search-discovered
// image — a processing failure is caught here and logged, never allowed to
// fail the whole extraction.
export async function extractBottleViaVisionAndWeb(
  client: AnthropicVisionClient,
  photoBase64: string,
  existingCategoryNames: string[],
  logger?: { warn: (obj: unknown, msg?: string) => void },
): Promise<{
  extracted: BottleRecognitionExtraction
  adjustedConfidence: number
  webSearchPerformed: boolean
  webSearchError: string | undefined
  webResultsFound: boolean
  productPhotoBuffer: Buffer | undefined
}> {
  const prompt = buildExtractionPrompt(existingCategoryNames)

  const response = await client.messages.create({
    model: 'claude-sonnet-5',
    max_tokens: 2048,
    output_config: {
      effort: 'low',
      format: bottleRecognitionExtractionFormat,
    },
    tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 2 }],
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: 'image/jpeg',
              data: photoBase64,
            },
          },
          { type: 'text', text: prompt },
        ],
      },
    ],
  })

  // T-06-03 (unchanged): any refusal or missing parse is handled uniformly
  // by the route handler's catch block — never a distinct, more-detailed
  // error path. See AnthropicVisionClient/parseStructuredOutput above:
  // messages.create() never auto-populates parsed_output, so the structured
  // extraction must be parsed from the response's text block manually.
  const extracted =
    response.stop_reason === 'refusal'
      ? undefined
      : parseStructuredOutput(response.content, bottleRecognitionExtractionFormat, logger)
  if (!extracted) {
    throw new Error('vision_recognition_failed')
  }

  const { webSearchPerformed, webSearchError, webResultsFound } = parseWebSearchToolBlocks(
    response.content,
  )

  const adjustedConfidence = adjustConfidenceForWebVerification(
    extracted.confidence,
    extracted.webVerified,
    {
      name: extracted.name,
      category: extracted.category,
      abv: extracted.abv,
      volume: extracted.volume,
      tastingNotes: extracted.tastingNotes,
    },
  )

  let productPhotoBuffer: Buffer | undefined
  try {
    productPhotoBuffer = await processProductPhoto(Buffer.from(photoBase64, 'base64'), {
      detectBoundingBox: (buf) => detectProductPhotoBoundingBox(client, buf, logger),
    })
  } catch (err) {
    // D-03: a photo-processing failure never blocks the extraction result —
    // log and continue without a photo.
    logger?.warn({ err }, 'Failed to process product photo, continuing without one')
    productPhotoBuffer = undefined
  }

  return {
    extracted,
    adjustedConfidence,
    webSearchPerformed,
    webSearchError,
    webResultsFound,
    productPhotoBuffer,
  }
}

// D-07: the backfill pass's prompt — verifies an already-known bottle
// identity (name + category, no photo) against the web, rather than
// extracting fresh details from a label image. Mirrors
// buildExtractionPrompt's webVerified structured-output contract (D-02/
// D-03), adapted to a no-photo, already-known-identity context. Text
// verification only (see buildExtractionPrompt) — backfill has no captured
// photo to process, and no longer fetches one from the web either.
export function buildWebOnlyLookupPrompt(name: string, category: string): string {
  return (
    `Use the web search tool to verify this already-inventoried bottle: "${name}" (category: ${category}). ` +
    'Search for official product information to confirm or refine its name, category, ABV, volume/size, and tasting notes. ' +
    'When you find something useful, populate the "webVerified" object with whatever fields you can confirm (name, category, abv, volume, tastingNotes). ' +
    'Leave "webVerified" entirely absent when you do not find anything useful.'
  )
}

// D-07: the backfill pass's per-ingredient lookup — the same
// messages.create() + tools + structured-output pattern as
// extractBottleViaVisionAndWeb, but with a text-only content array (no
// image block, since the bottle's identity is already known from the
// stored ingredient row, not a fresh photo). A refusal or missing parse
// degrades to "nothing found" (webVerified: undefined) rather than
// throwing — unlike the scan flow's photo-extraction refusal, a refusal on
// a text-only verification prompt should never fail the whole batch item
// (D-03).
export async function verifyBottleViaWebSearch(
  client: AnthropicVisionClient,
  name: string,
  category: string,
  logger?: { warn: (obj: unknown, msg?: string) => void },
): Promise<{
  webVerified: WebVerifiedFields | undefined
  webSearchPerformed: boolean
  webSearchError: string | undefined
  webResultsFound: boolean
}> {
  const prompt = buildWebOnlyLookupPrompt(name, category)

  const response = await client.messages.create({
    model: 'claude-sonnet-5',
    max_tokens: 2048,
    output_config: {
      effort: 'low',
      format: webOnlyVerificationExtractionFormat,
    },
    tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 2 }],
    messages: [
      {
        role: 'user',
        content: [{ type: 'text', text: prompt }],
      },
    ],
  })

  // messages.create() never populates response.parsed_output — that field
  // is exclusively a messages.parse() convenience (confirmed against the
  // SDK's own zod.js helper source: "This can be passed directly to the
  // .create() method but will not result in any automatic parsing, you'll
  // have to parse the response yourself."). The model still emits valid
  // schema-shaped JSON as a final text content block; parseStructuredOutput
  // below extracts and validates it using the same zodOutputFormat object
  // passed as output_config.format (its .parse() does JSON.parse + Zod
  // validation, matching what .parse() would have done automatically).
  const refusedOrEmpty = response.stop_reason === 'refusal'
  const parsed = refusedOrEmpty
    ? undefined
    : parseStructuredOutput(response.content, webOnlyVerificationExtractionFormat, logger)
  const webVerified = parsed?.webVerified

  const { webSearchPerformed, webSearchError, webResultsFound } = parseWebSearchToolBlocks(
    response.content,
  )

  return { webVerified, webSearchPerformed, webSearchError, webResultsFound }
}

interface BottlesRoutesOptions extends FastifyPluginOptions {
  // Injection point for tests (src/routes/bottles.test.ts), same pattern as
  // ingredients.ts/categories.ts — defaults to the real db in normal server
  // boot.
  db?: typeof defaultDb
  // Injection point for tests — defaults to the real lazily-resolved
  // Anthropic client. Never resolved at plugin-registration time (only
  // inside the request handler below), so importing/registering this
  // plugin never requires ANTHROPIC_API_KEY to be set.
  anthropicClient?: AnthropicVisionClient
}

// POST /api/bottles/recognize — the server-side Claude Vision + web-search
// recognition endpoint (BOTTLE-02, D-02, T-06-02/T-06-03/T-08-01..05). This
// is the tracer slice for Phase 8: proves the Vision + web_search +
// structured-extraction-and-reconciliation pattern end-to-end before any
// frontend UI depends on its response shape.
export const bottlesRoutes: FastifyPluginAsync<BottlesRoutesOptions> = async (app, opts) => {
  const db = opts.db ?? defaultDb

  app.withTypeProvider<ZodTypeProvider>().post(
    '/recognize',
    {
      // T-06-01: bodyLimit rejects an oversized base64 body with 413 before
      // Zod validation or any Claude Vision call ever runs. The
      // recognizeBottleInput .max(8_000_000) bound is defense-in-depth.
      bodyLimit: 5_242_880,
      schema: {
        body: recognizeBottleInput,
        response: {
          200: recognizeBottleOutput,
          400: z.object({ error: z.string() }),
          500: z.object({ error: z.string() }),
        },
      },
    },
    async (request, reply) => {
      const startedAt = Date.now()
      // Resolved lazily, first line of the handler — never at plugin
      // registration time (D-40).
      // Cast to the narrow AnthropicVisionClient interface (see its comment
      // above): passing the real `Anthropic` SDK instance through
      // extractBottleViaVisionAndWeb's typed parameter triggers a full
      // structural check against the SDK's generic, overloaded create()
      // signature, which TS cannot statically reconcile with this file's
      // deliberately narrow, test-injectable shape. Confirmed against a live
      // call: messages.create() does NOT return `parsed_output` even with
      // `output_config` set — 08-AI-SPEC.md Section 3's original guidance on
      // this point was incorrect; structured output is parsed manually from
      // the response's text block via parseStructuredOutput() instead.
      const anthropicClient = (opts.anthropicClient ?? getAnthropicClient()) as AnthropicVisionClient

      try {
        // Quick task 260821-w92 (updated by 260822-hf4): the ONLY category
        // read this handler performs — feeds buildExtractionPrompt so
        // Claude can reuse an exact-fit existing category name verbatim
        // instead of inventing a more-specific one, AND is reused below by
        // findCategoryMatch for the response's categoryId/
        // suggestedCategoryName resolution.
        const existingCategories = db.select().from(categories).all()
        const existingCategoryNames = existingCategories.map((c) => c.name)

        const {
          extracted,
          adjustedConfidence,
          webSearchPerformed,
          webSearchError,
          webResultsFound,
          productPhotoBuffer,
        } = await extractBottleViaVisionAndWeb(
          anthropicClient,
          request.body.photo,
          existingCategoryNames,
          app.log,
        )

        // D-09 (unchanged): category matching still runs server-side and
        // mirrors CategoryPicker's client-side semantics. D-10 (revised by
        // quick task 260822-hf4): an unmatched guess is no longer
        // auto-created — the sanitized guess is surfaced via
        // suggestedCategoryName for owner confirmation in CategoryPicker
        // instead of a silent write.
        const match = findCategoryMatch(extracted.category, existingCategories)
        const categoryId = match ? match.id : null
        const suggestedCategoryName = match ? match.name : sanitizeCategoryName(extracted.category)

        // 08-AI-SPEC.md Section 7: one structured log event per recognition
        // call, queryable via `docker compose logs` + jq — no second
        // tracing service.
        app.log.info(
          {
            event: 'bottle_recognition',
            webSearchPerformed,
            webSearchError: webSearchError ?? null,
            confidence: adjustedConfidence,
            categoryMatched: categoryId !== null,
            latencyMs: Date.now() - startedAt,
          },
          'bottle recognition completed',
        )

        return reply.status(200).send({
          name: extracted.name.trim().slice(0, 200),
          categoryId,
          suggestedCategoryName,
          note: formatNote({
            volume: extracted.volume,
            abv: extracted.abv,
            tastingNotes: extracted.tastingNotes,
          }),
          abv: extracted.abv,
          volume: extracted.volume,
          tastingNotes: extracted.tastingNotes,
          webVerified: extracted.webVerified,
          confidence: adjustedConfidence,
          webSearchPerformed,
          webSearchError,
          webResultsFound,
          productPhoto: productPhotoBuffer?.toString('base64'),
        })
      } catch (err) {
        // T-06-03: never include the underlying SDK error message/stack in
        // the response body — mirrors T-01-11's precedent in
        // ingredients.ts/categories.ts. T-08-03: webSearchError only ever
        // carries the SDK's own short error_code enum value (handled above,
        // not here), never a raw exception message/stack.
        app.log.error(err)
        return reply.status(500).send({ error: 'Vision recognition failed' })
      }
    },
  )

  // POST /api/bottles/process-photo — owner-requested pivot: lets the owner
  // retake an existing ingredient's photo from edit mode (AddEditIngredientView)
  // and get back the same AI-cropped, resized, black-padded treatment a
  // fresh scan's photo gets, without going through full vision recognition
  // (name/category/ABV extraction) again. Same bodyLimit/size-bound pattern
  // as /recognize (T-06-01/D-11) since it accepts the same raw-camera-photo
  // shape.
  app.withTypeProvider<ZodTypeProvider>().post(
    '/process-photo',
    {
      bodyLimit: 5_242_880,
      schema: {
        body: processProductPhotoInput,
        response: {
          200: processProductPhotoOutput,
          500: z.object({ error: z.string() }),
        },
      },
    },
    async (request, reply) => {
      const anthropicClient = (opts.anthropicClient ?? getAnthropicClient()) as AnthropicVisionClient
      try {
        const processed = await processProductPhoto(Buffer.from(request.body.photo, 'base64'), {
          detectBoundingBox: (buf) => detectProductPhotoBoundingBox(anthropicClient, buf, app.log),
        })
        return reply.status(200).send({ productPhoto: processed.toString('base64') })
      } catch (err) {
        // Unlike /recognize's photo processing (best-effort, D-03 — the
        // extraction result still has value with no photo), this endpoint's
        // entire purpose is producing a photo, so a processing failure here
        // is a hard error rather than a silent degrade.
        app.log.error(err)
        return reply.status(500).send({ error: 'Photo processing failed' })
      }
    },
  )

  // POST /api/bottles/backfill — D-07's manual, owner-triggered backfill
  // pass: a text-only (no photo) web-search verification lookup over
  // already-inventoried ingredients. Read-only against ingredients/
  // categories (T-08-12) — every write happens later through the existing
  // owner-confirmed PATCH /api/ingredients/:id path, one explicitly-
  // approved field at a time (BackfillReviewView, this plan's Task 2).
  app.withTypeProvider<ZodTypeProvider>().post(
    '/backfill',
    {
      schema: {
        body: backfillBottlesInput,
        response: {
          200: backfillBottlesOutput,
        },
      },
    },
    async (request, reply) => {
      // Branch with a plain if, not a dynamic query builder — matches this
      // codebase's existing straightforward-conditionals style.
      let targets: { id: string; name: string; categoryName: string }[]
      if (request.body.ingredientIds) {
        targets = db
          .select({ id: ingredients.id, name: ingredients.name, categoryName: categories.name })
          .from(ingredients)
          .innerJoin(categories, eq(ingredients.categoryId, categories.id))
          .where(inArray(ingredients.id, request.body.ingredientIds))
          .all()
      } else {
        targets = db
          .select({ id: ingredients.id, name: ingredients.name, categoryName: categories.name })
          .from(ingredients)
          .innerJoin(categories, eq(ingredients.categoryId, categories.id))
          .all()
      }

      // Resolved lazily, same as /recognize above — never at plugin
      // registration time (D-40).
      const anthropicClient = (opts.anthropicClient ?? getAnthropicClient()) as AnthropicVisionClient

      // Sequential, not Promise.all — one Claude call per ingredient at a
      // time (08-AI-SPEC.md Section 4b rationale, mirrors Plan 08-04's eval
      // script). A single failing lookup is caught here and degrades that
      // one row rather than aborting the batch or failing the whole
      // request (D-03 extended to backfill).
      const results: BackfillBottleResult[] = []
      for (const target of targets) {
        try {
          const { webVerified, webSearchPerformed, webSearchError, webResultsFound } =
            await verifyBottleViaWebSearch(anthropicClient, target.name, target.categoryName, app.log)

          results.push({
            ingredientId: target.id,
            name: target.name,
            webVerified,
            webSearchPerformed,
            webSearchError,
            webResultsFound,
          })
        } catch (err) {
          app.log.warn(
            { err, ingredientId: target.id },
            'Backfill lookup failed for one ingredient, continuing batch',
          )
          results.push({
            ingredientId: target.id,
            name: target.name,
            webSearchPerformed: false,
            webResultsFound: false,
          })
        }
      }

      return reply.status(200).send({ results })
    },
  )
}
