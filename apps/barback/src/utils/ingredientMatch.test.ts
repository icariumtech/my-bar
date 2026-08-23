import { describe, expect, it } from 'vitest'
import type { Ingredient } from '@my-bar/shared'
import { findFuzzyIngredientMatch, findIngredientMatch } from './ingredientMatch.js'

const FIXTURE_INGREDIENTS: Ingredient[] = [
  {
    id: 'aaaaaaaa-1111-1111-1111-111111111111',
    name: 'Bacardi Superior',
    categoryId: 'cccccccc-1111-1111-1111-111111111111',
    categoryName: 'Rum',
    note: null,
    inStock: false,
  },
  {
    id: 'aaaaaaaa-2222-2222-2222-222222222222',
    name: 'Bombay Sapphire',
    categoryId: 'cccccccc-2222-2222-2222-222222222222',
    categoryName: 'Gin',
    note: null,
    inStock: true,
  },
]

describe('findIngredientMatch', () => {
  it('returns the ingredient whose name is exactly equal (same case)', () => {
    expect(findIngredientMatch('Bacardi Superior', FIXTURE_INGREDIENTS)).toBe(
      FIXTURE_INGREDIENTS[0],
    )
  })

  it('returns the same ingredient when only case differs (case-insensitive match)', () => {
    expect(findIngredientMatch('bacardi superior', FIXTURE_INGREDIENTS)).toBe(
      FIXTURE_INGREDIENTS[0],
    )
  })

  it('returns the same ingredient when the input has surrounding whitespace (trimmed before comparison)', () => {
    expect(findIngredientMatch('  Bacardi Superior  ', FIXTURE_INGREDIENTS)).toBe(
      FIXTURE_INGREDIENTS[0],
    )
  })

  it('returns undefined when only a substring matches — no fuzzy/partial matching', () => {
    expect(findIngredientMatch('Bacardi', FIXTURE_INGREDIENTS)).toBeUndefined()
  })

  it('returns undefined when no ingredient name matches at all', () => {
    expect(findIngredientMatch('Some Bottle Nobody Owns', FIXTURE_INGREDIENTS)).toBeUndefined()
  })

  it('returns undefined against an empty ingredients list', () => {
    expect(findIngredientMatch('Bacardi Superior', [])).toBeUndefined()
  })
})

// Quick 260822-qzy: dependency-free near-duplicate name heuristic — checked
// only as a fallback when findIngredientMatch finds nothing.
const FIXTURE_FUZZY_INGREDIENTS: Ingredient[] = [
  {
    id: 'bbbbbbbb-1111-1111-1111-111111111111',
    name: 'Bacardi Superior',
    categoryId: 'cccccccc-1111-1111-1111-111111111111',
    categoryName: 'Rum',
    note: null,
    inStock: false,
  },
  {
    id: 'bbbbbbbb-2222-2222-2222-222222222222',
    name: 'Bombay Sapphire Gin',
    categoryId: 'cccccccc-2222-2222-2222-222222222222',
    categoryName: 'Gin',
    note: null,
    inStock: true,
  },
]

describe('findFuzzyIngredientMatch', () => {
  it('matches when the input has one extra descriptor word beyond the saved name', () => {
    expect(
      findFuzzyIngredientMatch('Bacardi Superior Rum', FIXTURE_FUZZY_INGREDIENTS),
    ).toBe(FIXTURE_FUZZY_INGREDIENTS[0])
  })

  it('matches when the saved name has one extra descriptor word beyond the input (containment works in either direction)', () => {
    expect(
      findFuzzyIngredientMatch('Bombay Sapphire', FIXTURE_FUZZY_INGREDIENTS),
    ).toBe(FIXTURE_FUZZY_INGREDIENTS[1])
  })

  it('matches the same tokens in a different order (word-order-independent)', () => {
    expect(
      findFuzzyIngredientMatch('Superior Bacardi', FIXTURE_FUZZY_INGREDIENTS),
    ).toBe(FIXTURE_FUZZY_INGREDIENTS[0])
  })

  it('does not match on a shared-brand-only genuinely different product', () => {
    expect(
      findFuzzyIngredientMatch('Bacardi Gold', FIXTURE_FUZZY_INGREDIENTS),
    ).toBeUndefined()
  })

  it('does not match with zero token overlap', () => {
    const unrelatedIngredient: Ingredient = {
      id: 'bbbbbbbb-3333-3333-3333-333333333333',
      name: 'Bombay Sapphire',
      categoryId: 'cccccccc-2222-2222-2222-222222222222',
      categoryName: 'Gin',
      note: null,
      inStock: true,
    }
    expect(findFuzzyIngredientMatch('Hendricks Gin', [unrelatedIngredient])).toBeUndefined()
  })

  it('returns undefined against an empty ingredients list', () => {
    expect(findFuzzyIngredientMatch('Bacardi Superior', [])).toBeUndefined()
  })
})
