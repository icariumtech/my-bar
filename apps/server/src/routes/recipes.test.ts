import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Fastify from 'fastify'
import { serializerCompiler, validatorCompiler } from '@fastify/type-provider-zod'
import { eq } from 'drizzle-orm'
import { resolve4, resolve6 } from 'node:dns/promises'
import { extractRecipeFromPhotoInput, extractRecipeFromTextInput } from '@my-bar/shared'
import { createTestDb } from '../db/test-helpers.js'
import { categories, glassware, ingredients, recipeIngredients, recipeTags, tags } from '../db/schema.js'
import { recipesRoutes, buildRecipeExtractionPrompt, isBaseSpiritTerm } from './recipes.js'
import type { AnthropicVisionClient } from './bottles.js'

// ssrfValidation.ts's resolveHostIsPrivate() resolves the extraction
// target's hostname via node:dns/promises before ever fetching it — mocked
// here (module-level, hoisted by vitest) so the extract-from-url tests below
// never perform a real DNS lookup. Configured per-test in beforeEach.
vi.mock('node:dns/promises', () => ({
  resolve4: vi.fn(),
  resolve6: vi.fn(),
}))

describe('buildRecipeExtractionPrompt', () => {
  it('instructs Claude to set ingredientName for every line except a bare base-spirit/category term', () => {
    const prompt = buildRecipeExtractionPrompt([])

    expect(prompt).toContain('ingredientName')
    expect(prompt).toContain('Bourbon')
    expect(prompt).toContain('Rye')
  })

  it('no longer cites Simple Syrup or Lemon Juice as exempt/generic examples anywhere (quick 260827-p93)', () => {
    const prompt = buildRecipeExtractionPrompt([])

    expect(prompt).not.toContain('Simple Syrup')
    expect(prompt).not.toContain('Lemon Juice')
  })

  it('lists tsp, tbsp, top as allowed units and ties "top" to quantity "1"', () => {
    const prompt = buildRecipeExtractionPrompt([])

    expect(prompt).toContain('tsp')
    expect(prompt).toContain('tbsp')
    expect(prompt).toContain('top')
    expect(prompt).toContain('quantity exactly "1"')
  })

  it('clarifies that using unit "top" is not by itself a reason to lower confidence (quick 260827-v2f)', () => {
    const prompt = buildRecipeExtractionPrompt([])

    expect(prompt).toContain(
      'Using unit "top" is not by itself a reason to lower an ingredient\'s confidence score'
    )
    expect(prompt).toContain('reflect how certain you are about WHICH ingredient is named')
    expect(prompt).toContain('not whether the line has a discrete measured quantity')
  })
})

describe('isBaseSpiritTerm', () => {
  it('matches bare base-spirit terms case-insensitively and trimmed', () => {
    expect(isBaseSpiritTerm('Bourbon')).toBe(true)
    expect(isBaseSpiritTerm('  rye  ')).toBe(true)
    expect(isBaseSpiritTerm('GIN')).toBe(true)
  })

  it('no longer treats Simple Syrup or Lemon Juice as exempt (quick 260827-p93)', () => {
    expect(isBaseSpiritTerm('Simple Syrup')).toBe(false)
    expect(isBaseSpiritTerm('Lemon Juice')).toBe(false)
  })
})

describe('GET /api/recipes', () => {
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
    app.register(recipesRoutes, { prefix: '/api/recipes', db: testDb.db })
    return app
  }

  it('returns 200 with an empty array on an empty database', async () => {
    const app = buildTestApp()
    const res = await app.inject({ method: 'GET', url: '/api/recipes' })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual([])
  })

  it('every recipe in the list response carries its own correct tags/description', async () => {
    const categoryId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: categoryId, name: 'Dry Gin' }).run()
    testDb.db
      .insert(ingredients)
      .values({ id: crypto.randomUUID(), name: 'Bottle', categoryId, note: null, inStock: true })
      .run()
    const spiritTagId = crypto.randomUUID()
    testDb.db.insert(tags).values({ id: spiritTagId, name: 'Gin', group: 'spirit' }).run()
    const app = buildTestApp()

    await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'Tagged Recipe',
        ingredients: [{ categoryId, quantity: '2', unit: 'oz' }],
        method: ['Stir'],
        description: 'A tagged one.',
        tagIds: [spiritTagId],
      },
    })
    await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'Untagged Recipe',
        ingredients: [{ categoryId, quantity: '2', unit: 'oz' }],
        method: ['Stir'],
      },
    })

    const res = await app.inject({ method: 'GET', url: '/api/recipes' })
    expect(res.statusCode).toBe(200)
    const body = res.json() as Array<{ name: string; tags: unknown[]; description: string | null }>
    const taggedRecipe = body.find((r) => r.name === 'Tagged Recipe')
    const untaggedRecipe = body.find((r) => r.name === 'Untagged Recipe')
    expect(taggedRecipe?.tags).toEqual([{ id: spiritTagId, name: 'Gin', group: 'spirit' }])
    expect(taggedRecipe?.description).toBe('A tagged one.')
    expect(untaggedRecipe?.tags).toEqual([])
    expect(untaggedRecipe?.description).toBeNull()
  })
})

// D-39/03-04's useRecipeDetail dependency: the Patron detail view fetches
// its recipe independently by id, never from a static grid-row snapshot —
// this endpoint is what makes that possible, and what 03-05's socket
// invalidation of ['recipes', recipeId] has something to re-fetch.
describe('GET /api/recipes/:id', () => {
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
    app.register(recipesRoutes, { prefix: '/api/recipes', db: testDb.db })
    return app
  }

  it('returns the single recipe with its tags/description, matching the list-response shape', async () => {
    const categoryId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: categoryId, name: 'Dry Gin' }).run()
    testDb.db
      .insert(ingredients)
      .values({ id: crypto.randomUUID(), name: 'Bottle', categoryId, note: null, inStock: true })
      .run()
    const tagId = crypto.randomUUID()
    testDb.db.insert(tags).values({ id: tagId, name: 'Gin', group: 'spirit' }).run()
    const app = buildTestApp()

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'Martini',
        ingredients: [{ categoryId, quantity: '2', unit: 'oz' }],
        method: ['Stir'],
        description: 'Classic.',
        tagIds: [tagId],
      },
    })
    const created = createRes.json()

    const res = await app.inject({ method: 'GET', url: `/api/recipes/${created.id}` })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.id).toBe(created.id)
    expect(body.name).toBe('Martini')
    expect(body.description).toBe('Classic.')
    expect(body.tags).toEqual([{ id: tagId, name: 'Gin', group: 'spirit' }])
  })

  it('returns 404 for an unknown recipe id', async () => {
    const app = buildTestApp()

    const res = await app.inject({ method: 'GET', url: `/api/recipes/${crypto.randomUUID()}` })

    expect(res.statusCode).toBe(404)
  })
})

