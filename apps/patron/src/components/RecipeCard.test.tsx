import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { Recipe } from '@my-bar/shared'
import { RecipeCard } from './RecipeCard.js'

// 260826-oqx: RecipeCard's comma-joined ingredient summary applies the same
// locked-vs-category rule as RecipeDetail.tsx — a locked line
// (requiresSpecific=true, non-null ingredientName) shows the specific name,
// every other line falls back to categoryName.
const BASE_RECIPE: Recipe = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Daiquiri',
  ingredients: [],
  method: ['Shake with ice', 'Strain into a coupe'],
  glasswareId: null,
  glasswareName: null,
  garnish: null,
  description: null,
  tags: [],
  overallStatus: 'green',
  missingCategoryIds: [],
  missingCategoryNames: [],
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
}

describe('RecipeCard', () => {
  it('renders comma-joined categoryNames for plain-category lines (requiresSpecific=false)', () => {
    const recipe: Recipe = {
      ...BASE_RECIPE,
      ingredients: [
        {
          id: 'aaaaaaaa-1111-1111-1111-111111111111',
          categoryId: 'cccccccc-1111-1111-1111-111111111111',
          ingredientId: null,
          requiresSpecific: false,
          quantity: '2',
          unit: 'oz',
          categoryName: 'Rum',
          ingredientName: null,
          displayOrder: 0,
          status: 'green',
          alternativeIngredientName: null,
        },
        {
          id: 'aaaaaaaa-2222-2222-2222-222222222222',
          categoryId: 'cccccccc-2222-2222-2222-222222222222',
          ingredientId: null,
          requiresSpecific: false,
          quantity: '0.5',
          unit: 'oz',
          categoryName: 'Simple Syrup',
          ingredientName: null,
          displayOrder: 1,
          status: 'green',
          alternativeIngredientName: null,
        },
      ],
    }
    render(<RecipeCard recipe={recipe} onSelect={vi.fn()} />)

    expect(screen.getByText('Rum, Simple Syrup')).toBeInTheDocument()
  })

  it('renders a mixed joined string: the specific name for a locked line, categoryName for a plain-category line', () => {
    const recipe: Recipe = {
      ...BASE_RECIPE,
      ingredients: [
        {
          id: 'aaaaaaaa-1111-1111-1111-111111111111',
          categoryId: 'cccccccc-1111-1111-1111-111111111111',
          ingredientId: null,
          requiresSpecific: false,
          quantity: '2',
          unit: 'oz',
          categoryName: 'Rum',
          ingredientName: null,
          displayOrder: 0,
          status: 'green',
          alternativeIngredientName: null,
        },
        {
          id: 'aaaaaaaa-2222-2222-2222-222222222222',
          categoryId: 'cccccccc-2222-2222-2222-222222222222',
          ingredientId: 'dddddddd-2222-2222-2222-222222222222',
          requiresSpecific: true,
          quantity: '1',
          unit: 'oz',
          categoryName: 'Juice',
          ingredientName: 'Lime Juice',
          displayOrder: 1,
          status: 'green',
          alternativeIngredientName: null,
        },
      ],
    }
    render(<RecipeCard recipe={recipe} onSelect={vi.fn()} />)

    expect(screen.getByText('Rum, Lime Juice')).toBeInTheDocument()
  })
})
