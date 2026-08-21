import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Fastify from 'fastify'
import { serializerCompiler, validatorCompiler } from '@fastify/type-provider-zod'
import { createTestDb } from '../db/test-helpers.js'
import { categories } from '../db/schema.js'
import { bottlesRoutes, findCategoryMatch } from './bottles.js'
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
})

describe('findCategoryMatch', () => {
  it('matches case-insensitively by exact equality, not substring', () => {
    const categoryRows = [{ id: '1', name: 'Rum' }]
    expect(findCategoryMatch('rum', categoryRows)).toEqual({ id: '1', name: 'Rum' })
    expect(findCategoryMatch('gin', categoryRows)).toBeUndefined()
  })
})
