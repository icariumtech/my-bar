import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { Ingredient } from '@my-bar/shared'
import { DuplicateBottleView } from './DuplicateBottleView.js'

const FIXTURE_NOT_IN_STOCK: Ingredient = {
  id: 'aaaaaaaa-1111-1111-1111-111111111111',
  name: 'Bacardi Superior',
  categoryId: 'cccccccc-1111-1111-1111-111111111111',
  categoryName: 'Rum',
  note: null,
  inStock: false,
}

const FIXTURE_IN_STOCK: Ingredient = {
  id: 'aaaaaaaa-2222-2222-2222-222222222222',
  name: 'Bombay Sapphire',
  categoryId: 'cccccccc-2222-2222-2222-222222222222',
  categoryName: 'Gin',
  note: null,
  inStock: true,
}

function renderView(overrides: Partial<Parameters<typeof DuplicateBottleView>[0]> = {}) {
  const props = {
    ingredient: FIXTURE_NOT_IN_STOCK,
    onMarkInStock: vi.fn(),
    onAddAnyway: vi.fn(),
    onBack: vi.fn(),
    marking: false,
    isFuzzyMatch: false,
    ...overrides,
  }
  render(<DuplicateBottleView {...props} />)
  return props
}

describe('DuplicateBottleView', () => {
  it('renders the "already in your inventory" message and the matched ingredient name', () => {
    renderView()

    expect(screen.getByText('This bottle is already in your inventory')).toBeInTheDocument()
    expect(screen.getByText('Bacardi Superior')).toBeInTheDocument()
  })

  it('when not in stock, renders a "Mark in stock" button that calls onMarkInStock exactly once', () => {
    const props = renderView({ ingredient: FIXTURE_NOT_IN_STOCK })

    fireEvent.click(screen.getByRole('button', { name: 'Mark in stock' }))

    expect(props.onMarkInStock).toHaveBeenCalledTimes(1)
  })

  it('when already in stock, does not render a "Mark in stock" button at all', () => {
    renderView({ ingredient: FIXTURE_IN_STOCK })

    expect(screen.queryByRole('button', { name: 'Mark in stock' })).not.toBeInTheDocument()
    expect(screen.getByText('Bombay Sapphire is already marked in stock')).toBeInTheDocument()
  })

  it('clicking "Add as new anyway" calls onAddAnyway exactly once (not in stock)', () => {
    const props = renderView({ ingredient: FIXTURE_NOT_IN_STOCK })

    fireEvent.click(screen.getByRole('button', { name: 'Add as new anyway' }))

    expect(props.onAddAnyway).toHaveBeenCalledTimes(1)
  })

  it('clicking "Add as new anyway" calls onAddAnyway exactly once (already in stock)', () => {
    const props = renderView({ ingredient: FIXTURE_IN_STOCK })

    fireEvent.click(screen.getByRole('button', { name: 'Add as new anyway' }))

    expect(props.onAddAnyway).toHaveBeenCalledTimes(1)
  })

  it('with marking={true}, "Mark in stock" is disabled/loading and "Add as new anyway" is disabled', () => {
    renderView({ ingredient: FIXTURE_NOT_IN_STOCK, marking: true })

    expect(screen.getByRole('button', { name: /Mark in stock/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Add as new anyway' })).toBeDisabled()
  })

  it('clicking the header Back button calls onBack exactly once', () => {
    const props = renderView()

    fireEvent.click(screen.getByRole('button', { name: /Back/ }))

    expect(props.onBack).toHaveBeenCalledTimes(1)
  })

  // Quick 260822-qzy
  it('with isFuzzyMatch={true}, shows uncertain copy naming the matched ingredient instead of the confident copy', () => {
    renderView({ isFuzzyMatch: true })

    expect(
      screen.getByText('This might be Bacardi Superior, already in your inventory'),
    ).toBeInTheDocument()
    expect(
      screen.queryByText('This bottle is already in your inventory'),
    ).not.toBeInTheDocument()
  })

  it('with isFuzzyMatch={true}, clicking "Mark in stock" still calls onMarkInStock exactly once', () => {
    const props = renderView({ isFuzzyMatch: true, ingredient: FIXTURE_NOT_IN_STOCK })

    fireEvent.click(screen.getByRole('button', { name: 'Mark in stock' }))

    expect(props.onMarkInStock).toHaveBeenCalledTimes(1)
  })
})
