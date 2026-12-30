import type { FastifyPluginAsync, FastifyPluginOptions } from 'fastify'
import type { ZodTypeProvider } from '@fastify/type-provider-zod'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { asc, eq } from 'drizzle-orm'
import { z } from 'zod'
import type { Recipe, RecipeIngredient, RecipeExtraction, RecipeExtractionResponse } from '@my-bar/shared'
import {
  extractRecipeFromPhotoInput,
  extractRecipeFromTextInput,
  extractRecipeFromUrlInput,
  recipe,
  recipeExtraction,
  recipeExtractionResponse,
  recipeInput,
  recipePatch,
  recipeStarInput,
  RECIPE_EXTRACTION_LOW_CONFIDENCE_THRESHOLD,
  TAG_GROUP_ORDER,
} from '@my-bar/shared'
import { db as defaultDb } from '../db/client.js'
import {
  categories,
  glassware,
  ingredients,
  recipeIngredients,
  recipeTags,
  recipes,
  tags,
} from '../db/schema.js'
import { computeMakeable } from '../services/makeableEngine.js'
import { getAnthropicClient } from '../anthropic.js'
import { fetchUrlSafe } from '../utils/ssrfValidation.js'
import { extractRecipeTextFromHtml } from '../utils/htmlToText.js'
import {
  findCategoryMatch,
  findIngredientMatch,
  parseStructuredOutput,
  sanitizeCategoryName,
  type AnthropicVisionClient,
} from './bottles.js'

interface RecipesRoutesOptions extends FastifyPluginOptions {
  // Injection point for tests (src/routes/recipes.test.ts) so the route can
  // be exercised via .inject() against a temp-file test DB instead of the
  // production database — the plugin still defaults to the real db in
  // normal server bootstrap.
  db?: typeof defaultDb
  // Injection point for tests — same pattern as bottles.ts's
  // BottlesRoutesOptions. Defaults to the real lazily-resolved Anthropic
  // client, never resolved at plugin-registration time (only inside the
  // extract-from-url handler below).
  anthropicClient?: AnthropicVisionClient
}

// Reused zodOutputFormat object — built once, same rationale as bottles.ts's
// bottleRecognitionExtractionFormat (the same `.parse()` function used to
// build output_config.format at request time is reused to manually parse
// the response's text block afterward — messages.create() never
// auto-populates parsed_output).
const recipeExtractionFormat = zodOutputFormat(recipeExtraction)

// RECIPE-AI-02/RECIPE-AI-03: instructs Claude to extract every recipe field
// this phase's schema carries, self-report per-field confidence, and follow
// the two planner assumptions this plan's must_haves record (resolving
// 07-UI-SPEC.md's open items): a compound/ambiguous ingredient line becomes
// ONE extracted ingredient (never split), and a multi-recipe source yields
// only the first/primary recipe (D-08). Reuses the existing-category-name
// reuse convention from bottles.ts's buildExtractionPrompt (D-09) so an
// exact-fit category is named verbatim rather than invented fresh.
export function buildRecipeExtractionPrompt(existingCategoryNames: string[]): string {
  const base =
    'Extract a cocktail recipe from the following source. Identify the recipe name, every ' +
    'ingredient line (as a free-text spirit/ingredient category, a quantity, and a unit from this ' +
    'exact set: oz, dash, splash, barspoon, muddled, part, tsp, tbsp, top), the method as an ordered ' +
    'list of step strings, and — if present — the glassware name, garnish, and a short description.\n\n' +
    'Self-report a confidence score from 0.0 to 1.0 for the name (nameConfidence), for the whole ' +
    'method array as a single score (methodConfidence — one score for all steps together, not one ' +
    'per step), for the garnish if present (garnishConfidence), and per-ingredient (confidence on ' +
    'each ingredient object). Use a lower score whenever the source is ambiguous, blurry, ' +
    'handwritten, or otherwise hard to read — there is no separate handling for handwritten ' +
    'sources beyond this confidence signal, so score honestly rather than guessing confidently. ' +
    'Using unit "top" is not by itself a reason to lower an ingredient\'s confidence score: ' +
    'per-ingredient confidence should reflect how certain you are about WHICH ingredient is named, ' +
    'not whether the line has a discrete measured quantity. A "top" line naming an unambiguous, ' +
    'clearly-identified ingredient should receive the same confidence as any other clearly-named ' +
    'ingredient.\n\n' +
    'If a single source ingredient line is compound or ambiguous (e.g. lists more than one ' +
    'ingredient on the same line, or uses an unclear measurement), extract it as exactly ONE ' +
    'ingredient object — pick the single most likely reading and lower that ingredient\'s own ' +
    'confidence rather than splitting the line into multiple ingredients.\n\n' +
    'For each ingredient line, also decide whether the line names ONLY a bare base-spirit or ' +
    'liquor-category term with no further qualifier — for example "Gin", "Vodka", "Rum", "Tequila", ' +
    '"Bourbon", "Rye", "Scotch", "Whiskey", "Sweet Vermouth", "Dry Vermouth", or "Triple Sec" with ' +
    'nothing more specific named. When, and only when, a line is exactly one of these bare spirit or ' +
    'category terms, leave ingredientName entirely absent — these stay category-only, exactly as the ' +
    'source line names them. For every other line — syrups, juices, bitters, liqueurs named ' +
    'specifically, mixers such as soda water or tonic water, egg white or egg yolk, and any named or ' +
    'branded product — always set ingredientName to that line\'s name exactly as written on the ' +
    'source, even when it reads like an everyday pantry or prep item rather than a distinctive brand ' +
    'name. Never omit ingredientName just because an item seems ordinary — only a bare base-spirit or ' +
    'category term (as described above) should ever have ingredientName left absent.\n\n' +
    'If the source unit does not exactly match one of the allowed units (oz, dash, splash, ' +
    'barspoon, muddled, part, tsp, tbsp, top), map it to the closest allowed unit and set ' +
    'unitIsInexactMapping to true for that ingredient (e.g. "1/4 cup" mapped to oz). tsp and tbsp ' +
    'are exact, first-class allowed units in their own right: when the source literally says ' +
    '"tsp"/"teaspoon" or "tbsp"/"tablespoon", use that unit directly and leave unitIsInexactMapping ' +
    'false — only force-map a genuinely different unit (e.g. "1/4 cup") to the closest allowed unit ' +
    'with unitIsInexactMapping set to true. Use unit "top" for a line meaning "fill to the top" or ' +
    '"top with" an ingredient that has no discrete measured amount (e.g. "top with Prosecco", "fill ' +
    'with soda water"), and always pair a "top" line with quantity exactly "1" — never any other ' +
    'number or fraction, since "top" has no real measured quantity to report.\n\n' +
    'If the source contains more than one distinct recipe, extract only the first/primary recipe — ' +
    'never merge multiple recipes together.'

  if (existingCategoryNames.length === 0) {
    return base
  }

  return (
    base +
    `\n\nExisting ingredient categories already in use: ${existingCategoryNames.join(', ')}. If an ` +
    'ingredient genuinely fits one of these exactly, reuse that exact name verbatim rather than ' +
    'inventing a new, more specific name.'
  )
}

