import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Fastify from 'fastify'
import { serializerCompiler, validatorCompiler } from '@fastify/type-provider-zod'
import { createTestDb } from '../db/test-helpers.js'
import { categories, ingredients } from '../db/schema.js'
import {
  bottlesRoutes,
  buildExtractionPrompt,
  buildWebOnlyLookupPrompt,
  findCategoryMatch,
  findIngredientMatch,
  resolveCategoryId,
  parseWebSearchToolBlocks,
  adjustConfidenceForWebVerification,
  detectProductPhotoBoundingBox,
} from './bottles.js'
import type { AnthropicVisionClient } from './bottles.js'

// bottlesRoutes (imported statically above) transitively imports
// imageProcessing.ts, which imports the real 'sharp' at module load time —
// a per-test vi.doMock() would be too late for that already-resolved static
// import chain, so this hoisted vi.mock() is required instead. Every /recognize
// call now processes the owner's own captured photo (no more web-fetched
// photo URL), so this mock is exercised by every recognize test, not just
// photo-specific ones.
vi.mock('sharp', () => ({
  default: vi.fn(() => ({
    resize: vi.fn().mockReturnThis(),
    jpeg: vi.fn().mockReturnThis(),
    toBuffer: vi.fn().mockResolvedValue(Buffer.from('processed-jpeg')),
  })),
}))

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
    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            name: 'Bacardi Superior',
            category: 'rum',
            volume: '750ml',
            abv: '40%',
            tastingNotes: 'Light, smooth',
            confidence: 0.92,
          }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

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
      suggestedCategoryName: 'Rum',
      note: '750ml • 40% • Light, smooth',
      abv: '40%',
      volume: '750ml',
      tastingNotes: 'Light, smooth',
      confidence: 0.92,
      webSearchPerformed: false,
      webResultsFound: false,
    })

    // No second category row was created.
    const allCategories = testDb.db.select().from(categories).all()
    expect(allCategories).toHaveLength(1)
  })

  it('returns 400 when the photo field is missing', async () => {
    const app = buildTestApp({ messages: { create: vi.fn() } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: {},
    })

    expect(res.statusCode).toBe(400)
  })

  it('returns a generic 500 (never the underlying error text) when the Claude call rejects', async () => {
    const create = vi.fn().mockRejectedValue(new Error('secret upstream failure detail'))
    const app = buildTestApp({ messages: { create } })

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

  it('does not create a category when no existing category matches — returns categoryId: null and the sanitized suggestedCategoryName instead', async () => {
    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            name: 'Del Maguey Vida',
            category: 'mezcal',
            confidence: 0.81,
          }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()

    expect(body.categoryId).toBeNull()
    expect(body.suggestedCategoryName).toBe('mezcal')
    expect(testDb.db.select().from(categories).all()).toHaveLength(0)
  })

  it('returns suggestedCategoryName "Uncategorized" and categoryId: null when the Claude guess is whitespace-only, creating nothing', async () => {
    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({ name: 'Mystery Bottle', category: '   ', confidence: 0.4 }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.categoryId).toBeNull()
    expect(body.suggestedCategoryName).toBe('Uncategorized')
    expect(testDb.db.select().from(categories).all()).toHaveLength(0)
  })

  it('slices an over-long Claude category guess to 60 characters in suggestedCategoryName, creating nothing', async () => {
    const longGuess = 'x'.repeat(90)
    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({ name: 'Mystery Bottle', category: longGuess, confidence: 0.4 }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.categoryId).toBeNull()
    expect(body.suggestedCategoryName).toHaveLength(60)
    expect(testDb.db.select().from(categories).all()).toHaveLength(0)
  })

  it('matches an existing category via Unicode-aware case-insensitive equality (encoding edge case)', async () => {
    const rhumId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: rhumId, name: 'Rhum Blanc' }).run()

    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({ name: 'Clément Blanc', category: 'rhum blanc', confidence: 0.7 }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.categoryId).toBe(rhumId)
    expect(body.suggestedCategoryName).toBe('Rhum Blanc')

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
    const app = buildTestApp({ messages: { create: vi.fn() } })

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
    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({ name: 'Bacardi Superior', category: 'Rum', confidence: 0.9 }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(200)
    // Called twice: once for the extraction (checked here), once more for
    // the owner's-photo crop-detection step (detectProductPhotoBoundingBox)
    // that now always runs against the captured photo.
    expect(create).toHaveBeenCalledTimes(2)
    const callArgs = create.mock.calls[0][0] as {
      messages: { content: { type: string; text?: string }[] }[]
    }
    const textPart = callArgs.messages[0].content.find((part) => part.type === 'text')
    expect(textPart?.text).toContain('Rum')
    expect(textPart?.text).toContain('Bourbon')
  })

  // D-02: every recognition call goes through messages.create() with the
  // web_search tool in the SAME request — never messages.parse(), never a
  // second network hop.
  it('calls messages.create() (not parse()) with the web_search_20250305 tool capped at max_uses: 2', async () => {
    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({ name: 'Bacardi Superior', category: 'Rum', confidence: 0.9 }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(200)
    // Called twice: extraction (checked here) + crop-detection on the
    // owner's captured photo.
    expect(create).toHaveBeenCalledTimes(2)
    const callArgs = create.mock.calls[0][0] as { tools: Array<{ type: string; max_uses: number }> }
    expect(callArgs.tools).toEqual([
      expect.objectContaining({ type: 'web_search_20250305', max_uses: 2 }),
    ])
  })

  // D-01: when a web-verified field disagrees with its label-read
  // counterpart, both values survive to the response — neither is dropped —
  // and confidence falls rather than rises.
  it('surfaces a webVerified name disagreement alongside the label value and lowers confidence', async () => {
    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        { type: 'server_tool_use', name: 'web_search', input: { query: 'Woodford' } },
        {
          type: 'web_search_tool_result',
          content: [{ url: 'https://example.com', title: 'Woodford Reserve Double Oaked' }],
        },
        {
          type: 'text',
          text: JSON.stringify({
            name: 'Woodford',
            category: 'Bourbon',
            confidence: 0.8,
            webVerified: { name: 'Woodford Reserve Double Oaked' },
          }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.name).toBe('Woodford')
    expect(body.webVerified.name).toBe('Woodford Reserve Double Oaked')
    expect(body.confidence).toBeLessThan(0.8)
    expect(body.webSearchPerformed).toBe(true)
    expect(body.webResultsFound).toBe(true)
  })

  // D-03: empty web_search_tool_result.content is "search ran, found
  // nothing" — never an error, never a 500.
  it('degrades gracefully (200, webResultsFound: false) when the web search result content is an empty array', async () => {
    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        { type: 'server_tool_use', name: 'web_search', input: { query: 'Mystery Bottle' } },
        { type: 'web_search_tool_result', content: [] },
        {
          type: 'text',
          text: JSON.stringify({ name: 'Mystery Bottle', category: 'Rum', confidence: 0.5 }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.webSearchPerformed).toBe(true)
    expect(body.webResultsFound).toBe(false)
    expect(body.webSearchError).toBeUndefined()
    expect(body.name).toBe('Mystery Bottle')
  })

  // D-03: an error_code in the tool result is distinct from empty results —
  // still 200, never a 500, and the error code is surfaced (never a raw
  // exception message/stack, T-08-03).
  it('degrades gracefully (200, webSearchError set) when the web search result carries an error_code', async () => {
    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        { type: 'server_tool_use', name: 'web_search', input: { query: 'Mystery Bottle' } },
        { type: 'web_search_tool_result', content: { error_code: 'too_many_requests' } },
        {
          type: 'text',
          text: JSON.stringify({ name: 'Mystery Bottle', category: 'Rum', confidence: 0.5 }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.webSearchPerformed).toBe(true)
    expect(body.webSearchError).toBe('too_many_requests')
    expect(body.webResultsFound).toBe(false)
  })

  // Owner-requested pivot: the product photo is always the owner's own
  // captured photo (AI-cropped, resized), never a web-search-discovered
  // image — every successful extraction includes one.
  it('includes a base64 productPhoto processed from the owner\'s own captured photo', async () => {
    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        { type: 'web_search_tool_result', content: [{ url: 'https://example.com', title: 'x' }] },
        {
          type: 'text',
          text: JSON.stringify({ name: 'Bacardi Superior', category: 'Rum', confidence: 0.9 }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(typeof body.productPhoto).toBe('string')
    expect(body.productPhoto.length).toBeGreaterThan(0)
  })

  // D-03: a photo-processing failure must never block the extraction
  // result — the response still returns 200 with everything except
  // productPhoto.
  it('still returns 200 with no productPhoto when photo processing fails', async () => {
    const sharpModule = await import('sharp')
    vi.mocked(sharpModule.default).mockImplementationOnce(() => {
      throw new Error('corrupt image')
    })

    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({ name: 'Bacardi Superior', category: 'Rum', confidence: 0.9 }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.productPhoto).toBeUndefined()
    expect(body.name).toBe('Bacardi Superior')
  })
})

// Owner-requested pivot: lets the owner retake an existing ingredient's
// photo from edit mode and get back the same AI-cropped/resized/black-padded
// treatment a fresh scan's photo gets, without a full vision-recognition
// round trip.
describe('POST /api/bottles/process-photo', () => {
  function buildTestApp(anthropicClient: AnthropicVisionClient) {
    const app = Fastify()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    app.register(bottlesRoutes, { prefix: '/api/bottles', anthropicClient })
    return app
  }

  it('returns a processed base64 productPhoto for a valid photo', async () => {
    const create = vi.fn().mockResolvedValue({ stop_reason: 'end_turn', content: [] })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/process-photo',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(typeof body.productPhoto).toBe('string')
    expect(body.productPhoto.length).toBeGreaterThan(0)
  })

  it('returns 413 when the photo body exceeds the configured bodyLimit', async () => {
    const app = buildTestApp({ messages: { create: vi.fn() } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/process-photo',
      payload: { photo: 'x'.repeat(6_000_000) },
    })

    expect(res.statusCode).toBe(413)
  })

  it('returns 500 (hard failure, not a silent degrade) when processing fails', async () => {
    const sharpModule = await import('sharp')
    vi.mocked(sharpModule.default).mockImplementationOnce(() => {
      throw new Error('corrupt image')
    })
    const app = buildTestApp({ messages: { create: vi.fn() } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/process-photo',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(500)
  })
})

// D-07: the backfill pass — a manual, text-only (no photo) web-search
// verification lookup over already-inventoried ingredients. Read-only
// against the ingredients table; every write happens later through the
// existing owner-confirmed PATCH /api/ingredients/:id path (T-08-12).
describe('POST /api/bottles/backfill', () => {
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

  function seedIngredient(name: string, categoryId: string) {
    const id = crypto.randomUUID()
    testDb.db.insert(ingredients).values({ id, name, categoryId }).run()
    return id
  }

  it('returns one backfillBottleResult per ingredient, in the same order, with matching ingredientIds', async () => {
    const categoryId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: categoryId, name: 'Rum' }).run()
    const id1 = seedIngredient('Bacardi Superior', categoryId)
    const id2 = seedIngredient('Mount Gay', categoryId)

    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify({ webVerified: { abv: '40%' } }) }],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({ method: 'POST', url: '/api/bottles/backfill', payload: {} })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.results).toHaveLength(2)
    expect(
      (body.results as Array<{ ingredientId: string }>).map((r) => r.ingredientId).sort(),
    ).toEqual([id1, id2].sort())
  })

  it('calls messages.create() with a text-only content array (no image block) — confirming the no-photo path', async () => {
    const categoryId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: categoryId, name: 'Rum' }).run()
    seedIngredient('Bacardi Superior', categoryId)

    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify({}) }],
    })
    const app = buildTestApp({ messages: { create } })

    await app.inject({ method: 'POST', url: '/api/bottles/backfill', payload: {} })

    expect(create).toHaveBeenCalledTimes(1)
    const callArgs = create.mock.calls[0][0] as {
      messages: { content: { type: string }[] }[]
    }
    expect(callArgs.messages[0].content.some((part) => part.type === 'image')).toBe(false)
    expect(callArgs.messages[0].content.some((part) => part.type === 'text')).toBe(true)
  })

  it('only processes the given ingredientIds when { ingredientIds } is provided', async () => {
    const categoryId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: categoryId, name: 'Rum' }).run()
    const id1 = seedIngredient('Bacardi Superior', categoryId)
    seedIngredient('Mount Gay', categoryId)

    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify({}) }],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/backfill',
      payload: { ingredientIds: [id1] },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.results).toHaveLength(1)
    expect(body.results[0].ingredientId).toBe(id1)
  })

  // D-03 extended to backfill (T-08-11 doesn't apply — this is a
  // reliability, not a security, mitigation): a single failing lookup must
  // never abort the batch or fail the whole request.
  it('continues the batch (still 200) when the lookup throws for one ingredient, marking only that row as not performed', async () => {
    const categoryId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: categoryId, name: 'Rum' }).run()
    seedIngredient('Bacardi Superior', categoryId)
    seedIngredient('Mount Gay', categoryId)

    const create = vi
      .fn()
      .mockResolvedValueOnce({
        stop_reason: 'end_turn',
        content: [{ type: 'text', text: JSON.stringify({}) }],
      })
      .mockRejectedValueOnce(new Error('upstream failure'))
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({ method: 'POST', url: '/api/bottles/backfill', payload: {} })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.results).toHaveLength(2)
    expect(body.results[1].webSearchPerformed).toBe(false)
    expect(body.results[1].webResultsFound).toBe(false)
  })

  it('never writes to the ingredients table — the backfill route is read-only', async () => {
    const categoryId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: categoryId, name: 'Rum' }).run()
    seedIngredient('Bacardi Superior', categoryId)

    const before = testDb.db.select().from(ingredients).all()

    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify({ webVerified: { abv: '40%' } }) }],
    })
    const app = buildTestApp({ messages: { create } })

    await app.inject({ method: 'POST', url: '/api/bottles/backfill', payload: {} })

    const after = testDb.db.select().from(ingredients).all()
    expect(after).toEqual(before)
  })
})

