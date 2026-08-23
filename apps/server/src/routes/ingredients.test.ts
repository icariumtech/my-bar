import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import Fastify from 'fastify'
import { serializerCompiler, validatorCompiler } from '@fastify/type-provider-zod'
import { eq } from 'drizzle-orm'
import { createTestDb } from '../db/test-helpers.js'
import { categories, ingredients, recipeIngredients, recipes } from '../db/schema.js'
import { ingredientsRoutes } from './ingredients.js'

describe('GET /api/ingredients', () => {
  let testDb: ReturnType<typeof createTestDb>

  beforeEach(() => {
    testDb = createTestDb()
  })

  afterEach(() => {
    testDb.cleanup()
  })

  function buildTestApp() {
    const app = Fastify()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    app.register(ingredientsRoutes, { prefix: '/api/ingredients', db: testDb.db })
    return app
  }

  it('returns 200 with an empty array on an empty database', async () => {
    const app = buildTestApp()
    const res = await app.inject({ method: 'GET', url: '/api/ingredients' })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual([])
  })

  it('returns the ingredient joined to its category name, defaulting inStock true', async () => {
    const app = buildTestApp()

    const categoryId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: categoryId, name: 'Dry Gin' }).run()

    const ingredientId = crypto.randomUUID()
    testDb.db
      .insert(ingredients)
      .values({ id: ingredientId, name: 'Bombay Sapphire Gin', categoryId, note: null })
      .run()

    const res = await app.inject({ method: 'GET', url: '/api/ingredients' })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body).toHaveLength(1)
    expect(body[0]).toMatchObject({
      id: ingredientId,
      name: 'Bombay Sapphire Gin',
      categoryId,
      categoryName: 'Dry Gin',
      inStock: true,
    })
  })

  it('rejects inserting an ingredient whose category_id does not reference an existing category', () => {
    // Regression guard for 01-RESEARCH.md Pitfall 2: this fails
    // silently-passing (i.e. the insert would succeed) if the
    // `foreign_keys = ON` pragma is ever dropped from test-helpers.ts.
    expect(() => {
      testDb.db
        .insert(ingredients)
        .values({
          id: crypto.randomUUID(),
          name: 'Orphan Bottle',
          categoryId: crypto.randomUUID(), // no matching category row
          note: null,
        })
        .run()
    }).toThrow(/FOREIGN KEY constraint failed/i)
  })

  it('rejects deleting a category that still has ingredients referencing it', () => {
    // D-01/D-03: the database-level half of the "refuse" delete rule that
    // plan 01-04 surfaces to the UI as a 409.
    const categoryId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: categoryId, name: 'Dry Gin' }).run()
    testDb.db
      .insert(ingredients)
      .values({ id: crypto.randomUUID(), name: 'Bombay Sapphire Gin', categoryId, note: null })
      .run()

    expect(() => {
      testDb.db.delete(categories).where(eq(categories.id, categoryId)).run()
    }).toThrow(/FOREIGN KEY constraint failed/i)
  })
})