// The single Claude call site for both extraction entry points (URL text
// this plan, photo vision Plan 07-02) — `content` is either a text block
// (URL path, the Readability-extracted article text) or an image block
// (photo path, base64 JPEG), always followed by the instruction prompt as a
// second text block. Mirrors bottles.ts's extractBottleViaVisionAndWeb
// call shape exactly (messages.create() + output_config.format, never
// messages.parse() — see AnthropicVisionClient's rationale in bottles.ts).
export async function extractRecipeViaVision(
  client: AnthropicVisionClient,
  content: { type: 'text'; text: string } | { type: 'image'; base64: string },
  existingCategoryNames: string[],
  logger?: { warn: (obj: unknown, msg?: string) => void },
): Promise<RecipeExtraction | undefined> {
  const prompt = buildRecipeExtractionPrompt(existingCategoryNames)

  const sourceBlock =
    content.type === 'text'
      ? ({ type: 'text' as const, text: content.text })
      : ({
          type: 'image' as const,
          source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: content.base64 },
        })

  const response = await client.messages.create({
    model: 'claude-sonnet-5',
    max_tokens: 2048,
    output_config: {
      effort: 'medium',
      format: recipeExtractionFormat,
    },
    messages: [
      {
        role: 'user',
        content: [sourceBlock, { type: 'text', text: prompt }],
      },
    ],
  })

  if (response.stop_reason === 'refusal') return undefined
  return parseStructuredOutput(response.content, recipeExtractionFormat, logger)
}

// Quick task 260827-p93: replaces and substantially narrows 260827-n4d's
// GENERIC_INGREDIENT_DENYLIST, which wrongly exempted syrups/juices/mixers
// (Simple Syrup, Lemon Juice, etc.) from ever being matched or flagged
// missing. The owner's actual rule (260827-p93-CONTEXT.md): extraction
// should ALWAYS attempt to map a line to a specific ingredient, with exactly
// ONE narrow exception — a line naming ONLY a bare base-spirit/liquor-
// category term (several of which, e.g. Bourbon/Rye, are literal category
// names in this app's own inventory, so a bare mention has nothing more
// specific to extract). This is the one deterministic server-side backstop
// for that narrow exception, always suppressing suggestedIngredientName for
// these terms regardless of what Claude's raw extraction output says — it
// does NOT block a genuine match against existingIngredients
// (findIngredientMatch runs first, unaffected); it only gates the miss-path
// suggestedIngredientName assignment below. Small, explicit list with
// exact/near-exact matching, not a fuzzy classifier — mirrors
// findCategoryMatch/findIngredientMatch's own conservative exact-match
// convention.
const BASE_SPIRIT_DENYLIST = new Set([
  'gin',
  'vodka',
  'rum',
  'tequila',
  'bourbon',
  'rye',
  'scotch',
  'whiskey',
  'whisky',
  'sweet vermouth',
  'dry vermouth',
  'triple sec',
  'mezcal',
  'brandy',
  'cognac',
])

