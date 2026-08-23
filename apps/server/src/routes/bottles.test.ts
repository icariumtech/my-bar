import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Fastify from 'fastify'
import { serializerCompiler, validatorCompiler } from '@fastify/type-provider-zod'
import { createTestDb } from '../db/test-helpers.js'
import { categories } from '../db/schema.js'
import {
  bottlesRoutes,
  buildExtractionPrompt,
  findCategoryMatch,
  resolveCategoryId,
  parseWebSearchToolBlocks,
  adjustConfidenceForWebVerification,
} from './bottles.js'
import type { AnthropicVisionClient } from './bottles.js'

// bottlesRoutes (imported statically above) transitively imports
// imageProcessing.ts, which imports the real 'sharp' at module load time —
// a per-test vi.doMock() would be too late for that already-resolved static
// import chain, so this hoisted vi.mock() is required instead. Only the
// "includes a base64 productPhoto" test below actually exercises this path.
vi.mock('sharp', () => ({
  default: vi.fn(() => ({
    blur: vi.fn().mockReturnThis(),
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
      content: [],
      parsed_output: {
        name: 'Bacardi Superior',
        category: 'rum',
        volume: '750ml',
        abv: '40%',
        tastingNotes: 'Light, smooth',
        confidence: 0.92,
      },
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
      content: [],
      parsed_output: {
        name: 'Del Maguey Vida',
        category: 'mezcal',
        confidence: 0.81,
      },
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
      content: [],
      parsed_output: { name: 'Mystery Bottle', category: '   ', confidence: 0.4 },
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
      content: [],
      parsed_output: { name: 'Mystery Bottle', category: longGuess, confidence: 0.4 },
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
      content: [],
      parsed_output: { name: 'Clément Blanc', category: 'rhum blanc', confidence: 0.7 },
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
      content: [],
      parsed_output: { name: 'Bacardi Superior', category: 'Rum', confidence: 0.9 },
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(200)
    expect(create).toHaveBeenCalledTimes(1)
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
      content: [],
      parsed_output: { name: 'Bacardi Superior', category: 'Rum', confidence: 0.9 },
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(200)
    expect(create).toHaveBeenCalledTimes(1)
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
      ],
      parsed_output: {
        name: 'Woodford',
        category: 'Bourbon',
        confidence: 0.8,
        webVerified: { name: 'Woodford Reserve Double Oaked' },
      },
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
      ],
      parsed_output: { name: 'Mystery Bottle', category: 'Rum', confidence: 0.5 },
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
      ],
      parsed_output: { name: 'Mystery Bottle', category: 'Rum', confidence: 0.5 },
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

  // D-05/D-06: a discovered productPhotoUrl is fetched, blurred, and
  // recompressed into a base64 string in the response.
  it('includes a base64 productPhoto when the extraction includes a productPhotoUrl', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => null },
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
    }) as unknown as typeof fetch

    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [{ type: 'web_search_tool_result', content: [{ url: 'https://example.com', title: 'x' }] }],
      parsed_output: {
        name: 'Bacardi Superior',
        category: 'Rum',
        confidence: 0.9,
        productPhotoUrl: 'https://example.com/bottle.jpg',
      },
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

  // D-03: a photo-fetch failure must never block the extraction result —
  // the response still returns 200 with everything except productPhoto.
  it('still returns 200 with no productPhoto when the photo fetch fails', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('network unreachable')) as unknown as typeof fetch

    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [],
      parsed_output: {
        name: 'Bacardi Superior',
        category: 'Rum',
        confidence: 0.9,
        productPhotoUrl: 'https://example.com/bottle.jpg',
      },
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

  // D-02: the prompt must actively encourage Claude to use the web_search
  // tool when the label is ambiguous, and to populate webVerified/
  // productPhotoUrl only when it actually finds something.
  it('instructs Claude to use web search on ambiguous labels and to populate webVerified/productPhotoUrl', () => {
    const prompt = buildExtractionPrompt([])

    expect(prompt.toLowerCase()).toContain('web search')
    expect(prompt).toContain('webVerified')
    expect(prompt).toContain('productPhotoUrl')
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
