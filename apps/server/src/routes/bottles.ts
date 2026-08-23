import type { FastifyPluginAsync, FastifyPluginOptions } from 'fastify'
import type { ZodTypeProvider } from '@fastify/type-provider-zod'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import {
  bottleRecognitionExtraction,
  recognizeBottleInput,
  recognizeBottleOutput,
  type BottleRecognitionExtraction,
} from '@my-bar/shared'
import { db as defaultDb } from '../db/client.js'
import { categories } from '../db/schema.js'
import { getAnthropicClient } from '../anthropic.js'

// Narrow interface covering only the shape this route actually calls —
// lets tests inject a vi.fn()-backed stub without ever instantiating the
// real Anthropic SDK class (never call getAnthropicClient() in tests).
export interface AnthropicVisionClient {
  messages: {
    parse(params: unknown): Promise<{
      stop_reason: string | null
      parsed_output: BottleRecognitionExtraction | null
    }>
  }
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
// (volume/ABV/notes), in a fixed order, joined and bounded to match
// ingredientInput's existing note.max(200) so a later POST /api/ingredients
// save (from the prefilled add-ingredient form) can never fail validation.
export function formatNote({
  volume,
  abv,
  notes,
}: {
  volume?: string
  abv?: string
  notes?: string
}): string {
  const parts = [volume, abv, notes].filter(
    (part): part is string => typeof part === 'string' && part.length > 0,
  )
  return parts.join(' • ').slice(0, 200)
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
export function buildExtractionPrompt(existingCategoryNames: string[]): string {
  const base =
    'Identify the brand/product name, the volume/size, the ABV, and any visible tasting notes from the bottle label in this photo. Self-report a confidence score from 0.0 to 1.0, using a lower score when the label is blurry, partially obscured, or ambiguous.\n\n' +
    'Also identify a free-text liquor category. Use a common spirit/style name at medium granularity — the way a home bar owner would casually describe the bottle, not its full legal/regulatory label designation. Omit legal or regulatory qualifiers from the category name itself (e.g. no "Straight", "Bonded", "Kentucky", proof/ABV callouts, or regional/appellation terms) — for example, use "Bourbon" rather than "Kentucky Straight Bourbon Whiskey" or "100 Proof Bonded Bourbon". ' +
    `Illustrative (non-exhaustive, non-exclusive) examples of this granularity: ${CATEGORY_EXAMPLES}. Use your judgment for a style not listed here rather than forcing it into this list.`

  if (existingCategoryNames.length === 0) {
    return base
  }

  return (
    base +
    ` Existing categories already in use: ${existingCategoryNames.join(', ')}. If the bottle genuinely fits one of these exactly, reuse that exact name verbatim rather than inventing a new, more specific name.`
  )
}

// POST /api/bottles/recognize — the server-side Claude Vision recognition
// endpoint (BOTTLE-02, T-06-02/T-06-03). This is the tracer slice for
// Phase 6: proves the Claude Vision + Zod structured-extraction pattern
// end-to-end before any frontend UI depends on its response shape.
export const bottlesRoutes: FastifyPluginAsync<BottlesRoutesOptions> = async (app, opts) => {
  const db = opts.db ?? defaultDb

  app.withTypeProvider<ZodTypeProvider>().post(
    '/recognize',
    {
      // T-06-01: bodyLimit rejects an oversized base64 body with 413 before
      // Zod validation or any Claude Vision call ever runs. The
      // recognizeBottleInput .max(8_000_000) bound is defense-in-depth.
      // Quick task 260823-flt: apps/barback/src/utils/imageConversion.ts's
      // convertAndRotatePhoto always resizes/recompresses photos client-side
      // (bounded to MAX_PHOTO_DIMENSION_PX, JPEG quality 0.8) before upload,
      // so this bodyLimit 413 is now a defense-in-depth backstop rather than
      // the primary rejection path for oversized freshly-captured camera photos.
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
      // Resolved lazily, first line of the handler — never at plugin
      // registration time (D-40).
      const anthropicClient = opts.anthropicClient ?? getAnthropicClient()

      try {
        // Quick task 260821-w92 (updated by 260822-hf4): the ONLY category
        // read this handler performs — feeds buildExtractionPrompt so
        // Claude can reuse an exact-fit existing category name verbatim
        // instead of inventing a more-specific one, AND is reused below by
        // findCategoryMatch for the response's categoryId/
        // suggestedCategoryName resolution. resolveCategoryId's own
        // internal select is no longer reached from this route at all.
        const existingCategories = db.select().from(categories).all()
        const existingCategoryNames = existingCategories.map((c) => c.name)

        const extraction = await anthropicClient.messages.parse({
          model: 'claude-sonnet-5',
          max_tokens: 1024,
          output_config: {
            effort: 'low',
            format: zodOutputFormat(bottleRecognitionExtraction),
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
                    data: request.body.photo,
                  },
                },
                { type: 'text', text: buildExtractionPrompt(existingCategoryNames) },
              ],
            },
          ],
        })

        // T-06-03: any refusal or missing parse is handled uniformly by the
        // catch block below — never a distinct, more-detailed error path.
        if (extraction.stop_reason === 'refusal' || extraction.parsed_output === null) {
          throw new Error('vision_recognition_failed')
        }

        const parsed = extraction.parsed_output

        // D-09 (unchanged): category matching still runs server-side and
        // mirrors CategoryPicker's client-side semantics. D-10 (revised by
        // quick task 260822-hf4): an unmatched guess is no longer
        // auto-created — the sanitized guess is surfaced via
        // suggestedCategoryName for owner confirmation in CategoryPicker
        // instead of a silent write. No category row is ever written by
        // this route anymore, so there is nothing to invalidate via
        // inventory:changed.
        const match = findCategoryMatch(parsed.category, existingCategories)
        const categoryId = match ? match.id : null
        const suggestedCategoryName = match ? match.name : sanitizeCategoryName(parsed.category)

        return reply.status(200).send({
          name: parsed.name.trim().slice(0, 200),
          categoryId,
          suggestedCategoryName,
          note: formatNote({ volume: parsed.volume, abv: parsed.abv, notes: parsed.notes }),
          confidence: parsed.confidence,
        })
      } catch (err) {
        // T-06-03: never include the underlying SDK error message/stack in
        // the response body — mirrors T-01-11's precedent in
        // ingredients.ts/categories.ts.
        app.log.error(err)
        return reply.status(500).send({ error: 'Vision recognition failed' })
      }
    },
  )
}