// Trim + lowercase normalization, matching findCategoryMatch/
// findIngredientMatch's own comparison convention.
export function isBaseSpiritTerm(name: string): boolean {
  return BASE_SPIRIT_DENYLIST.has(name.trim().toLowerCase())
}

// Maps Claude's raw extraction onto the form-ready prefill + per-field
// lowConfidenceFields list this plan's must_haves define. Reuses
// findCategoryMatch/sanitizeCategoryName from bottles.ts (D-09/D-10) rather
// than duplicating category-matching logic. Glassware matching is a local
// exact-case-insensitive .find() — D-05 deliberately does NOT extend the
// same suggest-and-confirm pattern category gets to glassware, so an
// unmatched guess is simply omitted with no suggested-name field at all.
export function mapExtractionToPrefill(
  extraction: RecipeExtraction,
  existingCategories: { id: string; name: string }[],
  existingGlassware: { id: string; name: string }[],
  existingIngredients: { id: string; name: string; categoryId: string; categoryName: string }[],
): RecipeExtractionResponse {
  const lowConfidenceFields: string[] = []

  if (extraction.nameConfidence < RECIPE_EXTRACTION_LOW_CONFIDENCE_THRESHOLD) {
    lowConfidenceFields.push('name')
  }

  // 07-UI-SPEC.md's "Empty method steps" resolution: an empty method array
  // is a field-level low-confidence flag, not a total extraction failure.
  if (
    extraction.methodConfidence < RECIPE_EXTRACTION_LOW_CONFIDENCE_THRESHOLD ||
    extraction.method.length === 0
  ) {
    lowConfidenceFields.push('method')
  }

  if (
    extraction.garnishConfidence !== undefined &&
    extraction.garnishConfidence < RECIPE_EXTRACTION_LOW_CONFIDENCE_THRESHOLD
  ) {
    lowConfidenceFields.push('garnish')
  }

  const ingredients = extraction.ingredients.map((ing, index) => {
    const categoryMatch = findCategoryMatch(ing.categoryName, existingCategories)

    if (ing.confidence < RECIPE_EXTRACTION_LOW_CONFIDENCE_THRESHOLD) {
      lowConfidenceFields.push(`ingredients.${index}`)
    }
    // A matched/unmatched category is NOT itself a confidence flag (that is
    // CategoryPicker's own suggested-text mechanism) — only the ingredient
    // line's own confidence and unit-mapping quality are flagged here.
    if (ing.unitIsInexactMapping) {
      lowConfidenceFields.push(`ingredients.${index}.unit`)
    }

    // Quick task 260826-uw4: a specific-product guess (only present when
    // Claude judged the line as naming one specific, identifiable bottled
    // product — buildRecipeExtractionPrompt above) is matched against
    // existingIngredients, scoped to ALL ingredients (not the line's own
    // matched category) — same exact-match-only rationale as
    // findCategoryMatch. A category/ingredient match failure is still never
    // itself a confidence flag (comment above, unchanged).
    const ingredientNameGuess = ing.ingredientName?.trim()
    const ingredientMatch = ingredientNameGuess
      ? findIngredientMatch(ingredientNameGuess, existingIngredients)
      : undefined

    return {
      ...(ingredientMatch
        ? { categoryId: ingredientMatch.categoryId }
        : categoryMatch
          ? { categoryId: categoryMatch.id }
          : {}),
      suggestedCategoryName: ingredientMatch
        ? ingredientMatch.categoryName
        : categoryMatch
          ? categoryMatch.name
          : sanitizeCategoryName(ing.categoryName),
      ...(ingredientMatch
        ? { ingredientId: ingredientMatch.id, requiresSpecific: true }
        : ingredientNameGuess && !isBaseSpiritTerm(ingredientNameGuess)
          ? { suggestedIngredientName: ingredientNameGuess.slice(0, 200) }
          : {}),
      quantity: ing.quantity,
      unit: ing.unit,
    }
  })

  const glasswareMatch = extraction.glasswareName
    ? existingGlassware.find((g) => g.name.trim().toLowerCase() === extraction.glasswareName!.trim().toLowerCase())
    : undefined

  const prefill: RecipeExtractionResponse['prefill'] = {
    name: extraction.name,
    ingredients,
    method: extraction.method,
    ...(glasswareMatch ? { glasswareId: glasswareMatch.id } : {}),
    ...(extraction.garnish !== undefined ? { garnish: extraction.garnish } : {}),
    ...(extraction.description !== undefined ? { description: extraction.description } : {}),
  }

  return { prefill, lowConfidenceFields }
}

/**
 * Loads a single recipe row joined to its glassware and ingredient lines
 * (joined to categories), computes makeable status server-side via
 * computeMakeable(), and maps missingCategoryIds to missingCategoryNames
 * (MATCH-02). Every missing id is necessarily one of the recipe's own
 * required categories, so the ingredient-line category rows already fetched
 * are sufficient — no extra query is needed to resolve the names.
 *
 * Throws if `recipeId` does not match any row — callers only ever invoke
 * this with an id freshly read from `recipes`, so a miss here indicates a
 * bug, not a valid 404 case.
 */