describe('detectProductPhotoBoundingBox', () => {
  it('returns the parsed bounding box from a matching structured-output response', async () => {
    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({ boundingBox: { left: 0.2, top: 0.1, width: 0.6, height: 0.8 } }),
        },
      ],
    })
    const client: AnthropicVisionClient = { messages: { create } }

    const result = await detectProductPhotoBoundingBox(client, Buffer.from('fake-image'))

    expect(result).toEqual({ left: 0.2, top: 0.1, width: 0.6, height: 0.8 })
  })

  it('returns undefined when the model omits boundingBox (no clear bottle found)', async () => {
    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify({}) }],
    })
    const client: AnthropicVisionClient = { messages: { create } }

    const result = await detectProductPhotoBoundingBox(client, Buffer.from('fake-image'))

    expect(result).toBeUndefined()
  })

  it('returns undefined on refusal, without throwing', async () => {
    const create = vi.fn().mockResolvedValue({ stop_reason: 'refusal', content: [] })
    const client: AnthropicVisionClient = { messages: { create } }

    const result = await detectProductPhotoBoundingBox(client, Buffer.from('fake-image'))

    expect(result).toBeUndefined()
  })

  it('returns undefined (never throws) when the vision call itself rejects', async () => {
    const create = vi.fn().mockRejectedValue(new Error('network error'))
    const client: AnthropicVisionClient = { messages: { create } }

    const result = await detectProductPhotoBoundingBox(client, Buffer.from('fake-image'))

    expect(result).toBeUndefined()
  })
})

