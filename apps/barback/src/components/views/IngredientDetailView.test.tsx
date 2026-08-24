import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { Ingredient } from '@my-bar/shared'
import { IngredientDetailView } from './IngredientDetailView.js'

const FIXTURE_INGREDIENT: Ingredient = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Averna',
  categoryId: '22222222-2222-2222-2222-222222222222',
  categoryName: 'Amaro',
  note: null,
  inStock: true,
  abv: '29%',
  volume: '750ml',
  tastingNotes: 'Bittersweet and herbal',
  notes: 'Made in Sicily',
  productPhoto: 'ZmFrZS1waG90bw==',
}

describe('IngredientDetailView', () => {
  it('renders the ingredient name, category, ABV, volume, tasting notes, and notes', () => {
    render(
      <IngredientDetailView ingredient={FIXTURE_INGREDIENT} onBack={vi.fn()} onEdit={vi.fn()} />,
    )

    expect(screen.getByText('Averna')).toBeInTheDocument()
    expect(screen.getByText('Amaro')).toBeInTheDocument()
    expect(screen.getByText('29%')).toBeInTheDocument()
    expect(screen.getByText('750ml')).toBeInTheDocument()
    expect(screen.getByText('Bittersweet and herbal')).toBeInTheDocument()
    expect(screen.getByText('Made in Sicily')).toBeInTheDocument()
  })

  it('renders the in-stock badge as "In Stock" or "Out of Stock" per ingredient.inStock', () => {
    const { rerender } = render(
      <IngredientDetailView ingredient={FIXTURE_INGREDIENT} onBack={vi.fn()} onEdit={vi.fn()} />,
    )
    expect(screen.getByText('In Stock')).toBeInTheDocument()

    rerender(
      <IngredientDetailView
        ingredient={{ ...FIXTURE_INGREDIENT, inStock: false }}
        onBack={vi.fn()}
        onEdit={vi.fn()}
      />,
    )
    expect(screen.getByText('Out of Stock')).toBeInTheDocument()
  })

  it('renders the stored productPhoto as an <img>', () => {
    render(
      <IngredientDetailView ingredient={FIXTURE_INGREDIENT} onBack={vi.fn()} onEdit={vi.fn()} />,
    )

    const img = screen.getByAltText('Averna') as HTMLImageElement
    expect(img.src).toContain('data:image/jpeg;base64,ZmFrZS1waG90bw==')
  })

  it('renders no <img> when productPhoto is absent', () => {
    const { productPhoto: _productPhoto, ...withoutPhoto } = FIXTURE_INGREDIENT
    render(<IngredientDetailView ingredient={withoutPhoto} onBack={vi.fn()} onEdit={vi.fn()} />)

    expect(screen.queryByAltText('Averna')).not.toBeInTheDocument()
  })

  it('omits optional fields (ABV/Volume/Tasting Notes/Notes) entirely when unset, rather than showing empty labels', () => {
    const minimal: Ingredient = {
      id: FIXTURE_INGREDIENT.id,
      name: 'Plain Vodka',
      categoryId: FIXTURE_INGREDIENT.categoryId,
      categoryName: 'Vodka',
      note: null,
      inStock: true,
    }
    render(<IngredientDetailView ingredient={minimal} onBack={vi.fn()} onEdit={vi.fn()} />)

    expect(screen.queryByText('ABV')).not.toBeInTheDocument()
    expect(screen.queryByText('Volume/Size')).not.toBeInTheDocument()
    expect(screen.queryByText('Tasting Notes')).not.toBeInTheDocument()
    expect(screen.queryByText('Notes')).not.toBeInTheDocument()
  })

  it('clicking "Edit" calls onEdit with the ingredient', () => {
    const onEdit = vi.fn()
    render(<IngredientDetailView ingredient={FIXTURE_INGREDIENT} onBack={vi.fn()} onEdit={onEdit} />)

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))

    expect(onEdit).toHaveBeenCalledWith(FIXTURE_INGREDIENT)
  })

  it('clicking Back calls onBack', () => {
    const onBack = vi.fn()
    render(<IngredientDetailView ingredient={FIXTURE_INGREDIENT} onBack={onBack} onEdit={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: /Back/ }))

    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('renders no Delete button — delete only lives in edit mode, per the tap-row-to-view/edit flow', () => {
    render(
      <IngredientDetailView ingredient={FIXTURE_INGREDIENT} onBack={vi.fn()} onEdit={vi.fn()} />,
    )

    expect(screen.queryByRole('button', { name: /Delete/i })).not.toBeInTheDocument()
  })
})
