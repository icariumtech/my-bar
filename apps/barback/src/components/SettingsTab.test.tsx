import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClientProvider, QueryClient } from '@tanstack/react-query'
import { message } from 'antd'
import { SettingsTab } from './SettingsTab.js'

// WR-02: spy on antd's `message.error` (the same toast mechanism
// useToggleStock already uses) rather than asserting on the portal-rendered
// DOM, which is timing-sensitive across antd versions.
vi.mock('antd', async (importOriginal) => {
  const actual = await importOriginal<typeof import('antd')>()
  return {
    ...actual,
    message: { ...actual.message, error: vi.fn() },
  }
})

// SettingsTab always mounts CategoryManager/GlasswareManager (Modal-based
// at this stage, per 02.1-02-PLAN.md), so their useCategories()/
// useGlassware() queries fire on render regardless of which menu item is
// open — stub both endpoints so the component tree doesn't error. Phase 8
// (D-07): SettingsTab also always calls useIngredients() (needed to supply
// BackfillReviewView's ingredients prop) and POSTs to
// /api/bottles/backfill on the new "Look Up Bottles Online" button.
function stubFetch() {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    if (url === '/api/categories' && method === 'GET') {
      return Promise.resolve({ ok: true, status: 200, json: async () => [] } as Response)
    }
    if (url === '/api/glassware' && method === 'GET') {
      return Promise.resolve({ ok: true, status: 200, json: async () => [] } as Response)
    }
    if (url === '/api/ingredients' && method === 'GET') {
      return Promise.resolve({ ok: true, status: 200, json: async () => [] } as Response)
    }
    if (url === '/api/bottles/backfill' && method === 'POST') {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ results: [] }),
      } as Response)
    }
    return Promise.reject(new Error(`Unhandled fetch in test: ${method} ${url}`))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderSettingsTab() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <SettingsTab />
    </QueryClientProvider>,
  )
}

describe('SettingsTab', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('renders both Categories and Glassware menu items', () => {
    stubFetch()
    renderSettingsTab()

    expect(screen.getByText('Categories')).toBeInTheDocument()
    expect(screen.getByText('Glassware')).toBeInTheDocument()
  })

  // D-07: the manual, owner-triggered backfill pass — clicking the button
  // fires the batch lookup and (once it resolves) switches away from the
  // Settings menu to the review screen.
  it('clicking "Look Up Bottles Online" POSTs to /api/bottles/backfill and switches away from the menu', async () => {
    const fetchMock = stubFetch()
    renderSettingsTab()

    fireEvent.click(screen.getByText('Look Up Bottles Online'))

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) =>
            url === '/api/bottles/backfill' &&
            (init as RequestInit | undefined)?.method === 'POST',
        ),
      ).toBe(true)
    })

    await waitFor(() => {
      expect(screen.queryByText('Categories')).not.toBeInTheDocument()
    })
  })

  // WR-02: previously the button's spinner just stopped with no feedback
  // and no obvious retry path when the batch lookup failed.
  it('shows a failure toast and stays on the Settings menu when the backfill lookup fails', async () => {
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (url === '/api/categories' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [] } as Response)
      }
      if (url === '/api/glassware' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [] } as Response)
      }
      if (url === '/api/ingredients' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [] } as Response)
      }
      if (url === '/api/bottles/backfill' && method === 'POST') {
        return Promise.resolve({ ok: false, status: 500, json: async () => ({}) } as Response)
      }
      return Promise.reject(new Error(`Unhandled fetch in test: ${method} ${url}`))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderSettingsTab()

    fireEvent.click(screen.getByText('Look Up Bottles Online'))

    await waitFor(() => {
      expect(message.error).toHaveBeenCalledWith("Couldn't look up bottles online — try again.")
    })
    expect(screen.getByText('Categories')).toBeInTheDocument()
  })
})