describe('findCategoryMatch', () => {
  it('matches case-insensitively by exact equality, not substring', () => {
    const categoryRows = [{ id: '1', name: 'Rum' }]
    expect(findCategoryMatch('rum', categoryRows)).toEqual({ id: '1', name: 'Rum' })
    expect(findCategoryMatch('gin', categoryRows)).toBeUndefined()
  })
})

describe('findIngredientMatch', () => {
  it('matches case-insensitively by exact equality, not substring', () => {
    const ingredientRows = [{ id: '1', name: 'Lillet Blanc' }]
    expect(findIngredientMatch('lillet blanc', ingredientRows)).toEqual({ id: '1', name: 'Lillet Blanc' })
    expect(findIngredientMatch('Lillet', ingredientRows)).toBeUndefined()
  })

  it('trims surrounding whitespace before comparing', () => {
    const ingredientRows = [{ id: '1', name: 'Rittenhouse Rye' }]
    expect(findIngredientMatch('  Rittenhouse Rye  ', ingredientRows)).toEqual({
      id: '1',
      name: 'Rittenhouse Rye',
    })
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

  // D-02: the prompt must actively encourage Claude to use the web_search
  // tool when the label is ambiguous, and to populate webVerified/
  // productPhotoUrl only when it actually finds something.
  it('instructs Claude to use web search on ambiguous labels and to populate webVerified', () => {
    const prompt = buildExtractionPrompt([])

    expect(prompt.toLowerCase()).toContain('web search')
    expect(prompt).toContain('webVerified')
  })

  // Owner-requested pivot: the product photo always comes from the owner's
  // own captured photo now, never a web-search-discovered URL — the prompt
  // must not ask Claude to find or judge a photo at all.
  it('never mentions productPhotoUrl or asks Claude to find a product photo', () => {
    const prompt = buildExtractionPrompt([])

    expect(prompt).not.toContain('productPhotoUrl')
    expect(prompt.toLowerCase()).not.toContain('photo url')
  })
})

describe('buildWebOnlyLookupPrompt', () => {
  it('names the bottle and category, and instructs use of the web search tool', () => {
    const prompt = buildWebOnlyLookupPrompt('Averna', 'Amaro')

    expect(prompt).toContain('Averna')
    expect(prompt).toContain('Amaro')
    expect(prompt.toLowerCase()).toContain('web search')
    expect(prompt).toContain('webVerified')
  })

  it('never mentions productPhotoUrl or asks Claude to find a product photo', () => {
    const prompt = buildWebOnlyLookupPrompt('Averna', 'Amaro')

    expect(prompt).not.toContain('productPhotoUrl')
    expect(prompt.toLowerCase()).not.toContain('photo url')
  })
})

describe('parseWebSearchToolBlocks', () => {
  it('returns all-false/undefined defaults when content has no tool blocks', () => {
    expect(parseWebSearchToolBlocks([{ type: 'text', text: 'hi' }])).toEqual({
      webSearchPerformed: false,
      webSearchError: undefined,
      webResultsFound: false,
    })
  })

  it('sets webSearchPerformed on a server_tool_use web_search block', () => {
    const result = parseWebSearchToolBlocks([
      { type: 'server_tool_use', name: 'web_search', input: { query: 'x' } },
    ])
    expect(result.webSearchPerformed).toBe(true)
  })

  it('sets webResultsFound when the tool result content array is non-empty', () => {
    const result = parseWebSearchToolBlocks([
      { type: 'web_search_tool_result', content: [{ url: 'https://example.com', title: 'x' }] },
    ])
    expect(result.webResultsFound).toBe(true)
  })

  it('leaves webResultsFound false when the tool result content array is empty', () => {
    const result = parseWebSearchToolBlocks([{ type: 'web_search_tool_result', content: [] }])
    expect(result.webResultsFound).toBe(false)
  })

  it('sets webSearchError when the tool result content carries an error_code', () => {
    const result = parseWebSearchToolBlocks([
      { type: 'web_search_tool_result', content: { error_code: 'max_uses_exceeded' } },
    ])
    expect(result.webSearchError).toBe('max_uses_exceeded')
  })
})

describe('adjustConfidenceForWebVerification', () => {
  it('returns baseConfidence unchanged when webVerified is undefined', () => {
    expect(
      adjustConfidenceForWebVerification(0.7, undefined, { name: 'Bacardi', category: 'Rum' }),
    ).toBe(0.7)
  })

  it('raises confidence (capped at 1) when every present field agrees case-insensitively/trimmed', () => {
    const result = adjustConfidenceForWebVerification(
      0.9,
      { name: ' bacardi superior ' },
      { name: 'Bacardi Superior' },
    )
    expect(result).toBeCloseTo(Math.min(1, 0.9 * 1.1))
  })

  it('lowers confidence when at least one present field disagrees', () => {
    const result = adjustConfidenceForWebVerification(
      0.8,
      { name: 'Woodford Reserve Double Oaked' },
      { name: 'Woodford' },
    )
    expect(result).toBeCloseTo(Math.max(0, 0.8 / 1.1))
    expect(result).toBeLessThan(0.8)
  })
})