describe('POST /api/recipes', () => {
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
    app.register(recipesRoutes, { prefix: '/api/recipes', db: testDb.db })
    return app
  }

  function seedCategory(name: string) {
    const categoryId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: categoryId, name }).run()
    return categoryId
  }

  function seedGlassware(name = 'Coupe') {
    const glasswareId = crypto.randomUUID()
    testDb.db.insert(glassware).values({ id: glasswareId, name }).run()
    return glasswareId
  }

  function seedIngredient(categoryId: string, inStock = true, name = 'Bottle') {
    const ingredientId = crypto.randomUUID()
    testDb.db
      .insert(ingredients)
      .values({ id: ingredientId, name, categoryId, note: null, inStock })
      .run()
    return ingredientId
  }

  function seedTag(name: string, group: 'spirit' | 'type' | 'season' | 'flavor') {
    const id = crypto.randomUUID()
    testDb.db.insert(tags).values({ id, name, group }).run()
    return id
  }

  it('creates a recipe with tagIds — persists recipeTags rows; response tags sorted by TAG_GROUP_ORDER regardless of submission order', async () => {
    const categoryId = seedCategory('Dry Gin')
    seedIngredient(categoryId)
    const flavorTagId = seedTag('Sweet', 'flavor')
    const spiritTagId = seedTag('Gin', 'spirit')
    const app = buildTestApp()

    // Submit flavor before spirit — response must still come back spirit
    // before flavor (TAG_GROUP_ORDER), never submission order.
    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'Tagged',
        ingredients: [{ categoryId, quantity: '2', unit: 'oz' }],
        method: ['Stir'],
        tagIds: [flavorTagId, spiritTagId],
      },
    })

    expect(res.statusCode).toBe(201)
    const body = res.json()
    expect(body.tags).toEqual([
      { id: spiritTagId, name: 'Gin', group: 'spirit' },
      { id: flavorTagId, name: 'Sweet', group: 'flavor' },
    ])

    const persisted = testDb.db
      .select()
      .from(recipeTags)
      .where(eq(recipeTags.recipeId, body.id))
      .all()
    expect(persisted).toHaveLength(2)
  })

  it('creates a recipe with a description — persists and returns verbatim; omitting returns null, not undefined or empty string', async () => {
    const categoryId = seedCategory('Dry Gin')
    seedIngredient(categoryId)
    const app = buildTestApp()

    const withDescription = await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'Has Description',
        ingredients: [{ categoryId, quantity: '2', unit: 'oz' }],
        method: ['Stir'],
        description: 'A smooth classic.',
      },
    })
    expect(withDescription.statusCode).toBe(201)
    expect(withDescription.json().description).toBe('A smooth classic.')

    const withoutDescription = await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'No Description',
        ingredients: [{ categoryId, quantity: '2', unit: 'oz' }],
        method: ['Stir'],
      },
    })
    expect(withoutDescription.statusCode).toBe(201)
    expect(withoutDescription.json().description).toBeNull()
  })

  it('rejects an unknown tagId (well-formed uuid, no matching row) with 400, not 500', async () => {
    const categoryId = seedCategory('Dry Gin')
    seedIngredient(categoryId)
    const app = buildTestApp()

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'Ghost Tag',
        ingredients: [{ categoryId, quantity: '2', unit: 'oz' }],
        method: ['Stir'],
        tagIds: [crypto.randomUUID()],
      },
    })

    expect(res.statusCode).toBe(400)
  })

  it('de-duplicates a repeated tagId instead of crashing with a raw 500 (recipe_tags UNIQUE constraint)', async () => {
    const categoryId = seedCategory('Dry Gin')
    seedIngredient(categoryId)
    const tagId = crypto.randomUUID()
    testDb.db.insert(tags).values({ id: tagId, name: 'Gin', group: 'spirit' }).run()
    const app = buildTestApp()

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'Duplicate Tag',
        ingredients: [{ categoryId, quantity: '2', unit: 'oz' }],
        method: ['Stir'],
        tagIds: [tagId, tagId],
      },
    })

    expect(res.statusCode).toBe(201)
    expect(res.json().tags).toEqual([{ id: tagId, name: 'Gin', group: 'spirit' }])
  })

  it('omitting tagIds entirely creates a recipe with tags: []', async () => {
    const categoryId = seedCategory('Dry Gin')
    seedIngredient(categoryId)
    const app = buildTestApp()

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'No Tags',
        ingredients: [{ categoryId, quantity: '2', unit: 'oz' }],
        method: ['Stir'],
      },
    })

    expect(res.statusCode).toBe(201)
    expect(res.json().tags).toEqual([])
  })

  it('creates a recipe with ingredients, method, glassware, and garnish; reports makeable true', async () => {
    const ginCategoryId = seedCategory('Dry Gin')
    const vermouthCategoryId = seedCategory('Dry Vermouth')
    seedIngredient(ginCategoryId, true, 'Bombay Sapphire')
    seedIngredient(vermouthCategoryId, true, 'Dolin Dry')
    const glasswareId = seedGlassware('Coupe')
    const app = buildTestApp()

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'Martini',
        ingredients: [
          { categoryId: ginCategoryId, quantity: '2', unit: 'oz' },
          { categoryId: vermouthCategoryId, quantity: '0.5', unit: 'oz' },
        ],
        method: ['Stir with ice', 'Strain into a chilled glass'],
        glasswareId,
        garnish: 'Lemon twist',
      },
    })

    expect(res.statusCode).toBe(201)
    const body = res.json()
    expect(body).toMatchObject({
      name: 'Martini',
      method: ['Stir with ice', 'Strain into a chilled glass'],
      glasswareId,
      glasswareName: 'Coupe',
      garnish: 'Lemon twist',
      overallStatus: 'green',
      missingCategoryIds: [],
      missingCategoryNames: [],
    })
    expect(body.ingredients).toHaveLength(2)
    expect(body.ingredients[0]).toMatchObject({
      categoryId: ginCategoryId,
      categoryName: 'Dry Gin',
      quantity: '2',
      unit: 'oz',
      displayOrder: 0,
    })
    expect(body.ingredients[1]).toMatchObject({
      categoryId: vermouthCategoryId,
      categoryName: 'Dry Vermouth',
      quantity: '0.5',
      unit: 'oz',
      displayOrder: 1,
    })
  })

  it('creates a recipe without glassware or garnish — both null in the response', async () => {
    const categoryId = seedCategory('Dry Gin')
    seedIngredient(categoryId)
    const app = buildTestApp()

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'No Glass',
        ingredients: [{ categoryId, quantity: '2', unit: 'oz' }],
        method: ['Shake'],
      },
    })

    expect(res.statusCode).toBe(201)
    const body = res.json()
    expect(body.glasswareId).toBeNull()
    expect(body.glasswareName).toBeNull()
    expect(body.garnish).toBeNull()
  })

  it('reflects a red overallStatus with missing category ids/names once a required category has zero in-stock ingredients', async () => {
    const ginCategoryId = seedCategory('Dry Gin')
    const vermouthCategoryId = seedCategory('Dry Vermouth')
    const ginIngredientId = crypto.randomUUID()
    testDb.db
      .insert(ingredients)
      .values({
        id: ginIngredientId,
        name: 'Bombay Sapphire',
        categoryId: ginCategoryId,
        note: null,
        inStock: true,
      })
      .run()
    seedIngredient(vermouthCategoryId, true, 'Dolin Dry')
    const app = buildTestApp()

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'Martini',
        ingredients: [
          { categoryId: ginCategoryId, quantity: '2', unit: 'oz' },
          { categoryId: vermouthCategoryId, quantity: '0.5', unit: 'oz' },
        ],
        method: ['Stir with ice'],
      },
    })
    expect(createRes.statusCode).toBe(201)
    expect(createRes.json().overallStatus).toBe('green')

    // Toggle the gin ingredient out of stock
    testDb.db.update(ingredients).set({ inStock: false }).where(eq(ingredients.id, ginIngredientId)).run()

    const getRes = await app.inject({ method: 'GET', url: '/api/recipes' })
    expect(getRes.statusCode).toBe(200)
    const [recipeBody] = getRes.json()
    expect(recipeBody.overallStatus).toBe('red')
    expect(recipeBody.missingCategoryIds).toEqual([ginCategoryId])
    expect(recipeBody.missingCategoryNames).toEqual(['Dry Gin'])
  })

  it('MATCH-05: creates a recipe with a category-only line and a locked-specific line; GET readback returns per-line tri-state status', async () => {
    const ginCategoryId = seedCategory('Dry Gin')
    seedIngredient(ginCategoryId, true, 'Bombay Sapphire')
    const citrusCategoryId = seedCategory('Citrus')
    const lemonId = seedIngredient(citrusCategoryId, false, 'Lemon Juice')
    seedIngredient(citrusCategoryId, true, 'Lime Juice')
    const app = buildTestApp()

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'Gin Sour',
        ingredients: [
          { categoryId: ginCategoryId, quantity: '2', unit: 'oz' },
          {
            categoryId: citrusCategoryId,
            ingredientId: lemonId,
            requiresSpecific: true,
            quantity: '1',
            unit: 'oz',
          },
        ],
        method: ['Shake', 'Strain'],
      },
    })

    expect(createRes.statusCode).toBe(201)
    const created = createRes.json()
    expect(created.overallStatus).toBe('yellow')
    expect(created.ingredients[0]).toMatchObject({
      categoryId: ginCategoryId,
      ingredientId: null,
      ingredientName: null,
      status: 'green',
      alternativeIngredientName: null,
    })
    expect(created.ingredients[1]).toMatchObject({
      categoryId: citrusCategoryId,
      ingredientId: lemonId,
      ingredientName: 'Lemon Juice',
      requiresSpecific: true,
      status: 'yellow',
      alternativeIngredientName: 'Lime Juice',
    })

    const getRes = await app.inject({ method: 'GET', url: '/api/recipes' })
    const [recipeBody] = getRes.json()
    expect(recipeBody.overallStatus).toBe('yellow')
    expect(recipeBody.ingredients[1].status).toBe('yellow')
  })

  it('MATCH-05: deleting an ingredient locked to a recipe line degrades that line to category-only on the next GET (onDelete set null)', async () => {
    const citrusCategoryId = seedCategory('Citrus')
    const lemonId = seedIngredient(citrusCategoryId, true, 'Lemon Juice')
    seedIngredient(citrusCategoryId, true, 'Lime Juice')
    const app = buildTestApp()

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'Whiskey Sour',
        ingredients: [
          {
            categoryId: citrusCategoryId,
            ingredientId: lemonId,
            requiresSpecific: true,
            quantity: '1',
            unit: 'oz',
          },
        ],
        method: ['Shake'],
      },
    })
    const created = createRes.json()
    expect(created.ingredients[0].ingredientId).toBe(lemonId)

    testDb.db.delete(ingredients).where(eq(ingredients.id, lemonId)).run()

    const getRes = await app.inject({ method: 'GET', url: '/api/recipes' })
    const [recipeBody] = getRes.json()
    expect(recipeBody.ingredients[0].ingredientId).toBeNull()
    expect(recipeBody.ingredients[0].status).toBe('green')
  })

  it('rejects an ingredient line with an unknown ingredientId with 400, not 500', async () => {
    const categoryId = seedCategory('Dry Gin')
    const app = buildTestApp()

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'Ghost Ingredient',
        ingredients: [
          { categoryId, ingredientId: crypto.randomUUID(), requiresSpecific: true, quantity: '2', unit: 'oz' },
        ],
        method: ['Step 1'],
      },
    })

    expect(res.statusCode).toBe(400)
  })

  it('rejects an empty ingredients array with 400', async () => {
    const app = buildTestApp()

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'Empty',
        ingredients: [],
        method: ['Step 1'],
      },
    })

    expect(res.statusCode).toBe(400)
  })

  it('rejects an empty method array with 400', async () => {
    const categoryId = seedCategory('Dry Gin')
    const app = buildTestApp()

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'No Method',
        ingredients: [{ categoryId, quantity: '2', unit: 'oz' }],
        method: [],
      },
    })

    expect(res.statusCode).toBe(400)
  })

  it('rejects an ingredient line with an unknown categoryId with 400, not 500', async () => {
    const app = buildTestApp()

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'Ghost Category',
        ingredients: [{ categoryId: crypto.randomUUID(), quantity: '2', unit: 'oz' }],
        method: ['Step 1'],
      },
    })

    expect(res.statusCode).toBe(400)
  })

  it('rejects an unknown glasswareId with 400, not 500', async () => {
    const categoryId = seedCategory('Dry Gin')
    const app = buildTestApp()

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'Ghost Glass',
        ingredients: [{ categoryId, quantity: '2', unit: 'oz' }],
        method: ['Step 1'],
        glasswareId: crypto.randomUUID(),
      },
    })

    expect(res.statusCode).toBe(400)
  })

  it('preserves method step order and ingredient displayOrder exactly on immediate GET readback', async () => {
    const categoryA = seedCategory('Category A')
    const categoryB = seedCategory('Category B')
    const categoryC = seedCategory('Category C')
    const app = buildTestApp()

    await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'Order Test',
        ingredients: [
          { categoryId: categoryC, quantity: '1', unit: 'part' },
          { categoryId: categoryA, quantity: '2', unit: 'part' },
          { categoryId: categoryB, quantity: '3', unit: 'part' },
        ],
        method: ['Third', 'First', 'Second'],
      },
    })

    const getRes = await app.inject({ method: 'GET', url: '/api/recipes' })
    const [recipeBody] = getRes.json()

    expect(recipeBody.method).toEqual(['Third', 'First', 'Second'])
    expect(recipeBody.ingredients.map((i: { categoryId: string }) => i.categoryId)).toEqual([
      categoryC,
      categoryA,
      categoryB,
    ])
    expect(recipeBody.ingredients.map((i: { displayOrder: number }) => i.displayOrder)).toEqual([0, 1, 2])
  })

  it('allows two recipes with identical name and ingredients to both be created (no uniqueness constraint)', async () => {
    const categoryId = seedCategory('Dry Gin')
    const app = buildTestApp()

    const payload = {
      name: 'Duplicate Recipe',
      ingredients: [{ categoryId, quantity: '2', unit: 'oz' }],
      method: ['Stir'],
    }

    const res1 = await app.inject({ method: 'POST', url: '/api/recipes', payload })
    const res2 = await app.inject({ method: 'POST', url: '/api/recipes', payload })

    expect(res1.statusCode).toBe(201)
    expect(res2.statusCode).toBe(201)
    expect(res1.json().id).not.toBe(res2.json().id)

    const getRes = await app.inject({ method: 'GET', url: '/api/recipes' })
    const body = getRes.json()
    expect(body).toHaveLength(2)
  })
})