export function loadRecipe(db: typeof defaultDb, recipeId: string): Recipe {
  const [row] = db
    .select({
      id: recipes.id,
      name: recipes.name,
      method: recipes.method,
      glasswareId: recipes.glasswareId,
      glasswareName: glassware.name,
      garnish: recipes.garnish,
      description: recipes.description,
      starred: recipes.starred,
      createdAt: recipes.createdAt,
      updatedAt: recipes.updatedAt,
    })
    .from(recipes)
    .leftJoin(glassware, eq(recipes.glasswareId, glassware.id))
    .where(eq(recipes.id, recipeId))
    .all()

  if (!row) {
    throw new Error(`Recipe ${recipeId} not found`)
  }

  const ingredientRows = db
    .select({
      id: recipeIngredients.id,
      categoryId: recipeIngredients.categoryId,
      categoryName: categories.name,
      ingredientId: recipeIngredients.ingredientId,
      ingredientName: ingredients.name,
      requiresSpecific: recipeIngredients.requiresSpecific,
      quantity: recipeIngredients.quantity,
      unit: recipeIngredients.unit,
      displayOrder: recipeIngredients.displayOrder,
    })
    .from(recipeIngredients)
    .innerJoin(categories, eq(recipeIngredients.categoryId, categories.id))
    // Nullable join — a category-only line has no ingredientId, so no
    // matching ingredients row (ingredientName resolves to null via
    // ingredientId's own nullability, not an inner-join miss).
    .leftJoin(ingredients, eq(recipeIngredients.ingredientId, ingredients.id))
    .where(eq(recipeIngredients.recipeId, recipeId))
    .orderBy(asc(recipeIngredients.displayOrder))
    .all()

  // D-33: tags join, sorted with the identical TAG_GROUP_ORDER-then-name
  // comparator used in tags.ts (small enough duplication to keep the two
  // route files independently readable — no shared helper for a
  // two-call-site, few-line comparator).
  const tagRows = db
    .select({ id: tags.id, name: tags.name, group: tags.group })
    .from(recipeTags)
    .innerJoin(tags, eq(recipeTags.tagId, tags.id))
    .where(eq(recipeTags.recipeId, recipeId))
    .all()
  const tagsResponse = tagRows.sort(
    (a, b) => TAG_GROUP_ORDER.indexOf(a.group) - TAG_GROUP_ORDER.indexOf(b.group) || a.name.localeCompare(b.name),
  )

  // MATCH-01/MATCH-05: tri-state status is computed exclusively here,
  // server-side — never in the browser. The route's own resolved `db`
  // (real or injected test db) is threaded through so status is computed
  // against the exact same data this response is built from.
  const {
    lines: lineStatuses,
    overallStatus,
    missingCategoryIds,
  } = computeMakeable(
    ingredientRows.map((r) => ({
      id: r.id,
      categoryId: r.categoryId,
      ingredientId: r.ingredientId,
      requiresSpecific: r.requiresSpecific,
    })),
    db,
  )
  const statusByLineId = new Map(lineStatuses.map((s) => [s.id, s]))

  const categoryNameById = new Map(ingredientRows.map((r) => [r.categoryId, r.categoryName]))
  const missingCategoryNames = missingCategoryIds.map(
    (categoryId) => categoryNameById.get(categoryId) ?? 'Unknown category',
  )

  const ingredientsResponse: RecipeIngredient[] = ingredientRows.map((r) => {
    const lineStatus = statusByLineId.get(r.id)
    return {
      id: r.id,
      categoryId: r.categoryId,
      categoryName: r.categoryName,
      ingredientId: r.ingredientId,
      ingredientName: r.ingredientName,
      requiresSpecific: r.requiresSpecific,
      quantity: r.quantity,
      // `unit` is stored as a plain text column (schema.ts) — the enum
      // constraint lives at the Zod boundary on write, not a DB CHECK — so
      // this cast narrows a known-valid runtime value to the union type,
      // not bypassing any real validation.
      unit: r.unit as RecipeIngredient['unit'],
      displayOrder: r.displayOrder,
      status: lineStatus?.status ?? 'red',
      alternativeIngredientName: lineStatus?.alternativeIngredientName ?? null,
    }
  })

  return {
    id: row.id,
    name: row.name,
    ingredients: ingredientsResponse,
    method: JSON.parse(row.method) as string[],
    glasswareId: row.glasswareId,
    glasswareName: row.glasswareName,
    garnish: row.garnish,
    description: row.description,
    tags: tagsResponse,
    starred: row.starred,
    overallStatus,
    missingCategoryIds,
    missingCategoryNames,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export const recipesRoutes: FastifyPluginAsync<RecipesRoutesOptions> = async (app, opts) => {
  const db = opts.db ?? defaultDb

  // RECIPE-01/MATCH-01: GET /api/recipes — every recipe with computed
  // makeable status, never client-computed (D-15: shown inline per row).
  app.withTypeProvider<ZodTypeProvider>().get(
    '/',
    {
      schema: {
        response: {
          200: z.array(recipe),
        },
      },
    },
    async () => {
      const rows = db.select({ id: recipes.id }).from(recipes).orderBy(asc(recipes.name)).all()
      return rows.map((r) => loadRecipe(db, r.id))
    },
  )

  // D-39/03-04's useRecipeDetail: fetch a single recipe by id — Rule 2
  // auto-add. Missing from Phase 2 and required by this plan's own
  // must_haves ("GET /api/recipes and GET /api/recipes/:id both return a
  // tags array... and a description field") plus 03-04-PLAN.md's
  // useRecipeDetail hook, which already assumes this route exists. Same
  // existence-check-before-loadRecipe pattern PATCH uses below, since
  // loadRecipe throws (rather than returning undefined) on a miss.
  app.withTypeProvider<ZodTypeProvider>().get(
    '/:id',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        response: {
          200: recipe,
          404: z.object({ error: z.string() }),
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params

      const [existing] = db.select({ id: recipes.id }).from(recipes).where(eq(recipes.id, id)).all()
      if (!existing) {
        return reply.status(404).send({ error: 'Recipe not found' })
      }

      return reply.status(200).send(loadRecipe(db, id))
    },
  )

  // RECIPE-01: POST /api/recipes — create a recipe. `schema.body` reuses
  // the shared `recipeInput` Zod object (not a restated local schema) so
  // the `.min(1)` empty-input rejections and `.max()` DoS bounds (T-02-02)
  // stay in one place.
  app.withTypeProvider<ZodTypeProvider>().post(
    '/',
    {
      schema: {
        body: recipeInput,
        response: {
          201: recipe,
          400: z.object({ error: z.string() }),
        },
      },
    },
    async (request, reply) => {
      const recipeId = crypto.randomUUID()
      const now = new Date()

      try {
        // T-02-01/T-02-03/T-02.1-01/T-03-01: wrapped in a single
        // db.transaction() call (matching the PATCH handler's own
        // reasoning below) so a mid-loop FK failure on a later ingredient
        // line or tag rolls back the recipe insert and every ingredient
        // line already written — never a partially-created recipe row
        // committed to the database while the client is told the whole
        // request failed with a 400.
        db.transaction((tx) => {
          tx.insert(recipes)
            .values({
              id: recipeId,
              name: request.body.name,
              // D-16: method is stored as a JSON-stringified array of step
              // strings — returned as an array (never re-stringified) by
              // loadRecipe above.
              method: JSON.stringify(request.body.method),
              glasswareId: request.body.glasswareId ?? null,
              garnish: request.body.garnish ?? null,
              description: request.body.description ?? null,
              createdAt: now,
              updatedAt: now,
            })
            .run()

          // D-16: displayOrder preserves submitted ingredient-line order.
          // D-30/MATCH-05: ingredientId/requiresSpecific are persisted
          // exactly as submitted — a category-only line omits ingredientId
          // (persisted as null); requiresSpecific defaults to true (D-30).
          request.body.ingredients.forEach((ing, idx) => {
            tx.insert(recipeIngredients)
              .values({
                id: crypto.randomUUID(),
                recipeId,
                categoryId: ing.categoryId,
                ingredientId: ing.ingredientId ?? null,
                requiresSpecific: ing.requiresSpecific ?? true,
                quantity: ing.quantity,
                unit: ing.unit,
                displayOrder: idx,
              })
              .run()
          })

          // D-35: tags are optional at create time (owner assigns from
          // Barback, possibly later) — omitting tagIds creates a recipe with
          // tags: []. De-duplicated: a repeated id would otherwise trip the
          // recipe_tags UNIQUE(recipe_id, tag_id) constraint below.
          const tagIds = [...new Set(request.body.tagIds ?? [])]
          tagIds.forEach((tagId) => {
            tx.insert(recipeTags)
              .values({ id: crypto.randomUUID(), recipeId, tagId })
              .run()
          })
        })
      } catch (err) {
        // T-02-01/T-02-03/T-02.1-01/T-03-01: an unknown categoryId,
        // ingredientId, glasswareId, or tagId trips the FK constraint
        // (enforced by the `foreign_keys = ON` pragma) — translate that
        // into a 400 rather than letting a raw 500 (with SQLite's own
        // error text/stack) escape to the client.
        if (err instanceof Error && /(FOREIGN KEY|UNIQUE) constraint failed/i.test(err.message)) {
          return reply.status(400).send({ error: 'Unknown category, ingredient, glassware, or tag' })
        }
        throw err
      }

      // SYNC-01: `?.` is REQUIRED, not stylistic — recipes.test.ts builds a
      // bare Fastify() with no hub registered, so `app.io` is undefined
      // there; an unguarded `.emit()` would throw and break that whole
      // existing suite. Payload carries only the id — clients re-fetch via
      // REST, never trust a WS payload as the data itself.
      app.io?.emit('recipe:updated', { recipeId })

      return reply.status(201).send(loadRecipe(db, recipeId))
    },
  )

  // RECIPE-02: PATCH /api/recipes/:id — edit a recipe. `schema.body` reuses
  // the shared `recipePatch` contract (a `.partial()` of `recipeInput` that
  // rejects an empty object via `.refine()`), so PATCH `{}` is rejected with
  // 400 by validation alone, before any write. Only the fields present in
  // the body are written — mirrors the conditional-field-set pattern
  // `ingredients.ts`'s PATCH uses.
  app.withTypeProvider<ZodTypeProvider>().patch(
    '/:id',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: recipePatch,
        response: {
          200: recipe,
          400: z.object({ error: z.string() }),
          404: z.object({ error: z.string() }),
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params
      const patch = request.body

      try {
        // T-02-06: when `ingredients` is replaced, the delete-then-reinsert
        // is wrapped in a single db.transaction() call so a failed insert
        // mid-loop rolls back the delete too — never a partially-replaced
        // ingredient set. better-sqlite3's transaction wrapper is
        // synchronous and invoked immediately. D-33: the tag replace shares
        // this SAME transaction so a failure in either rolls back both,
        // extending the existing atomicity guarantee rather than adding a
        // second separate transaction. Omitting tagIds from a patch body
        // leaves the existing tag set untouched.
        const newIngredients = patch.ingredients
        const newTagIds = patch.tagIds

        // CR-02: the trailing `recipes` row update (name/method/glasswareId/
        // garnish/description) is folded into the SAME transaction as the
        // ingredients/tags replacement above, always opened now regardless
        // of whether ingredients/tagIds are present in this patch — so
        // either the whole PATCH commits or none of it does. Previously
        // this update ran as a separate, un-transacted statement after the
        // ingredients/tags transaction had already committed, so a patch
        // that replaced ingredients/tags AND then failed on an invalid
        // glasswareId would silently leave the ingredient/tag replacement
        // committed while reporting the whole request as a 400 failure.
        db.transaction((tx) => {
          if (newIngredients !== undefined) {
            tx.delete(recipeIngredients).where(eq(recipeIngredients.recipeId, id)).run()
            newIngredients.forEach((ing, idx) => {
              tx.insert(recipeIngredients)
                .values({
                  id: crypto.randomUUID(),
                  recipeId: id,
                  categoryId: ing.categoryId,
                  ingredientId: ing.ingredientId ?? null,
                  requiresSpecific: ing.requiresSpecific ?? true,
                  quantity: ing.quantity,
                  unit: ing.unit,
                  displayOrder: idx,
                })
                .run()
            })
          }

          if (newTagIds !== undefined) {
            tx.delete(recipeTags).where(eq(recipeTags.recipeId, id)).run()
            // De-duplicated: a repeated id would otherwise trip the
            // recipe_tags UNIQUE(recipe_id, tag_id) constraint below.
            ;[...new Set(newTagIds)].forEach((tagId) => {
              tx.insert(recipeTags)
                .values({ id: crypto.randomUUID(), recipeId: id, tagId })
                .run()
            })
          }

          tx.update(recipes)
            .set({
              ...(patch.name !== undefined && { name: patch.name }),
              ...(patch.method !== undefined && { method: JSON.stringify(patch.method) }),
              ...(patch.glasswareId !== undefined && { glasswareId: patch.glasswareId }),
              ...(patch.garnish !== undefined && { garnish: patch.garnish }),
              ...(patch.description !== undefined && { description: patch.description }),
              updatedAt: new Date(),
            })
            .where(eq(recipes.id, id))
            .run()
        })
      } catch (err) {
        // T-02-08/T-02.1-01/T-03-01: an unknown categoryId or ingredientId
        // (in a replaced ingredients array), an unknown glasswareId, or an
        // unknown tagId (in a replaced tagIds array) trips the FK
        // constraint — translate to 400 rather than letting a raw 500
        // escape.
        if (err instanceof Error && /(FOREIGN KEY|UNIQUE) constraint failed/i.test(err.message)) {
          return reply.status(400).send({ error: 'Unknown category, ingredient, glassware, or tag' })
        }
        throw err
      }

      // An unknown id matches zero rows on the UPDATE above (a no-op, not an
      // error) — checked directly here (rather than relying on loadRecipe's
      // return, which throws on a miss) so an unknown id becomes a 404
      // instead of an uncaught exception.
      const [existing] = db.select({ id: recipes.id }).from(recipes).where(eq(recipes.id, id)).all()
      if (!existing) {
        return reply.status(404).send({ error: 'Recipe not found' })
      }

      // SYNC-01: same optional-chaining requirement as the POST handler
      // above — a no-op when no hub is registered (bare-Fastify test apps).
      app.io?.emit('recipe:updated', { recipeId: id })

      return reply.status(200).send(loadRecipe(db, id))
    },
  )

  // Party menu (quick 261230-lgd): put a recipe on, or take it off, /party/.
  // updatedAt is left alone — starring isn't an edit to the recipe.
  app.withTypeProvider<ZodTypeProvider>().put(
    '/:id/star',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: recipeStarInput,
        response: {
          200: recipe,
          404: z.object({ error: z.string() }),
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params
      const { changes } = db
        .update(recipes)
        .set({ starred: request.body.starred })
        .where(eq(recipes.id, id))
        .run()
      if (changes === 0) {
        return reply.status(404).send({ error: 'Recipe not found' })
      }

      app.io?.emit('recipe:updated', { recipeId: id })

      return reply.status(200).send(loadRecipe(db, id))
    },
  )

  app.withTypeProvider<ZodTypeProvider>().post(
    '/clear-stars',
    {
      schema: {
        response: {
          200: z.object({ cleared: z.number() }),
        },
      },
    },
    async () => {
      const cleared = db
        .update(recipes)
        .set({ starred: false })
        .where(eq(recipes.starred, true))
        .returning({ id: recipes.id })
        .all()

      // One event per recipe keeps the existing { recipeId } payload contract.
      cleared.forEach(({ id }) => app.io?.emit('recipe:updated', { recipeId: id }))

      return { cleared: cleared.length }
    },
  )

  // RECIPE-02: DELETE /api/recipes/:id — delete a recipe. Unlike
  // categories/glassware, recipes have no downstream reference-count guard
  // to build (nothing else references recipes.id except recipeIngredients,
  // which is onDelete: 'cascade') — the cascade is the DB's job, no manual
  // recipeIngredients delete is added here.
  app.withTypeProvider<ZodTypeProvider>().delete(
    '/:id',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        response: {
          204: z.void(),
          404: z.object({ error: z.string() }),
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params

      const [existing] = db.select({ id: recipes.id }).from(recipes).where(eq(recipes.id, id)).all()
      // T-02-09: repeated DELETE on an already-gone id must 404, never a
      // false-success 204.
      if (!existing) {
        return reply.status(404).send({ error: 'Recipe not found' })
      }

      db.delete(recipes).where(eq(recipes.id, id)).run()

      // SYNC-01: same optional-chaining requirement as above — a no-op
      // when no hub is registered (bare-Fastify test apps).
      app.io?.emit('recipe:updated', { recipeId: id })

      return reply.status(204).send()
    },
  )

  // RECIPE-AI-02: POST /api/recipes/extract-from-url — this phase's tracer
  // slice. SSRF-safe fetch (ssrfValidation.ts) -> Readability HTML-to-text
  // (htmlToText.ts) -> Claude structured extraction
  // (extractRecipeViaVision) -> form-ready prefill (mapExtractionToPrefill),
  // proven end-to-end before any frontend work (Plan 07-04) depends on this
  // response shape. Every failure mode (SSRF-blocked, fetch failure, no
  // article found, Claude refusal/parse failure) degrades to the SAME
  // generic 500 — never a distinct, more-detailed error path — matching
  // bottles.ts's T-06-03 convention exactly (T-07-04).
  app.withTypeProvider<ZodTypeProvider>().post(
    '/extract-from-url',
    {
      schema: {
        body: extractRecipeFromUrlInput,
        response: {
          200: recipeExtractionResponse,
          400: z.object({ error: z.string() }),
          500: z.object({ error: z.string() }),
        },
      },
    },
    async (request, reply) => {
      // Resolved lazily, first line of the handler — never at plugin
      // registration time (D-40, matches bottles.ts's /recognize handler).
      const anthropicClient = (opts.anthropicClient ?? getAnthropicClient()) as AnthropicVisionClient

      try {
        const html = await fetchUrlSafe(request.body.url, app.log)
        if (!html) {
          throw new Error('recipe_url_fetch_failed')
        }

        const articleText = extractRecipeTextFromHtml(html, request.body.url, app.log)
        if (!articleText) {
          throw new Error('recipe_no_article_found')
        }

        const existingCategories = db.select().from(categories).all()
        const existingGlassware = db.select().from(glassware).all()
        // Quick task 260826-uw4: fetches ingredients joined to their
        // category so mapExtractionToPrefill can resolve a specific-product
        // ingredientName guess against real inventory — mirrors loadRecipe's
        // ingredientRows join above.
        const existingIngredients = db
          .select({
            id: ingredients.id,
            name: ingredients.name,
            categoryId: ingredients.categoryId,
            categoryName: categories.name,
          })
          .from(ingredients)
          .innerJoin(categories, eq(ingredients.categoryId, categories.id))
          .all()

        const extraction = await extractRecipeViaVision(
          anthropicClient,
          { type: 'text', text: articleText },
          existingCategories.map((c) => c.name),
          app.log,
        )
        if (!extraction) {
          throw new Error('recipe_extraction_failed')
        }

        return reply
          .status(200)
          .send(mapExtractionToPrefill(extraction, existingCategories, existingGlassware, existingIngredients))
      } catch (err) {
        // T-07-04/T-06-03 precedent: never include the underlying
        // fetch/parse/SDK error message in the response body.
        app.log.error(err)
        return reply.status(500).send({ error: 'Recipe extraction failed' })
      }
    },
  )

  // RECIPE-AI-03: POST /api/recipes/extract-from-photo — the photo-based
  // sibling of /extract-from-url. Reuses extractRecipeViaVision()/
  // mapExtractionToPrefill()/buildRecipeExtractionPrompt() unchanged (no
  // fetch, no HTML-to-text step) with an `{ type: 'image', base64 }` content
  // block instead of a text block. Mirrors bottles.ts's `/recognize` route's
  // bodyLimit + extractRecipeFromPhotoInput's `.max(8_000_000)` double-bound
  // (T-07-05) and the SAME generic-500-on-any-failure convention
  // /extract-from-url uses (T-07-04 reused).
  app.withTypeProvider<ZodTypeProvider>().post(
    '/extract-from-photo',
    {
      // T-07-05: bodyLimit rejects an oversized base64 body with 413 before
      // Zod validation or any Claude Vision call ever runs. The
      // extractRecipeFromPhotoInput .max(8_000_000) bound is
      // defense-in-depth, matching bottles.ts's /recognize double-bound.
      bodyLimit: 5_242_880,
      schema: {
        body: extractRecipeFromPhotoInput,
        response: {
          200: recipeExtractionResponse,
          400: z.object({ error: z.string() }),
          500: z.object({ error: z.string() }),
        },
      },
    },
    async (request, reply) => {
      // Resolved lazily, first line of the handler — never at plugin
      // registration time (D-40, matches /extract-from-url above).
      const anthropicClient = (opts.anthropicClient ?? getAnthropicClient()) as AnthropicVisionClient

      try {
        const existingCategories = db.select().from(categories).all()
        const existingGlassware = db.select().from(glassware).all()
        // Quick task 260826-uw4: same ingredient-join query as
        // /extract-from-url above.
        const existingIngredients = db
          .select({
            id: ingredients.id,
            name: ingredients.name,
            categoryId: ingredients.categoryId,
            categoryName: categories.name,
          })
          .from(ingredients)
          .innerJoin(categories, eq(ingredients.categoryId, categories.id))
          .all()

        const extraction = await extractRecipeViaVision(
          anthropicClient,
          { type: 'image', base64: request.body.photo },
          existingCategories.map((c) => c.name),
          app.log,
        )
        if (!extraction) {
          throw new Error('recipe_extraction_failed')
        }

        return reply
          .status(200)
          .send(mapExtractionToPrefill(extraction, existingCategories, existingGlassware, existingIngredients))
      } catch (err) {
        // T-07-04 reused: never include the underlying SDK error
        // message/stack in the response body — same generic-500 convention
        // /extract-from-url and bottles.ts's T-06-03 already use.
        app.log.error(err)
        return reply.status(500).send({ error: 'Recipe extraction failed' })
      }
    },
  )

  // RECIPE-AI-04/RECIPE-AI-05 (quick 260826-kzq): POST
  // /api/recipes/extract-from-text — the pasted-text sibling of
  // /extract-from-url. Owner-pasted text (most commonly a YouTube video
  // description, per the youtube-url-import-fails debug item) skips the
  // fetch+Readability step entirely and goes straight into the SAME
  // extractRecipeViaVision()/mapExtractionToPrefill() pipeline the URL/photo
  // routes already call — no bodyLimit override needed since
  // extractRecipeFromTextInput's `.max(20_000)` bound is far under Fastify's
  // default 1 MB body limit. Same generic-500-on-any-failure convention
  // (T-07-04 reused) as both sibling routes.
  app.withTypeProvider<ZodTypeProvider>().post(
    '/extract-from-text',
    {
      schema: {
        body: extractRecipeFromTextInput,
        response: {
          200: recipeExtractionResponse,
          400: z.object({ error: z.string() }),
          500: z.object({ error: z.string() }),
        },
      },
    },
    async (request, reply) => {
      // Resolved lazily, first line of the handler — never at plugin
      // registration time (D-40, matches /extract-from-url and
      // /extract-from-photo above).
      const anthropicClient = (opts.anthropicClient ?? getAnthropicClient()) as AnthropicVisionClient

      try {
        const existingCategories = db.select().from(categories).all()
        const existingGlassware = db.select().from(glassware).all()
        // Quick task 260826-uw4: same ingredient-join query as
        // /extract-from-url above.
        const existingIngredients = db
          .select({
            id: ingredients.id,
            name: ingredients.name,
            categoryId: ingredients.categoryId,
            categoryName: categories.name,
          })
          .from(ingredients)
          .innerJoin(categories, eq(ingredients.categoryId, categories.id))
          .all()

        const extraction = await extractRecipeViaVision(
          anthropicClient,
          { type: 'text', text: request.body.text },
          existingCategories.map((c) => c.name),
          app.log,
        )
        if (!extraction) {
          throw new Error('recipe_extraction_failed')
        }

        return reply
          .status(200)
          .send(mapExtractionToPrefill(extraction, existingCategories, existingGlassware, existingIngredients))
      } catch (err) {
        // T-07-04 reused: never include the underlying SDK error
        // message/stack in the response body — same generic-500 convention
        // /extract-from-url and /extract-from-photo already use.
        app.log.error(err)
        return reply.status(500).send({ error: 'Recipe extraction failed' })
      }
    },
  )
}