describe('POST /api/ingredients', () => {
  let testDb: ReturnType<typeof createTestDb>

  beforeEach(() => {
    testDb = createTestDb()
  })

  afterEach(() => {
    testDb.cleanup()
  })

  function buildTestApp() {
    const app = Fastify()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    app.register(ingredientsRoutes, { prefix: '/api/ingredients', db: testDb.db })
    return app
  }

  function seedCategory(name = 'Dry Gin') {
    const categoryId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: categoryId, name }).run()
    return categoryId
  }

  it('creates an ingredient and reads back inStock true when the request omitted stock', async () => {
    const categoryId = seedCategory()
    const app = buildTestApp()

    const res = await app.inject({
      method: 'POST',
      url: '/api/ingredients',
      payload: { name: 'Bombay Sapphire Gin', categoryId, note: '750ml' },
    })

    expect(res.statusCode).toBe(201)
    const body = res.json()
    expect(body).toMatchObject({
      name: 'Bombay Sapphire Gin',
      categoryId,
      categoryName: 'Dry Gin',
      note: '750ml',
      inStock: true,
    })
  })

  it('rejects a blank name with 400 before any database work', async () => {
    const categoryId = seedCategory()
    const app = buildTestApp()

    const res = await app.inject({
      method: 'POST',
      url: '/api/ingredients',
      payload: { name: '', categoryId },
    })

    expect(res.statusCode).toBe(400)
  })

  it('rejects a name over the 200-character bound with 400', async () => {
    const categoryId = seedCategory()
    const app = buildTestApp()

    const res = await app.inject({
      method: 'POST',
      url: '/api/ingredients',
      payload: { name: 'x'.repeat(201), categoryId },
    })

    expect(res.statusCode).toBe(400)
  })

  it('rejects an unknown categoryId with 400, not 500', async () => {
    const app = buildTestApp()

    const res = await app.inject({
      method: 'POST',
      url: '/api/ingredients',
      payload: { name: 'Bombay Sapphire Gin', categoryId: crypto.randomUUID() },
    })

    expect(res.statusCode).toBe(400)
  })

  // D-08/D-09 (Phase 8): the 5 new additive fields round-trip through
  // POST -> response body, independent of the untouched `note` field.
  it('creates an ingredient with abv/volume/tastingNotes/notes present in the response', async () => {
    const categoryId = seedCategory()
    const app = buildTestApp()

    const res = await app.inject({
      method: 'POST',
      url: '/api/ingredients',
      payload: {
        name: 'Bombay Sapphire Gin',
        categoryId,
        abv: '47%',
        volume: '750ml',
        tastingNotes: 'Juniper-forward, citrus finish',
        notes: 'Gift from Dave',
      },
    })

    expect(res.statusCode).toBe(201)
    expect(res.json()).toMatchObject({
      abv: '47%',
      volume: '750ml',
      tastingNotes: 'Juniper-forward, citrus finish',
      notes: 'Gift from Dave',
    })
  })

  it('creates an ingredient omitting the 5 new fields and returns them as null', async () => {
    const categoryId = seedCategory()
    const app = buildTestApp()

    const res = await app.inject({
      method: 'POST',
      url: '/api/ingredients',
      payload: { name: 'Bombay Sapphire Gin', categoryId },
    })

    expect(res.statusCode).toBe(201)
    expect(res.json()).toMatchObject({
      abv: null,
      volume: null,
      tastingNotes: null,
      notes: null,
      productPhoto: null,
    })
  })

  it('round-trips a productPhoto base64 string unchanged through POST -> GET', async () => {
    const categoryId = seedCategory()
    const app = buildTestApp()
    const productPhoto = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='

    const postRes = await app.inject({
      method: 'POST',
      url: '/api/ingredients',
      payload: { name: 'Bombay Sapphire Gin', categoryId, productPhoto },
    })
    expect(postRes.statusCode).toBe(201)
    expect(postRes.json()).toMatchObject({ productPhoto })

    const getRes = await app.inject({ method: 'GET', url: '/api/ingredients' })
    expect(getRes.statusCode).toBe(200)
    const [row] = getRes.json()
    expect(row).toMatchObject({ productPhoto })
  })
})

