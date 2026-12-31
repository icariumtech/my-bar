import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Recipe } from '@my-bar/shared'
import App from '../App.js'

const recipe = (n: number, name: string, starred: boolean): Recipe => ({
  id: `${n}1111111-1111-4111-8111-111111111111`,
  name,
  ingredients: [],
  method: ['Stir'],
  glasswareId: null,
  glasswareName: null,
  garnish: null,
  description: null,
  tags: [],
  starred,
  overallStatus: 'red',
  missingCategoryIds: [],
  missingCategoryNames: ['Gin'],
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
})

// jsdom has no IntersectionObserver; this one lets a test report whether the
// end of the list is on screen.
let setEndVisible: (visible: boolean) => void

function renderParty(recipes: Recipe[]) {
  window.history.pushState({}, '', '/party/')
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () => (url === '/api/recipes' ? recipes : recipes.find((r) => url.endsWith(r.id))),
    })),
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  )
}

describe('PartyMenu at /party/', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
          setEndVisible = (visible) => act(() => callback([{ isIntersecting: visible }]))
        }
        observe() {}
        disconnect() {}
      },
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    window.history.pushState({}, '', '/')
  })

  it('lists only starred recipes alphabetically, undimmed even with nothing in stock', async () => {
    renderParty([recipe(1, 'Negroni', true), recipe(2, 'Martini', false), recipe(3, 'Bramble', true)])

    const names = (await screen.findAllByRole('heading', { level: 3 })).map((h) => h.textContent)
    expect(names).toEqual(['Bramble', 'Negroni'])
    expect(screen.getByRole('heading', { level: 1, name: 'Crooked Window Pub' })).toBeInTheDocument()
    expect(screen.getByText('Negroni').parentElement).not.toHaveClass('grayscale')
  })

  it('detail hides the missing callout and can be ordered', async () => {
    renderParty([recipe(1, 'Negroni', true)])

    fireEvent.click(await screen.findByText('Negroni'))

    expect(await screen.findByRole('button', { name: 'Order This Drink' })).toBeInTheDocument()
    expect(screen.queryByText(/missing/i)).not.toBeInTheDocument()
  })

  it('shows a friendly message when nothing is starred', async () => {
    renderParty([recipe(1, 'Negroni', false)])

    expect(await screen.findByText(/menu isn't ready yet/i)).toBeInTheDocument()
  })

  it('shows the scroll indicator only until the end of the list is visible', async () => {
    renderParty([recipe(1, 'Negroni', true)])
    const indicator = (await screen.findByRole('button', { name: 'Show more drinks' })).parentElement

    setEndVisible(false)
    expect(indicator).not.toHaveClass('more-below-hidden')

    setEndVisible(true)
    expect(indicator).toHaveClass('more-below-hidden')
  })
})
