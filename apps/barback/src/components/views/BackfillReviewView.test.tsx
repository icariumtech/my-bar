import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { BackfillBottleResult, Ingredient } from '@my-bar/shared'
import { BackfillReviewView } from './BackfillReviewView.js'

const FIXTURE_INGREDIENT: Ingredient = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Woodford Reserve',
  categoryId: '22222222-2222-2222-2222-222222222222',
  categoryName: 'Bourbon',
  note: null,
  inStock: true,
  abv: '43%',
}

function stubFetch() {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    if (url.startsWith('/api/ingredients/') && method === 'PATCH') {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ ...FIXTURE_INGREDIENT, ...JSON.parse(init!.body as string) }),
      } as Response)
    }
    return Promise.reject(new Error(`Unhandled fetch in test: ${method} ${url}`))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderView(results: BackfillBottleResult[], ingredients: Ingredient[] = [FIXTURE_INGREDIENT]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <BackfillReviewView results={results} ingredients={ingredients} onBack={vi.fn()} />
    </QueryClientProvider>,
  )
}

function renderViewWithClient(
  queryClient: QueryClient,
  results: BackfillBottleResult[],
  ingredients: Ingredient[],
) {
  return render(
    <QueryClientProvider client={queryClient}>
      <BackfillReviewView results={results} ingredients={ingredients} onBack={vi.fn()} />
    </QueryClientProvider>,
  )
}

// D-07/T-08-12: the backfill batch's review screen — reuses Plan 08-03's
// ReconciliationField per differing field, and only sends an explicitly
// "web"-picked field through PATCH /api/ingredients/:id (never a silent
// bulk override, D-01 at bulk scale).
describe('BackfillReviewView', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('renders a reconciliation Alert for a differing field and Apply sends only the explicitly-accepted field', async () => {
    const fetchMock = stubFetch()
    renderView([
      {
        ingredientId: FIXTURE_INGREDIENT.id,
        name: FIXTURE_INGREDIENT.name,
        webVerified: { abv: '45.2%' },
        webSearchPerformed: true,
        webResultsFound: true,
      },
    ])

    expect(screen.getByText('Different ABV values found')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Web: 45.2%'))
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(
        ([url, init]) =>
          url === `/api/ingredients/${FIXTURE_INGREDIENT.id}` &&
          (init as RequestInit | undefined)?.method === 'PATCH',
      )
      expect(call).toBeDefined()
      expect(JSON.parse((call![1] as RequestInit).body as string)).toEqual({ abv: '45.2%' })
    })
  })

  // WR-01: a rejected PATCH previously left the owner with zero feedback —
  // the Apply button just stopped loading.
  it('shows a failure Alert when the Apply PATCH rejects, and Apply remains clickable to retry', async () => {
    const fetchMock = vi.fn(() => Promise.resolve({ ok: false, status: 500, json: async () => ({}) } as Response))
    vi.stubGlobal('fetch', fetchMock)
    renderView([
      {
        ingredientId: FIXTURE_INGREDIENT.id,
        name: FIXTURE_INGREDIENT.name,
        webVerified: { abv: '45.2%' },
        webSearchPerformed: true,
        webResultsFound: true,
      },
    ])

    fireEvent.click(screen.getByText('Web: 45.2%'))
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))

    await waitFor(() => {
      expect(screen.getByText("Couldn't apply — check your connection and try again.")).toBeInTheDocument()
    })
    expect(screen.queryByText('Applied')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Apply' })).toBeInTheDocument()
  })

  // WR-03: a result with a fetched photo but no differing (or any)
  // webVerified text fields previously fell into "Label only — no new info
  // found" and silently discarded the photo.
  it('surfaces a photo-only result (no differing text fields) with Apply enabled', () => {
    renderView([
      {
        ingredientId: FIXTURE_INGREDIENT.id,
        name: FIXTURE_INGREDIENT.name,
        webSearchPerformed: true,
        webResultsFound: true,
        productPhoto: 'ZmFrZS1qcGVn',
      },
    ])

    expect(screen.queryByText('Label only — no new info found')).not.toBeInTheDocument()
    expect(screen.getByAltText('Fetched product photo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Apply' })).toBeEnabled()
  })

  // WR-04: once applied, the row must keep showing "Applied" even after the
  // subsequent `ingredients` refetch (simulated here via `rerender` with an
  // updated `ingredients` prop) makes `hasNewInfo` re-evaluate to false
  // because the applied field was the row's only differing field.
  it('keeps showing "Applied" after the ingredients refetch removes the only differing field', async () => {
    const fetchMock = stubFetch()
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const results: BackfillBottleResult[] = [
      {
        ingredientId: FIXTURE_INGREDIENT.id,
        name: FIXTURE_INGREDIENT.name,
        webVerified: { abv: '45.2%' },
        webSearchPerformed: true,
        webResultsFound: true,
      },
    ]

    const { rerender } = renderViewWithClient(queryClient, results, [FIXTURE_INGREDIENT])

    fireEvent.click(screen.getByText('Web: 45.2%'))
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled()
    })
    await waitFor(() => {
      expect(screen.getByText('Applied')).toBeInTheDocument()
    })

    // Simulate the post-Apply `ingredients` refetch resolving with the
    // now-matching ABV — the exact condition that previously flipped the
    // row back to "Label only — no new info found".
    const updatedIngredient: Ingredient = { ...FIXTURE_INGREDIENT, abv: '45.2%' }
    rerender(
      <QueryClientProvider client={queryClient}>
        <BackfillReviewView results={results} ingredients={[updatedIngredient]} onBack={vi.fn()} />
      </QueryClientProvider>,
    )

    expect(screen.getByText('Applied')).toBeInTheDocument()
    expect(screen.queryByText('Label only — no new info found')).not.toBeInTheDocument()
  })

  it('a result with webSearchPerformed: false renders "Label only — no new info found" with no Apply button and triggers no fetch calls', () => {
    const fetchMock = stubFetch()
    renderView([
      {
        ingredientId: FIXTURE_INGREDIENT.id,
        name: FIXTURE_INGREDIENT.name,
        webSearchPerformed: false,
        webResultsFound: false,
      },
    ])

    expect(screen.getByText('Label only — no new info found')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