describe('PATCH /api/recipes/:id', () => {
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
    app.register(recipesRoutes, { prefix: '/api/recipes', db: testDb.db })
    return app
  }

  function seedCategory(name: string) {
    const categoryId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: categoryId, name }).run()
    return categoryId
  }

  function seedIngredient(categoryId: string, inStock = true, name = 'Bottle') {
    testDb.db
      .insert(ingredients)
      .values({ id: crypto.randomUUID(), name, categoryId, note: null, inStock })
      .run()
  }

  function seedTag(name: string, group: 'spirit' | 'type' | 'season' | 'flavor') {
    const id = crypto.randomUUID()
    testDb.db.insert(tags).values({ id, name, group }).run()
    return id
  }

  async function createRecipe(app: ReturnType<typeof Fastify>) {
    const categoryId = seedCategory('Dry Gin')
    seedIngredient(categoryId)
    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'Martini',
        ingredients: [{ categoryId, quantity: '2', unit: 'oz' }],
        method: ['Stir'],
      },
    })
    return res.json()
  }

  it('replaces the tag set atomically — old recipeTags rows gone, new set present, verified by direct query and PATCH response', async () => {
    const app = buildTestApp()
    const created = await createRecipe(app)
    const oldTagId = seedTag('Whiskey', 'spirit')
    await app.inject({
      method: 'PATCH',
      url: `/api/recipes/${created.id}`,
      payload: { tagIds: [oldTagId] },
    })

    const newTagId = seedTag('Classics', 'type')
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/recipes/${created.id}`,
      payload: { tagIds: [newTagId] },
    })

    expect(res.statusCode).toBe(200)
    expect(res.json().tags).toEqual([{ id: newTagId, name: 'Classics', group: 'type' }])

    const persisted = testDb.db
      .select()
      .from(recipeTags)
      .where(eq(recipeTags.recipeId, created.id))
      .all()
    expect(persisted).toHaveLength(1)
    expect(persisted[0].tagId).toBe(newTagId)
  })

  it('PATCH de-duplicates a repeated tagId instead of crashing with a raw 500', async () => {
    const app = buildTestApp()
    const created = await createRecipe(app)
    const tagId = seedTag('Whiskey', 'spirit')

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/recipes/${created.id}`,
      payload: { tagIds: [tagId, tagId] },
    })

    expect(res.statusCode).toBe(200)
    expect(res.json().tags).toEqual([{ id: tagId, name: 'Whiskey', group: 'spirit' }])
  })

  it('omitting tagIds from a patch body leaves the existing tag set untouched', async () => {
    const app = buildTestApp()
    const created = await createRecipe(app)
    const tagId = seedTag('Whiskey', 'spirit')
    await app.inject({
      method: 'PATCH',
      url: `/api/recipes/${created.id}`,
      payload: { tagIds: [tagId] },
    })

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/recipes/${created.id}`,
      payload: { name: 'Renamed' },
    })

    expect(res.statusCode).toBe(200)
    expect(res.json().tags).toEqual([{ id: tagId, name: 'Whiskey', group: 'spirit' }])
  })

  it('updates description on PATCH; omitting it leaves the existing value untouched', async () => {
    const app = buildTestApp()
    const created = await createRecipe(app)

    const withDescription = await app.inject({
      method: 'PATCH',
      url: `/api/recipes/${created.id}`,
      payload: { description: 'Updated story.' },
    })
    expect(withDescription.statusCode).toBe(200)
    expect(withDescription.json().description).toBe('Updated story.')

    const untouched = await app.inject({
      method: 'PATCH',
      url: `/api/recipes/${created.id}`,
      payload: { name: 'Renamed Again' },
    })
    expect(untouched.statusCode).toBe(200)
    expect(untouched.json().description).toBe('Updated story.')
  })

  it('updates only the name field, leaving ingredients/method/glassware/garnish untouched', async () => {
    const app = buildTestApp()
    const created = await createRecipe(app)

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/recipes/${created.id}`,
      payload: { name: 'New Name' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.name).toBe('New Name')
    expect(body.ingredients).toEqual(created.ingredients)
    expect(body.method).toEqual(created.method)
    expect(body.glasswareId).toEqual(created.glasswareId)
    expect(body.garnish).toEqual(created.garnish)
  })

  it('replaces the ingredients array atomically — prior rows gone, new set present with fresh displayOrder, makeable reflects the NEW set', async () => {
    const app = buildTestApp()
    const created = await createRecipe(app)

    // A category with zero in-stock ingredients — the replaced recipe
    // should read as not-makeable against the NEW set, not the old
    // (makeable) one.
    const newCategoryId = seedCategory('Dry Vermouth')

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/recipes/${created.id}`,
      payload: { ingredients: [{ categoryId: newCategoryId, quantity: '1', unit: 'oz' }] },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.ingredients).toHaveLength(1)
    expect(body.ingredients[0]).toMatchObject({ categoryId: newCategoryId, displayOrder: 0 })
    expect(body.overallStatus).toBe('red')
    expect(body.missingCategoryIds).toEqual([newCategoryId])
    expect(body.missingCategoryNames).toEqual(['Dry Vermouth'])

    const remaining = testDb.db
      .select()
      .from(recipeIngredients)
      .where(eq(recipeIngredients.recipeId, created.id))
      .all()
    expect(remaining).toHaveLength(1)
    expect(remaining[0].categoryId).toBe(newCategoryId)
  })

  it('replaces the method array in the submitted order', async () => {
    const app = buildTestApp()
    const created = await createRecipe(app)

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/recipes/${created.id}`,
      payload: { method: ['New step 1', 'New step 2'] },
    })

    expect(res.statusCode).toBe(200)
    expect(res.json().method).toEqual(['New step 1', 'New step 2'])
  })

  it('rejects an empty patch body with 400', async () => {
    const app = buildTestApp()
    const created = await createRecipe(app)

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/recipes/${created.id}`,
      payload: {},
    })

    expect(res.statusCode).toBe(400)
  })

  it('returns 404 for an unknown recipe id', async () => {
    const app = buildTestApp()

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/recipes/${crypto.randomUUID()}`,
      payload: { name: 'Ghost' },
    })

    expect(res.statusCode).toBe(404)
  })

  it('rejects an ingredients array containing an unknown categoryId with 400, not 500', async () => {
    const app = buildTestApp()
    const created = await createRecipe(app)

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/recipes/${created.id}`,
      payload: { ingredients: [{ categoryId: crypto.randomUUID(), quantity: '1', unit: 'oz' }] },
    })

    expect(res.statusCode).toBe(400)
  })
})

describe('DELETE /api/recipes/:id', () => {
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
    app.register(recipesRoutes, { prefix: '/api/recipes', db: testDb.db })
    return app
  }

  function seedCategory(name: string) {
    const categoryId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: categoryId, name }).run()
    return categoryId
  }

  function seedIngredient(categoryId: string, inStock = true, name = 'Bottle') {
    testDb.db
      .insert(ingredients)
      .values({ id: crypto.randomUUID(), name, categoryId, note: null, inStock })
      .run()
  }

  async function createRecipe(app: ReturnType<typeof Fastify>) {
    const categoryId = seedCategory('Dry Gin')
    seedIngredient(categoryId)
    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes',
      payload: {
        name: 'Martini',
        ingredients: [{ categoryId, quantity: '2', unit: 'oz' }],
        method: ['Stir'],
      },
    })
    return res.json()
  }

  it('deletes an existing recipe and returns 204; cascade to recipe_ingredients verified by direct query', async () => {
    const app = buildTestApp()
    const created = await createRecipe(app)

    const res = await app.inject({ method: 'DELETE', url: `/api/recipes/${created.id}` })
    expect(res.statusCode).toBe(204)

    const remaining = testDb.db
      .select()
      .from(recipeIngredients)
      .where(eq(recipeIngredients.recipeId, created.id))
      .all()
    expect(remaining).toHaveLength(0)

    const list = await app.inject({ method: 'GET', url: '/api/recipes' })
    expect(list.json()).toEqual([])
  })

  it('returns 404 for an unknown recipe id', async () => {
    const app = buildTestApp()

    const res = await app.inject({ method: 'DELETE', url: `/api/recipes/${crypto.randomUUID()}` })
    expect(res.statusCode).toBe(404)
  })

  it('returns 204 then 404 on a repeated delete — never a repeated 204', async () => {
    const app = buildTestApp()
    const created = await createRecipe(app)

    const first = await app.inject({ method: 'DELETE', url: `/api/recipes/${created.id}` })
    expect(first.statusCode).toBe(204)

    const second = await app.inject({ method: 'DELETE', url: `/api/recipes/${created.id}` })
    expect(second.statusCode).toBe(404)
  })
})

// RECIPE-AI-02: the phase's tracer slice — SSRF-safe fetch -> HTML-to-text
// -> Claude structured extraction -> mapExtractionToPrefill(), proven
// end-to-end with a mocked global fetch (public HTML fixture) and a mocked
// Anthropic client (mirrors bottles.test.ts's `{ messages: { create } }`
// injection pattern), before any frontend work depends on the response
// shape (07-01-PLAN.md).
describe('POST /api/recipes/extract-from-url', () => {
  let testDb: ReturnType<typeof createTestDb>

  const RECIPE_HTML = `
    <html>
      <head><title>Margarita Recipe</title></head>
      <body>
        <nav><a href="/">Home</a><a href="/about">About</a></nav>
        <article>
          <h1>Margarita</h1>
          <p>
            A classic margarita is a bright, balanced cocktail of tequila, lime
            juice, and orange liqueur, shaken hard with ice and strained into a
            salt-rimmed glass. It has been a staple of the American bar scene
            for decades and remains one of the most requested tequila cocktails
            anywhere.
          </p>
          <p>Ingredients: 2 oz tequila, 1 oz fresh lime juice, 0.5 oz triple sec.</p>
          <p>Shake all ingredients vigorously with ice, then strain into a chilled, salt-rimmed glass.</p>
        </article>
      </body>
    </html>
  `

  beforeEach(() => {
    testDb = createTestDb()
    vi.mocked(resolve4).mockResolvedValue(['93.184.216.34'])
    vi.mocked(resolve6).mockRejectedValue(new Error('no AAAA record'))
  })

  afterEach(() => {
    testDb.cleanup()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  function buildTestApp(anthropicClient: AnthropicVisionClient) {
    const app = Fastify()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    app.register(recipesRoutes, { prefix: '/api/recipes', db: testDb.db, anthropicClient })
    return app
  }

  function seedCategory(name: string) {
    const id = crypto.randomUUID()
    testDb.db.insert(categories).values({ id, name }).run()
    return id
  }

  function stubPublicHtmlFetch(html: string) {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(html, { status: 200, headers: { 'content-type': 'text/html' } })),
    )
  }

  it('returns 200 with a recipeExtractionResponse-shaped body for a mocked happy-path URL + Claude response', async () => {
    const tequilaId = seedCategory('Tequila')
    stubPublicHtmlFetch(RECIPE_HTML)

    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            name: 'Margarita',
            nameConfidence: 0.95,
            ingredients: [
              {
                categoryName: 'tequila',
                quantity: '2',
                unit: 'oz',
                unitIsInexactMapping: false,
                confidence: 0.95,
              },
            ],
            method: ['Shake all ingredients with ice', 'Strain into a chilled, salt-rimmed glass'],
            methodConfidence: 0.9,
          }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-url',
      payload: { url: 'https://example-recipes.test/margarita' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.prefill.name).toBe('Margarita')
    expect(body.prefill.ingredients[0].categoryId).toBe(tequilaId)
    expect(body.prefill.ingredients[0].suggestedCategoryName).toBe('Tequila')
    expect(body.lowConfidenceFields).toEqual([])
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('treats a "tsp" ingredient line as exact, not inexact — lowConfidenceFields omits ingredients.0.unit', async () => {
    seedCategory('Tequila')
    stubPublicHtmlFetch(RECIPE_HTML)

    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            name: 'Margarita',
            nameConfidence: 0.95,
            ingredients: [
              {
                categoryName: 'tequila',
                quantity: '1',
                unit: 'tsp',
                unitIsInexactMapping: false,
                confidence: 0.95,
              },
            ],
            method: ['Shake all ingredients with ice', 'Strain into a chilled, salt-rimmed glass'],
            methodConfidence: 0.9,
          }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-url',
      payload: { url: 'https://example-recipes.test/margarita' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.lowConfidenceFields).not.toContain('ingredients.0.unit')
  })

  it('round-trips a "top" ingredient line through mapExtractionToPrefill with quantity "1" preserved', async () => {
    seedCategory('Tequila')
    stubPublicHtmlFetch(RECIPE_HTML)

    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            name: 'Margarita',
            nameConfidence: 0.95,
            ingredients: [
              {
                categoryName: 'prosecco',
                quantity: '1',
                unit: 'top',
                unitIsInexactMapping: false,
                confidence: 0.9,
              },
            ],
            method: ['Shake all ingredients with ice', 'Strain into a chilled, salt-rimmed glass'],
            methodConfidence: 0.9,
          }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-url',
      payload: { url: 'https://example-recipes.test/margarita' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.prefill.ingredients[0].unit).toBe('top')
    expect(body.prefill.ingredients[0].quantity).toBe('1')
  })

  it("calls Claude with output_config.effort set to 'medium'", async () => {
    seedCategory('Tequila')
    stubPublicHtmlFetch(RECIPE_HTML)

    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            name: 'Margarita',
            nameConfidence: 0.95,
            ingredients: [
              {
                categoryName: 'tequila',
                quantity: '2',
                unit: 'oz',
                unitIsInexactMapping: false,
                confidence: 0.95,
              },
            ],
            method: ['Shake all ingredients with ice', 'Strain into a chilled, salt-rimmed glass'],
            methodConfidence: 0.9,
          }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-url',
      payload: { url: 'https://example-recipes.test/margarita' },
    })

    expect(res.statusCode).toBe(200)
    expect(create.mock.calls[0][0].output_config.effort).toBe('medium')
  })

  it('flags an unmatched category and a below-threshold ingredient without failing the whole extraction', async () => {
    stubPublicHtmlFetch(RECIPE_HTML)

    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            name: 'Margarita',
            nameConfidence: 0.95,
            ingredients: [
              {
                categoryName: 'mezcal',
                quantity: '2',
                unit: 'oz',
                unitIsInexactMapping: false,
                confidence: 0.4,
              },
            ],
            method: ['Shake', 'Strain'],
            methodConfidence: 0.9,
          }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-url',
      payload: { url: 'https://example-recipes.test/margarita' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.prefill.ingredients[0].categoryId).toBeUndefined()
    // sanitizeCategoryName (reused from bottles.ts) only trims/bounds the
    // raw guess — it never capitalizes — so an unmatched lowercase guess
    // stays lowercase; owner confirmation in CategoryPicker is the actual
    // correction step, not this sanitization.
    expect(body.prefill.ingredients[0].suggestedCategoryName).toBe('mezcal')
    expect(body.lowConfidenceFields).toEqual(['ingredients.0'])
  })

  // Quick task 260826-uw4: specific-ingredient-name matching against real
  // inventory, independent of the category-only match above.
  it('resolves a specific ingredientName that matches an existing ingredient — categoryId/suggestedCategoryName come from the matched ingredient, requiresSpecific is set, and no suggestedIngredientName appears', async () => {
    const aperitifId = seedCategory('Aperitif')
    const lilletId = crypto.randomUUID()
    testDb.db
      .insert(ingredients)
      .values({ id: lilletId, name: 'Lillet Blanc', categoryId: aperitifId, inStock: true })
      .run()
    stubPublicHtmlFetch(RECIPE_HTML)

    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            name: 'Margarita',
            nameConfidence: 0.95,
            ingredients: [
              {
                categoryName: 'Aperitif',
                ingredientName: 'Lillet Blanc',
                quantity: '2',
                unit: 'oz',
                unitIsInexactMapping: false,
                confidence: 0.95,
              },
            ],
            method: ['Shake', 'Strain'],
            methodConfidence: 0.9,
          }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-url',
      payload: { url: 'https://example-recipes.test/margarita' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.prefill.ingredients[0].ingredientId).toBe(lilletId)
    expect(body.prefill.ingredients[0].categoryId).toBe(aperitifId)
    expect(body.prefill.ingredients[0].suggestedCategoryName).toBe('Aperitif')
    expect(body.prefill.ingredients[0].requiresSpecific).toBe(true)
    expect(body.prefill.ingredients[0].suggestedIngredientName).toBeUndefined()
  })

  it('flags a specific ingredientName with no matching ingredient row via suggestedIngredientName, even though its category matched', async () => {
    const aperitifId = seedCategory('Aperitif')
    stubPublicHtmlFetch(RECIPE_HTML)

    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            name: 'Margarita',
            nameConfidence: 0.95,
            ingredients: [
              {
                categoryName: 'Aperitif',
                ingredientName: 'Lillet Blanc',
                quantity: '2',
                unit: 'oz',
                unitIsInexactMapping: false,
                confidence: 0.95,
              },
            ],
            method: ['Shake', 'Strain'],
            methodConfidence: 0.9,
          }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-url',
      payload: { url: 'https://example-recipes.test/margarita' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.prefill.ingredients[0].categoryId).toBe(aperitifId)
    expect(body.prefill.ingredients[0].ingredientId).toBeUndefined()
    expect(body.prefill.ingredients[0].suggestedIngredientName).toBe('Lillet Blanc')
  })

  it("sets suggestedIngredientName for Simple Syrup when unmatched — no longer exempt (quick 260827-p93 reverses 260827-n4d)", async () => {
    const staplesId = seedCategory('Staples')
    stubPublicHtmlFetch(RECIPE_HTML)

    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            name: 'Margarita',
            nameConfidence: 0.95,
            ingredients: [
              {
                categoryName: 'Staples',
                ingredientName: 'Simple Syrup',
                quantity: '0.5',
                unit: 'oz',
                unitIsInexactMapping: false,
                confidence: 0.95,
              },
            ],
            method: ['Shake', 'Strain'],
            methodConfidence: 0.9,
          }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-url',
      payload: { url: 'https://example-recipes.test/margarita' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.prefill.ingredients[0].categoryId).toBe(staplesId)
    expect(body.prefill.ingredients[0].ingredientId).toBeUndefined()
    expect(body.prefill.ingredients[0].suggestedIngredientName).toBe('Simple Syrup')
  })

  it('resolves Simple Syrup to a real ingredient match when the owner genuinely stocks it (always-attempt-match behavior, quick 260827-p93)', async () => {
    const staplesId = seedCategory('Staples')
    const simpleSyrupId = crypto.randomUUID()
    testDb.db
      .insert(ingredients)
      .values({ id: simpleSyrupId, name: 'Simple Syrup', categoryId: staplesId, inStock: true })
      .run()
    stubPublicHtmlFetch(RECIPE_HTML)

    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            name: 'Margarita',
            nameConfidence: 0.95,
            ingredients: [
              {
                categoryName: 'Staples',
                ingredientName: 'Simple Syrup',
                quantity: '0.5',
                unit: 'oz',
                unitIsInexactMapping: false,
                confidence: 0.95,
              },
            ],
            method: ['Shake', 'Strain'],
            methodConfidence: 0.9,
          }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-url',
      payload: { url: 'https://example-recipes.test/margarita' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.prefill.ingredients[0].ingredientId).toBe(simpleSyrupId)
    expect(body.prefill.ingredients[0].requiresSpecific).toBe(true)
  })

  it("never sets suggestedIngredientName for a bare base-spirit term (e.g. 'Bourbon'), even when Claude's raw output includes an ingredientName for it (quick 260827-p93 backstop)", async () => {
    const bourbonId = seedCategory('Bourbon')
    stubPublicHtmlFetch(RECIPE_HTML)

    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            name: 'Old Fashioned',
            nameConfidence: 0.95,
            ingredients: [
              {
                categoryName: 'Bourbon',
                ingredientName: 'Bourbon',
                quantity: '2',
                unit: 'oz',
                unitIsInexactMapping: false,
                confidence: 0.95,
              },
            ],
            method: ['Stir', 'Strain'],
            methodConfidence: 0.9,
          }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-url',
      payload: { url: 'https://example-recipes.test/margarita' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.prefill.ingredients[0].categoryId).toBe(bourbonId)
    expect(body.prefill.ingredients[0].ingredientId).toBeUndefined()
    expect(body.prefill.ingredients[0].suggestedIngredientName).toBeUndefined()
  })

  it('never sets ingredientId or suggestedIngredientName for a generic line with no ingredientName', async () => {
    stubPublicHtmlFetch(RECIPE_HTML)

    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            name: 'Margarita',
            nameConfidence: 0.95,
            ingredients: [
              {
                categoryName: 'Staples',
                quantity: '1',
                unit: 'barspoon',
                unitIsInexactMapping: false,
                confidence: 0.95,
              },
            ],
            method: ['Shake', 'Strain'],
            methodConfidence: 0.9,
          }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-url',
      payload: { url: 'https://example-recipes.test/margarita' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.prefill.ingredients[0].ingredientId).toBeUndefined()
    expect(body.prefill.ingredients[0].suggestedIngredientName).toBeUndefined()
  })

  // T-07-04/T-06-03 precedent: every URL-extraction failure mode degrades to
  // the SAME generic 500, never a distinct/more-detailed error path, and
  // never leaks the underlying fetch/parse/SDK error message.
  it('returns a generic 500 (never leaking detail) when fetchUrlSafe itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('secret network failure detail')))
    const create = vi.fn()
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-url',
      payload: { url: 'https://example-recipes.test/margarita' },
    })

    expect(res.statusCode).toBe(500)
    const body = res.json()
    expect(body).toEqual({ error: 'Recipe extraction failed' })
    expect(JSON.stringify(body)).not.toContain('secret network failure detail')
    expect(create).not.toHaveBeenCalled()
  })

  it('returns a generic 500 when the fetched page has no article-like content', async () => {
    stubPublicHtmlFetch(
      '<html><head><title>Nav</title></head><body><nav><a href="/">Home</a><a href="/about">About</a><a href="/contact">Contact</a></nav></body></html>',
    )
    const create = vi.fn()
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-url',
      payload: { url: 'https://example-recipes.test/no-recipe-here' },
    })

    expect(res.statusCode).toBe(500)
    expect(res.json()).toEqual({ error: 'Recipe extraction failed' })
    expect(create).not.toHaveBeenCalled()
  })

  it('returns a generic 500 (never leaking detail) when the Anthropic client rejects', async () => {
    stubPublicHtmlFetch(RECIPE_HTML)
    const create = vi.fn().mockRejectedValue(new Error('secret upstream failure detail'))
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-url',
      payload: { url: 'https://example-recipes.test/margarita' },
    })

    expect(res.statusCode).toBe(500)
    const body = res.json()
    expect(body).toEqual({ error: 'Recipe extraction failed' })
    expect(JSON.stringify(body)).not.toContain('secret upstream failure detail')
  })
})

// RECIPE-AI-03 (07-02-PLAN.md): the photo-extraction sibling route — reuses
// extractRecipeViaVision()/mapExtractionToPrefill()/buildRecipeExtractionPrompt()
// from Plan 07-01 unchanged, with an `{ type: 'image', base64 }` content
// block instead of `{ type: 'text' }`. Mirrors bottles.test.ts's
// `/recognize` bodyLimit-413 test and the extract-from-url describe block's
// mocked-Anthropic-client pattern above.
describe('POST /api/recipes/extract-from-photo', () => {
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
    app.register(recipesRoutes, { prefix: '/api/recipes', db: testDb.db, anthropicClient })
    return app
  }

  function seedCategory(name: string) {
    const id = crypto.randomUUID()
    testDb.db.insert(categories).values({ id, name }).run()
    return id
  }

  it('returns 200 with a recipeExtractionResponse-shaped body identical in shape to the URL path', async () => {
    const tequilaId = seedCategory('Tequila')

    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            name: 'Margarita',
            nameConfidence: 0.95,
            ingredients: [
              {
                categoryName: 'tequila',
                quantity: '2',
                unit: 'oz',
                unitIsInexactMapping: false,
                confidence: 0.95,
              },
            ],
            method: ['Shake all ingredients with ice', 'Strain into a chilled, salt-rimmed glass'],
            methodConfidence: 0.9,
          }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-photo',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body).toHaveProperty('prefill')
    expect(body).toHaveProperty('lowConfidenceFields')
    expect(body.prefill.name).toBe('Margarita')
    expect(body.prefill.ingredients[0].categoryId).toBe(tequilaId)
    expect(body.prefill.ingredients[0].suggestedCategoryName).toBe('Tequila')
    expect(body.lowConfidenceFields).toEqual([])
    expect(create).toHaveBeenCalledTimes(1)
  })

  // [Rule 1 - Bug] A >8,000,000-char payload is ALSO >5,242,880 bytes, so
  // the route's own bodyLimit always intercepts it first (413), exactly
  // like bottle.ts's identical recognizeBottleInput bound, whose own inline
  // comment calls this "a defense-in-depth secondary limit" for exactly this
  // reason. Asserting a plain "400, not 413" via app.inject() is therefore
  // unreachable — verified directly here as a schema-level unit test of the
  // Zod bound itself instead, which is what's actually reachable/testable.
  it('rejects a >8,000,000-character photo string at the Zod schema level (defense-in-depth, mirrors recognizeBottleInput)', () => {
    const result = extractRecipeFromPhotoInput.safeParse({ photo: 'x'.repeat(8_000_001) })
    expect(result.success).toBe(false)
  })

  it('returns 413 when the request body exceeds the configured bodyLimit, before Zod validation ever runs', async () => {
    const create = vi.fn()
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-photo',
      payload: { photo: 'x'.repeat(6_000_000) },
    })

    expect(res.statusCode).toBe(413)
    expect(create).not.toHaveBeenCalled()
  })

  it('returns a generic 500 (never leaking detail) when the Anthropic client rejects', async () => {
    const create = vi.fn().mockRejectedValue(new Error('secret upstream failure detail'))
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-photo',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(500)
    const body = res.json()
    expect(body).toEqual({ error: 'Recipe extraction failed' })
    expect(JSON.stringify(body)).not.toContain('secret upstream failure detail')
  })

  it('returns a generic 500 when Claude refuses (stop_reason: refusal)', async () => {
    const create = vi.fn().mockResolvedValue({ stop_reason: 'refusal', content: [] })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-photo',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })

    expect(res.statusCode).toBe(500)
    expect(res.json()).toEqual({ error: 'Recipe extraction failed' })
  })
})

// RECIPE-AI-04/RECIPE-AI-05 (quick 260826-kzq): the pasted-text sibling of
// /extract-from-url — no fetch/Readability step at all, so no
// stubPublicHtmlFetch/resolve4/resolve6 SSRF mocking is needed here. Reuses
// extractRecipeViaVision()/mapExtractionToPrefill() unchanged with an
// `{ type: 'text' }` content block built directly from the request body.
describe('POST /api/recipes/extract-from-text', () => {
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
    app.register(recipesRoutes, { prefix: '/api/recipes', db: testDb.db, anthropicClient })
    return app
  }

  function seedCategory(name: string) {
    const id = crypto.randomUUID()
    testDb.db.insert(categories).values({ id, name }).run()
    return id
  }

  it('returns 200 with a recipeExtractionResponse-shaped body for a mocked happy-path text extraction', async () => {
    const tequilaId = seedCategory('Tequila')

    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            name: 'Margarita',
            nameConfidence: 0.95,
            ingredients: [
              {
                categoryName: 'tequila',
                quantity: '2',
                unit: 'oz',
                unitIsInexactMapping: false,
                confidence: 0.95,
              },
            ],
            method: ['Shake all ingredients with ice', 'Strain into a chilled, salt-rimmed glass'],
            methodConfidence: 0.9,
          }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-text',
      payload: { text: 'Margarita: 2oz tequila, 1oz lime juice, 0.5oz triple sec. Shake and strain.' },
    })

    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.prefill.name).toBe('Margarita')
    expect(body.prefill.ingredients[0].categoryId).toBe(tequilaId)
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('extractRecipeFromTextInput rejects empty/whitespace-only text at the Zod schema level', () => {
    expect(extractRecipeFromTextInput.safeParse({ text: '' }).success).toBe(false)
    expect(extractRecipeFromTextInput.safeParse({ text: '   ' }).success).toBe(false)
  })

  it('returns 400 for an empty-text request body, reachable via a real HTTP request (unlike the photo route\'s oversized-payload case)', async () => {
    const create = vi.fn()
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-text',
      payload: { text: '' },
    })

    expect(res.statusCode).toBe(400)
    expect(create).not.toHaveBeenCalled()
  })

  it('returns 400 for a text body over 20,000 characters, reachable via a real HTTP request', async () => {
    const create = vi.fn()
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-text',
      payload: { text: 'x'.repeat(20_001) },
    })

    expect(res.statusCode).toBe(400)
    expect(create).not.toHaveBeenCalled()
  })

  it('returns a generic 500 (never leaking detail) when the Anthropic client rejects', async () => {
    const create = vi.fn().mockRejectedValue(new Error('secret upstream failure detail'))
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-text',
      payload: { text: 'Margarita: 2oz tequila, 1oz lime juice.' },
    })

    expect(res.statusCode).toBe(500)
    const body = res.json()
    expect(body).toEqual({ error: 'Recipe extraction failed' })
    expect(JSON.stringify(body)).not.toContain('secret upstream failure detail')
  })

  it('returns a generic 500 when Claude refuses (stop_reason: refusal)', async () => {
    const create = vi.fn().mockResolvedValue({ stop_reason: 'refusal', content: [] })
    const app = buildTestApp({ messages: { create } })

    const res = await app.inject({
      method: 'POST',
      url: '/api/recipes/extract-from-text',
      payload: { text: 'Margarita: 2oz tequila, 1oz lime juice.' },
    })

    expect(res.statusCode).toBe(500)
    expect(res.json()).toEqual({ error: 'Recipe extraction failed' })
  })
})