describe('PATCH /api/ingredients/:id', () => {
  let testDb: ReturnType<typeof createTestDb>

  beforeEach(() => {
    testDb = createTestDb()
  })

  afterEach(() => {
    testDb.cleanup()
  })

  function buildTestApp() {
    const app = Fastify()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    app.register(ingredientsRoutes, { prefix: '/api/ingredients', db: testDb.db })
    return app
  }

  function seedIngredient() {
    const categoryId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: categoryId, name: 'Dry Gin' }).run()

    const ingredientId = crypto.randomUUID()
    testDb.db
      .insert(ingredients)
      .values({
        id: ingredientId,
        name: 'Bombay Sapphire Gin',
        categoryId,
        note: '750ml',
      })
      .run()

    return { ingredientId, categoryId }
  }

  it('patches an ingredient name and returns 200, leaving inStock untouched', async () => {
    const { ingredientId } = seedIngredient()
    const app = buildTestApp()

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/ingredients/${ingredientId}`,
      payload: { name: 'Tanqueray' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body).toMatchObject({ id: ingredientId, name: 'Tanqueray', inStock: true })

    const [row] = testDb.db
      .select()
      .from(ingredients)
      .where(eq(ingredients.id, ingredientId))
      .all()
    expect(row?.inStock).toBe(true)
  })

  it('patches only the note, leaving name and category untouched', async () => {
    const { ingredientId, categoryId } = seedIngredient()
    const app = buildTestApp()

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/ingredients/${ingredientId}`,
      payload: { note: '1L' },
    })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({
      name: 'Bombay Sapphire Gin',
      categoryId,
      note: '1L',
    })
  })

  it('patches name and category together and returns the new joined categoryName', async () => {
    const { ingredientId } = seedIngredient()
    const newCategoryId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: newCategoryId, name: 'Vodka' }).run()
    const app = buildTestApp()

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/ingredients/${ingredientId}`,
      payload: { name: 'Grey Goose', categoryId: newCategoryId },
    })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({
      name: 'Grey Goose',
      categoryId: newCategoryId,
      categoryName: 'Vodka',
    })
  })

  it('rejects an empty body with 400', async () => {
    const { ingredientId } = seedIngredient()
    const app = buildTestApp()

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/ingredients/${ingredientId}`,
      payload: {},
    })

    expect(res.statusCode).toBe(400)
  })

  it('rejects an unknown categoryId with 400, not 500', async () => {
    const { ingredientId } = seedIngredient()
    const app = buildTestApp()

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/ingredients/${ingredientId}`,
      payload: { categoryId: crypto.randomUUID() },
    })

    expect(res.statusCode).toBe(400)
  })

  // D-08/D-09 (Phase 8): mirrors the existing "patches only the note"
  // test above, but for one of the 5 new additive fields — confirms the
  // conditional-write pattern extends correctly and doesn't clobber
  // sibling fields (including the untouched `note`).
  it('patches only tastingNotes, leaving name/category/note/abv/volume/notes unchanged', async () => {
    const { ingredientId, categoryId } = seedIngredient()
    const app = buildTestApp()

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/ingredients/${ingredientId}`,
      payload: { tastingNotes: 'oaky, vanilla' },
    })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({
      name: 'Bombay Sapphire Gin',
      categoryId,
      note: '750ml',
      tastingNotes: 'oaky, vanilla',
      abv: null,
      volume: null,
      notes: null,
    })
  })

  it('returns 404 when the id does not match any ingredient', async () => {
    const app = buildTestApp()

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/ingredients/${crypto.randomUUID()}`,
      payload: { name: 'Tanqueray' },
    })

    expect(res.statusCode).toBe(404)
  })
})

describe('PATCH /api/ingredients/:id/stock', () => {
  let testDb: ReturnType<typeof createTestDb>

  beforeEach(() => {
    testDb = createTestDb()
  })

  afterEach(() => {
    testDb.cleanup()
  })

  function buildTestApp() {
    const app = Fastify()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    app.register(ingredientsRoutes, { prefix: '/api/ingredients', db: testDb.db })
    return app
  }

  function seedIngredient() {
    const categoryId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: categoryId, name: 'Dry Gin' }).run()

    const ingredientId = crypto.randomUUID()
    testDb.db
      .insert(ingredients)
      .values({
        id: ingredientId,
        name: 'Bombay Sapphire Gin',
        categoryId,
        note: '750ml',
      })
      .run()

    return { ingredientId, categoryId }
  }

  it('toggles a seeded in-stock ingredient to false and persists it', async () => {
    const { ingredientId } = seedIngredient()
    const app = buildTestApp()

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/ingredients/${ingredientId}/stock`,
      payload: { inStock: false },
    })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ id: ingredientId, inStock: false })

    const [row] = testDb.db
      .select()
      .from(ingredients)
      .where(eq(ingredients.id, ingredientId))
      .all()
    expect(row?.inStock).toBe(false)
  })

  it('toggles it back to true and persists it', async () => {
    const { ingredientId } = seedIngredient()
    const app = buildTestApp()

    await app.inject({
      method: 'PATCH',
      url: `/api/ingredients/${ingredientId}/stock`,
      payload: { inStock: false },
    })
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/ingredients/${ingredientId}/stock`,
      payload: { inStock: true },
    })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ id: ingredientId, inStock: true })

    const [row] = testDb.db
      .select()
      .from(ingredients)
      .where(eq(ingredients.id, ingredientId))
      .all()
    expect(row?.inStock).toBe(true)
  })

  it('leaves name, categoryId and note unchanged by a stock toggle', async () => {
    const { ingredientId, categoryId } = seedIngredient()
    const app = buildTestApp()

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/ingredients/${ingredientId}/stock`,
      payload: { inStock: false },
    })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({
      name: 'Bombay Sapphire Gin',
      categoryId,
      note: '750ml',
    })
  })

  it('returns 400 when the body omits inStock', async () => {
    const { ingredientId } = seedIngredient()
    const app = buildTestApp()

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/ingredients/${ingredientId}/stock`,
      payload: {},
    })

    expect(res.statusCode).toBe(400)
  })

  it('returns 400 when inStock is a string rather than a boolean', async () => {
    const { ingredientId } = seedIngredient()
    const app = buildTestApp()

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/ingredients/${ingredientId}/stock`,
      payload: { inStock: 'false' },
    })

    expect(res.statusCode).toBe(400)
  })

  it('returns 404 when the id does not match any ingredient', async () => {
    const app = buildTestApp()

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/ingredients/${crypto.randomUUID()}/stock`,
      payload: { inStock: false },
    })

    expect(res.statusCode).toBe(404)
  })
})

describe('DELETE /api/ingredients/:id', () => {
  let testDb: ReturnType<typeof createTestDb>

  beforeEach(() => {
    testDb = createTestDb()
  })

  afterEach(() => {
    testDb.cleanup()
  })

  function buildTestApp() {
    const app = Fastify()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    app.register(ingredientsRoutes, { prefix: '/api/ingredients', db: testDb.db })
    return app
  }

  function seedIngredient() {
    const categoryId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: categoryId, name: 'Dry Gin' }).run()

    const ingredientId = crypto.randomUUID()
    testDb.db
      .insert(ingredients)
      .values({
        id: ingredientId,
        name: 'Bombay Sapphire Gin',
        categoryId,
        note: '750ml',
      })
      .run()

    return { ingredientId, categoryId }
  }

  it('deletes an existing ingredient and returns 204; a direct query finds zero rows', async () => {
    const { ingredientId } = seedIngredient()
    const app = buildTestApp()

    const res = await app.inject({ method: 'DELETE', url: `/api/ingredients/${ingredientId}` })
    expect(res.statusCode).toBe(204)

    const remaining = testDb.db
      .select()
      .from(ingredients)
      .where(eq(ingredients.id, ingredientId))
      .all()
    expect(remaining).toHaveLength(0)
  })

  it('returns 404 for an unknown ingredient id', async () => {
    const app = buildTestApp()

    const res = await app.inject({ method: 'DELETE', url: `/api/ingredients/${crypto.randomUUID()}` })
    expect(res.statusCode).toBe(404)
    expect(res.json()).toMatchObject({ error: 'Ingredient not found' })
  })

  it('returns 204 then 404 on a repeated delete — never a repeated 204', async () => {
    const { ingredientId } = seedIngredient()
    const app = buildTestApp()

    const first = await app.inject({ method: 'DELETE', url: `/api/ingredients/${ingredientId}` })
    expect(first.statusCode).toBe(204)

    const second = await app.inject({ method: 'DELETE', url: `/api/ingredients/${ingredientId}` })
    expect(second.statusCode).toBe(404)
  })

  it('MATCH-05 via HTTP: deleting an ingredient locked to a recipe line degrades that line to category-only (ingredientId null), no 409/guard', async () => {
    const { ingredientId, categoryId } = seedIngredient()

    const recipeId = crypto.randomUUID()
    const now = new Date()
    testDb.db
      .insert(recipes)
      .values({
        id: recipeId,
        name: 'Martini',
        method: JSON.stringify(['Stir']),
        glasswareId: null,
        garnish: null,
        description: null,
        createdAt: now,
        updatedAt: now,
      })
      .run()

    const recipeIngredientId = crypto.randomUUID()
    testDb.db
      .insert(recipeIngredients)
      .values({
        id: recipeIngredientId,
        recipeId,
        categoryId,
        ingredientId,
        requiresSpecific: true,
        quantity: '2',
        unit: 'oz',
        displayOrder: 0,
      })
      .run()

    const app = buildTestApp()

    const res = await app.inject({ method: 'DELETE', url: `/api/ingredients/${ingredientId}` })
    expect(res.statusCode).toBe(204)

    const [line] = testDb.db
      .select()
      .from(recipeIngredients)
      .where(eq(recipeIngredients.id, recipeIngredientId))
      .all()
    expect(line?.ingredientId).toBeNull()
  })
})
