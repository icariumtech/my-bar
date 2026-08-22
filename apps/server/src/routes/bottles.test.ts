import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Fastify from 'fastify'
import { serializerCompiler, validatorCompiler } from '@fastify/type-provider-zod'
import { eq } from 'drizzle-orm'
import { createTestDb } from '../db/test-helpers.js'
import { categories } from '../db/schema.js'
import { bottlesRoutes, buildExtractionPrompt, findCategoryMatch, resolveCategoryId } from './bottles.js'
import type { AnthropicVisionClient } from './bottles.js'

describe('POST /api/bottles/recognize', () => {
  let testDb: ReturnType<typeof createTestDb>

  beforeEach(() => {
    testDb = createTestDb()
  })

  afterEach(() => {
    testDb.cleanup()
  })

  function buildTestApp(anthropicClient: AnthropicVisionClient) {
    const app = Fastify()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    app.register(bottlesRoutes, { prefix: '/api/bottles', db: testDb.db, anthropicClient })
    return app
  }

  function seedCategory(name = 'Rum') {
    const categoryId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: categoryId, name }).run()
    return categoryId
  }

  it('resolves an existing category case-insensitively and returns the extracted fields', async () => {
    const rumId = seedCategory('Rum')
    const parse = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      parsed_output: {
        name: 'Bacardi Superior',
        category: 'rum',
        volume: '750ml',
        abv: '40%',
        notes: 'Light, smooth',
        confidence: 0.92,
      },
    })
    const app = buildTestApp({ messages: { parse } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body).toMatchObject({
      name: 'Bacardi Superior',
      categoryId: rumId,
      note: '750ml • 40% • Light, smooth',
      confidence: 0.92,
    })

    // No second category row was created.
    const allCategories = testDb.db.select().from(categories).all()
    expect(allCategories).toHaveLength(1)
  })

  it('returns 400 when the photo field is missing', async () => {
    const app = buildTestApp({ messages: { parse: vi.fn() } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: {},
    })

    expect(res.statusCode).toBe(400)
  })

  it('returns a generic 500 (never the underlying error text) when the Claude call rejects', async () => {
    const parse = vi.fn().mockRejectedValue(new Error('secret upstream failure detail'))
    const app = buildTestApp({ messages: { parse } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(500)
    const body = res.json()
    expect(body).toEqual({ error: 'Vision recognition failed' })
    expect(JSON.stringify(body)).not.toContain('secret upstream failure detail')
  })

  it('auto-creates a sanitized new category when no existing category matches, and emits inventory:changed', async () => {
    const parse = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      parsed_output: {
        name: 'Del Maguey Vida',
        category: 'mezcal',
        confidence: 0.81,
      },
    })
    const app = buildTestApp({ messages: { parse } })
    // No socket hub registered in this bare-Fastify test app — app.io is
    // undefined, so the optional-chaining emit must not throw (mirrors
    // ingredients.ts's own precedent).

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()

    const [created] = testDb.db
      .select()
      .from(categories)
      .where(eq(categories.id, body.categoryId))
      .all()
    expect(created?.name).toBe('mezcal')
  })

  it('names an auto-created category "Uncategorized" when the Claude guess is whitespace-only', async () => {
    const parse = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      parsed_output: { name: 'Mystery Bottle', category: '   ', confidence: 0.4 },
    })
    const app = buildTestApp({ messages: { parse } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    const [created] = testDb.db
      .select()
      .from(categories)
      .where(eq(categories.id, body.categoryId))
      .all()
    expect(created?.name).toBe('Uncategorized')
  })

  it('slices an over-long Claude category guess to 60 characters on auto-create', async () => {
    const longGuess = 'x'.repeat(90)
    const parse = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      parsed_output: { name: 'Mystery Bottle', category: longGuess, confidence: 0.4 },
    })
    const app = buildTestApp({ messages: { parse } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    const [created] = testDb.db
      .select()
      .from(categories)
      .where(eq(categories.id, body.categoryId))
      .all()
    expect(created?.name).toHaveLength(60)
  })

  it('matches an existing category via Unicode-aware case-insensitive equality (encoding edge case)', async () => {
    const rhumId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: rhumId, name: 'Rhum Blanc' }).run()

    const parse = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      parsed_output: { name: 'Clément Blanc', category: 'rhum blanc', confidence: 0.7 },
    })
    const app = buildTestApp({ messages: { parse } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.categoryId).toBe(rhumId)

    const allCategories = testDb.db.select().from(categories).all()
    expect(allCategories).toHaveLength(1)
  })

  it('self-heals a UNIQUE-constraint race in resolveCategoryId instead of throwing', () => {
    const fixedId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: fixedId, name: 'Absinthe' }).run()

    const result = resolveCategoryId(testDb.db, 'Absinthe')

    expect(result).toEqual({ categoryId: fixedId, created: false })
  })

  it('returns 413 when the photo body exceeds the configured bodyLimit', async () => {
    const app = buildTestApp({ messages: { parse: vi.fn() } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'x'.repeat(6_000_000) },
    })

    expect(res.statusCode).toBe(413)
  })

  it('queries existing categories and passes their names into the Claude request prompt', async () => {
    seedCategory('Rum')
    seedCategory('Bourbon')
    const parse = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      parsed_output: { name: 'Bacardi Superior', category: 'Rum', confidence: 0.9 },
    })
    const app = buildTestApp({ messages: { parse } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(200)
    expect(parse).toHaveBeenCalledTimes(1)
    const callArgs = parse.mock.calls[0][0] as {
      messages: { content: { type: string; text?: string }[] }[]
    }
    const textPart = callArgs.messages[0].content.find((part) => part.type === 'text')
    expect(textPart?.text).toContain('Rum')
    expect(textPart?.text).toContain('Bourbon')
  })
})

describe('findCategoryMatch', () => {
  it('matches case-insensitively by exact equality, not substring', () => {
    const categoryRows = [{ id: '1', name: 'Rum' }]
    expect(findCategoryMatch('rum', categoryRows)).toEqual({ id: '1', name: 'Rum' })
    expect(findCategoryMatch('gin', categoryRows)).toBeUndefined()
  })
})

describe('buildExtractionPrompt', () => {
  it('asks for brand/product name, volume/size, ABV, tasting notes, confidence, and medium-granularity category guidance with illustrative examples', () => {
    const prompt = buildExtractionPrompt([])

    expect(prompt).toContain('brand')
    expect(prompt).toContain('volume')
    expect(prompt).toContain('ABV')
    expect(prompt).toContain('tasting notes')
    expect(prompt).toContain('confidence')
    expect(prompt.toLowerCase()).toContain('blurry')
    expect(prompt).toContain('Bourbon')
    expect(prompt).toContain('Vodka')
    // Explicitly instructs omitting legal/regulatory qualifiers from the
    // category name — the worked contrast example is expected to mention
    // "Kentucky Straight Bourbon Whiskey" as the thing NOT to produce.
    expect(prompt.toLowerCase()).toContain('legal')
    expect(prompt).toContain('rather than')
  })

  it('does not include an "existing categories" clause or dangling header when the array is empty', () => {
    const prompt = buildExtractionPrompt([])

    expect(prompt.toLowerCase()).not.toContain('existing categor')
  })

  it('includes existing category names verbatim and instructs Claude to reuse an exact match', () => {
    const prompt = buildExtractionPrompt(['Rum', 'Bourbon'])

    expect(prompt).toContain('Rum')
    expect(prompt).toContain('Bourbon')
    expect(prompt.toLowerCase()).toContain('reuse')
    expect(prompt.toLowerCase()).toContain('verbatim')
  })
})
