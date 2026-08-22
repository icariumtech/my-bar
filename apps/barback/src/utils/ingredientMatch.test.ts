import { describe, expect, it } from 'vitest'
import type { Ingredient } from '@my-bar/shared'
import { findIngredientMatch } from './ingredientMatch.js'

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
