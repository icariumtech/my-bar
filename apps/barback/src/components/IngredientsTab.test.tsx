import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Category, Ingredient } from '@my-bar/shared'
import { IngredientsTab } from './IngredientsTab.js'

// jsdom has no Worker global; heic2any's module top-level references it at
// import time (not just call time), so the import itself throws unless
// mocked here — matches imageConversion.test.ts's same mock-at-the-module-
// boundary approach. Every fixture photo in this file is a plain JPEG, so
// convertAndRotatePhoto's HEIC branch is never actually exercised.
vi.mock('heic2any', () => ({
  default: vi.fn(),
}))

// Quick task 260823-flt: convertAndRotatePhoto now unconditionally enters
// the canvas resize/rotate pass (previously it short-circuited before ever
// touching canvas/Image when no EXIF rotation was needed, which is every
// fixture photo in this file). jsdom has no real canvas/Image decoder, so
// without these stubs `new Image()` never fires onload for a data: URI and
// convertAndRotatePhoto's promise hangs forever — matches
// imageConversion.test.ts's same browser-API-boundary mocking approach.
function stubCanvasAndImage() {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    translate: vi.fn(),
    rotate: vi.fn(),
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb: BlobCallback) =>
    cb(new Blob(['fake-resized'], { type: 'image/jpeg' })),
  )

  class MockImage {
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    naturalWidth = 100
    naturalHeight = 200
    set src(_value: string) {
      this.onload?.()
    }
  }
  vi.stubGlobal('Image', MockImage)
}

// 260812-e8j regression guard: proves the state lift (query/categoryId
// moved from IngredientList up to IngredientsTab so the title/Add-button
// row and SearchFilterBar can render together inside one sticky wrapper)
// didn't break the wiring between the tab-rendered SearchFilterBar and the
// now-props-driven IngredientList filter.

const FIXTURE_CATEGORIES: Category[] = [
  { id: 'cccccccc-1111-1111-1111-111111111111', name: 'Rum' },
  { id: 'cccccccc-2222-2222-2222-222222222222', name: 'Gin' },
]

const FIXTURE_INGREDIENTS: Ingredient[] = [
  {
    id: 'aaaaaaaa-1111-1111-1111-111111111111',
    name: 'Havana Club',
    categoryId: 'cccccccc-1111-1111-1111-111111111111',
    categoryName: 'Rum',
    note: null,
    inStock: true,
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

const FIXTURE_RECOGNIZE_RESPONSE = {
  name: 'Bacardi Superior',
  categoryId: FIXTURE_CATEGORIES[0]!.id,
  suggestedCategoryName: 'Rum',
  note: '750ml',
  confidence: 0.9,
}

// Quick 260822-hf4: an unmatched-category recognition — categoryId: null,
// suggestedCategoryName carries Claude's sanitized free-text guess instead.
const FIXTURE_RECOGNIZE_RESPONSE_UNMATCHED = {
  name: 'Clairin Sajous',
  categoryId: null,
  suggestedCategoryName: 'Rhum Agricole',
  note: '750ml',
  confidence: 0.9,
}

// Quick 260822-h04: two additional fixture ingredients used only by the
// duplicate-detection tests below — one differs in case only from
// FIXTURE_RECOGNIZE_RESPONSE.name (proves case-insensitive matching), the
// other is an exact-case match already in stock (proves the no-op state).
// Neither is included in the default FIXTURE_INGREDIENTS list, so the
// file's pre-existing "no match" recognition tests are unaffected.
const FIXTURE_MATCHING_NOT_IN_STOCK: Ingredient = {
  id: 'aaaaaaaa-3333-3333-3333-333333333333',
  name: 'bacardi superior',
  categoryId: FIXTURE_CATEGORIES[0]!.id,
  categoryName: 'Rum',
  note: null,
  inStock: false,
}

const FIXTURE_MATCHING_IN_STOCK: Ingredient = {
  id: 'aaaaaaaa-4444-4444-4444-444444444444',
  name: 'Bacardi Superior',
  categoryId: FIXTURE_CATEGORIES[0]!.id,
  categoryName: 'Rum',
  note: null,
  inStock: true,
}

// Quick 260822-qzy: a fuzzy-only match against FIXTURE_RECOGNIZE_RESPONSE's
// name ('Bacardi Superior') — one extra descriptor word, so it's NOT an
// exact match but IS a fuzzy match.
const FIXTURE_MATCHING_FUZZY_ONLY: Ingredient = {
  id: 'aaaaaaaa-5555-5555-5555-555555555555',
  name: 'Bacardi Superior Rum',
  categoryId: FIXTURE_CATEGORIES[0]!.id,
  categoryName: 'Rum',
  note: null,
  inStock: false,
}

function stubFetch({
  recognizeResponse,
  ingredients = FIXTURE_INGREDIENTS,
}: {
  recognizeResponse?: 'success' | 'success-unmatched' | 'failure'
  ingredients?: Ingredient[]
} = {}) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'

    if (url === '/api/ingredients' && method === 'GET') {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ingredients,
      } as Response)
    }

    if (url === '/api/categories' && method === 'GET') {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => FIXTURE_CATEGORIES,
      } as Response)
    }

    if (url === '/api/ingredients' && method === 'POST') {
      return Promise.resolve({
        ok: true,
        status: 201,
        json: async () => FIXTURE_INGREDIENTS[0],
      } as Response)
    }

    const stockMatch = url.match(/^\/api\/ingredients\/([^/]+)\/stock$/)
    if (stockMatch && method === 'PATCH') {
      const matched = ingredients.find((i) => i.id === stockMatch[1])
      const patch = JSON.parse((init?.body as string) ?? '{}') as { inStock: boolean }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ ...matched, inStock: patch.inStock }),
      } as Response)
    }

    if (url === '/api/bottles/recognize' && method === 'POST') {
      if (recognizeResponse === 'failure') {
        return Promise.resolve({
          ok: false,
          status: 500,
          json: async () => ({ error: 'recognition failed' }),
        } as Response)
      }
      if (recognizeResponse === 'success') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => FIXTURE_RECOGNIZE_RESPONSE,
        } as Response)
      }
      if (recognizeResponse === 'success-unmatched') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => FIXTURE_RECOGNIZE_RESPONSE_UNMATCHED,
        } as Response)
      }
    }

    return Promise.reject(new Error(`Unhandled fetch in test: ${method} ${url}`))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

// Real File fixture — a hidden <input type="file"> only accepts a real File
// object via fireEvent.change's `files` override, jsdom doesn't stub this.
function fixturePhotoFile() {
  return new File(['fake-bytes'], 'bottle.jpg', { type: 'image/jpeg' })
}

function selectPhoto(source: 'camera' | 'library' = 'camera') {
  const fileInput = document.querySelector(
    source === 'camera' ? 'input[type="file"][capture]' : 'input[type="file"]:not([capture])',
  ) as HTMLInputElement
  fireEvent.change(fileInput, { target: { files: [fixturePhotoFile()] } })
}

async function openScanChoice() {
  fireEvent.click(await screen.findByRole('button', { name: 'Scan bottle' }))
}

function renderTab() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <IngredientsTab />
    </QueryClientProvider>,
  )
}

describe('IngredientsTab', () => {
  beforeEach(() => {
    stubCanvasAndImage()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('renders all ingredients before any search/filter is applied', async () => {
    stubFetch()
    renderTab()

    expect(await screen.findByText('Havana Club')).toBeInTheDocument()
    expect(await screen.findByText('Bombay Sapphire')).toBeInTheDocument()
  })

  // Owner-requested flow: the list row no longer has direct Edit/Delete
  // buttons — tapping the row opens the read-only IngredientDetailView,
  // whose own Edit button is what opens AddEditIngredientView. Delete now
  // lives inside AddEditIngredientView's edit mode only.
  it('tapping an ingredient row opens IngredientDetailView for that ingredient (no more direct row Edit/Delete buttons)', async () => {
    stubFetch()
    renderTab()

    const row = await screen.findByRole('button', { name: 'View Havana Club' })
    expect(screen.queryByRole('button', { name: /Edit/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Delete/i })).not.toBeInTheDocument()

    fireEvent.click(row)

    // IngredientDetailView renders the ingredient's own name as its header
    // title and shows its category — distinguishing it from the plain list
    // row, which also shows the name but not as a heading.
    expect(await screen.findByRole('heading', { name: 'Havana Club' })).toBeInTheDocument()
    expect(screen.getByText('Rum')).toBeInTheDocument()
  })

  it('clicking "Edit" on IngredientDetailView opens AddEditIngredientView pre-filled for that ingredient', async () => {
    stubFetch()
    renderTab()

    fireEvent.click(await screen.findByRole('button', { name: 'View Havana Club' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))

    expect(await screen.findByText('Edit Ingredient')).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('Havana Club')
  })

  it('renders a thumbnail image on a row whose ingredient has a stored productPhoto', async () => {
    stubFetch({
      ingredients: [
        { ...FIXTURE_INGREDIENTS[0]!, productPhoto: 'ZmFrZS1waG90bw==' },
        FIXTURE_INGREDIENTS[1]!,
      ],
    })
    renderTab()

    await screen.findByText('Havana Club')
    const thumbnails = screen.getAllByAltText('')
    expect(thumbnails).toHaveLength(1)
    expect((thumbnails[0] as HTMLImageElement).src).toContain(
      'data:image/jpeg;base64,ZmFrZS1waG90bw==',
    )
  })

  it('tapping "Scan bottle" then "Take Photo" clicks only the camera-capture input (D-02)', async () => {
    stubFetch()
    renderTab()

    await screen.findByText('Havana Club')

    const cameraInput = document.querySelector('input[type="file"][capture]') as HTMLInputElement
    const libraryInput = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement
    const cameraClickSpy = vi.spyOn(cameraInput, 'click').mockImplementation(() => {})
    const libraryClickSpy = vi.spyOn(libraryInput, 'click').mockImplementation(() => {})

    await openScanChoice()
    fireEvent.click(await screen.findByRole('button', { name: 'Take Photo' }))

    expect(cameraClickSpy).toHaveBeenCalledTimes(1)
    expect(libraryClickSpy).not.toHaveBeenCalled()

    cameraClickSpy.mockRestore()
    libraryClickSpy.mockRestore()
  })

  it('tapping "Scan bottle" then "Choose from Library" clicks only the non-capture input (D-02)', async () => {
    stubFetch()
    renderTab()

    await screen.findByText('Havana Club')

    const cameraInput = document.querySelector('input[type="file"][capture]') as HTMLInputElement
    const libraryInput = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement
    const cameraClickSpy = vi.spyOn(cameraInput, 'click').mockImplementation(() => {})
    const libraryClickSpy = vi.spyOn(libraryInput, 'click').mockImplementation(() => {})

    await openScanChoice()
    fireEvent.click(await screen.findByRole('button', { name: 'Choose from Library' }))

    expect(libraryClickSpy).toHaveBeenCalledTimes(1)
    expect(cameraClickSpy).not.toHaveBeenCalled()

    cameraClickSpy.mockRestore()
    libraryClickSpy.mockRestore()
  })

  it('the two hidden Scan Bottle file inputs are unambiguous: one carries capture=environment, the other has no capture attribute at all (D-02)', async () => {
    stubFetch()
    renderTab()

    await screen.findByText('Havana Club')

    const cameraInput = document.querySelector('input[type="file"][capture]') as HTMLInputElement
    const libraryInput = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement

    expect(cameraInput).toHaveAttribute('capture', 'environment')
    expect(cameraInput).toHaveAttribute('accept', 'image/*')
    expect(libraryInput).toHaveAttribute('accept', 'image/*')
    expect(libraryInput).not.toHaveAttribute('capture')
  })

  it('typing a query into the lifted SearchFilterBar filters IngredientList by name', async () => {
    stubFetch()
    renderTab()

    await screen.findByText('Havana Club')

    fireEvent.change(screen.getByPlaceholderText('Search by name or category'), {
      target: { value: 'Havana' },
    })

    expect(await screen.findByText('Havana Club')).toBeInTheDocument()
    expect(screen.queryByText('Bombay Sapphire')).not.toBeInTheDocument()
  })

  it('clicking a category chip in the lifted SearchFilterBar filters IngredientList by category', async () => {
    stubFetch()
    renderTab()

    await screen.findByText('Havana Club')

    fireEvent.click(await screen.findByRole('tab', { name: 'Gin' }))

    expect(await screen.findByText('Bombay Sapphire')).toBeInTheDocument()
    expect(screen.queryByText('Havana Club')).not.toBeInTheDocument()
  })

  it('selecting a photo and tapping "Use this photo" on a successful recognition lands on the prefilled AddEditIngredientView (BOTTLE-01/02/03)', async () => {
    stubFetch({ recognizeResponse: 'success' })
    renderTab()

    await screen.findByText('Havana Club')

    selectPhoto()

    fireEvent.click(await screen.findByRole('button', { name: 'Use this photo' }))

    expect(await screen.findByLabelText('Name')).toHaveValue('Bacardi Superior')
  })

  it('selecting a photo via the library (Choose from Library) path also lands on the prefilled AddEditIngredientView (BOTTLE-01)', async () => {
    stubFetch({ recognizeResponse: 'success' })
    renderTab()

    await screen.findByText('Havana Club')

    selectPhoto('library')

    fireEvent.click(await screen.findByRole('button', { name: 'Use this photo' }))

    expect(await screen.findByLabelText('Name')).toHaveValue('Bacardi Superior')
  })

  it('a recognition whose category has no server-side match prefills the Category field\'s search text with the AI\'s suggestion, without auto-selecting any category', async () => {
    stubFetch({ recognizeResponse: 'success-unmatched' })
    renderTab()

    await screen.findByText('Havana Club')

    selectPhoto()

    fireEvent.click(await screen.findByRole('button', { name: 'Use this photo' }))

    expect(await screen.findByRole('combobox')).toHaveValue('Rhum Agricole')
    expect(screen.getByLabelText('Name')).toHaveValue('Clairin Sajous')
  })

  it('a failed recognition call lands on AddEditIngredientView with recognitionError set and an empty form (BOTTLE-04)', async () => {
    stubFetch({ recognizeResponse: 'failure' })
    renderTab()

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    await screen.findByText('Havana Club')

    selectPhoto()

    fireEvent.click(await screen.findByRole('button', { name: 'Use this photo' }))

    expect(
      await screen.findByText("Couldn't recognize this bottle. Please enter details manually."),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('')

    // Quick 260822-qzy: the narrowed try/catch now logs the caught error for
    // diagnosis on a genuine recognition failure.
    expect(consoleErrorSpy).toHaveBeenCalled()
    consoleErrorSpy.mockRestore()
  })

  it('a downstream bug in the post-success duplicate-match check is never mislabeled as a recognition failure (narrowed try/catch, Quick 260822-qzy)', async () => {
    const malformedIngredient = {
      ...FIXTURE_INGREDIENTS[0]!,
      id: 'aaaaaaaa-9999-9999-9999-999999999999',
      // Stand-in for a downstream data bug — findIngredientMatch's
      // `i.name.trim()` throws a TypeError on a null name, but only AFTER
      // recognizeBottle.mutateAsync has already resolved successfully.
      name: null as unknown as string,
    }
    stubFetch({
      recognizeResponse: 'success',
      ingredients: [...FIXTURE_INGREDIENTS, malformedIngredient],
    })
    renderTab()

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    // The button's onClick never awaits handleUsePhoto, so the downstream
    // throw becomes a genuinely unhandled promise rejection — that's this
    // test's whole point (proving the narrowed try/catch structurally
    // cannot catch it). `window.addEventListener('unhandledrejection', ...)`
    // is the correct app-level signal to assert against, but Vitest's own
    // Node-level `process.on('unhandledRejection', ...)` tracking (which
    // decides the test-run's exit code) is a separate listener entirely and
    // is NOT silenced by `preventDefault()` on the jsdom window event —
    // temporarily detaching Vitest's own process-level listener (and
    // restoring it in `finally`) is the only way to keep this intentional
    // rejection from failing the overall run.
    window.addEventListener('unhandledrejection', (e) => e.preventDefault(), { once: true })
    // apps/barback has no @types/node (browser app, no new devDependency
    // added for this quick task) — `process` is only reached via
    // `globalThis` with a minimal local type for the handful of
    // EventEmitter methods actually used here.
    type NodeProcessLike = {
      listeners: (event: string) => Array<(...args: unknown[]) => void>
      removeAllListeners: (event: string) => void
      once: (event: string, listener: (...args: unknown[]) => void) => void
      on: (event: string, listener: (...args: unknown[]) => void) => void
    }
    const nodeProcess = (globalThis as unknown as { process: NodeProcessLike }).process
    const originalRejectionListeners = nodeProcess.listeners('unhandledRejection')
    nodeProcess.removeAllListeners('unhandledRejection')
    nodeProcess.once('unhandledRejection', () => {})

    try {
      await screen.findByText('Havana Club')

      selectPhoto()
      fireEvent.click(await screen.findByRole('button', { name: 'Use this photo' }))

      // Confirms the recognize call itself resolved before the downstream
      // throw — the loading state clears normally.
      await waitFor(() =>
        expect(screen.queryByText('Recognizing bottle...')).not.toBeInTheDocument(),
      )
      // The mutation's own isPending-false commit and handleUsePhoto's own
      // post-await continuation (where the downstream throw happens) land
      // in separate React commits — yield back to the microtask queue once
      // more so any further state updates the continuation schedules have
      // a chance to flush before asserting the final, settled DOM.
      await new Promise((resolve) => setTimeout(resolve, 50))

      expect(
        screen.queryByText("Couldn't recognize this bottle. Please enter details manually."),
      ).not.toBeInTheDocument()

      // The narrower catch block was never entered for this downstream bug
      // — console.error was never called with the genuine-failure
      // diagnostic.
      const failureLogCalls = consoleErrorSpy.mock.calls.filter(([first]) =>
        typeof first === 'string' && first.includes('handleUsePhoto'),
      )
      expect(failureLogCalls).toHaveLength(0)
    } finally {
      nodeProcess.removeAllListeners('unhandledRejection')
      originalRejectionListeners.forEach((listener) =>
        nodeProcess.on('unhandledRejection', listener),
      )
      consoleErrorSpy.mockRestore()
    }
  })

  it('tapping "Retake" on the preview screen discards the photo and re-opens the file picker without ever opening AddEditIngredientView (D-03)', async () => {
    stubFetch()
    renderTab()

    await screen.findByText('Havana Club')

    selectPhoto()
    await screen.findByRole('button', { name: 'Use this photo' })

    const fileInput = document.querySelector('input[type="file"][capture]') as HTMLInputElement
    const clickSpy = vi.spyOn(fileInput, 'click').mockImplementation(() => {})

    fireEvent.click(screen.getByRole('button', { name: 'Retake' }))

    expect(screen.queryByRole('button', { name: 'Use this photo' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument()
    expect(clickSpy).toHaveBeenCalledTimes(1)

    clickSpy.mockRestore()
  })

  it('tapping the preview screen\'s Back button (before "Use this photo") discards the photo and returns to the list without ever calling recognize', async () => {
    const fetchMock = stubFetch()
    renderTab()

    await screen.findByText('Havana Club')

    selectPhoto()
    await screen.findByRole('button', { name: 'Use this photo' })

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))

    expect(await screen.findByText('Havana Club')).toBeInTheDocument()
    expect(
      fetchMock.mock.calls.some(([url]) => url === '/api/bottles/recognize'),
    ).toBe(false)
  })

  it('a manual "Add Ingredient" after a completed scan never inherits stale prefilled/banner state', async () => {
    stubFetch({ recognizeResponse: 'success' })
    renderTab()

    await screen.findByText('Havana Club')

    selectPhoto()
    fireEvent.click(await screen.findByRole('button', { name: 'Use this photo' }))
    await screen.findByDisplayValue('Bacardi Superior')

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    await screen.findByText('Havana Club')

    fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }))

    expect(await screen.findByLabelText('Name')).toHaveValue('')
    expect(screen.queryByText('Low confidence — please double-check these fields')).not.toBeInTheDocument()
    expect(
      screen.queryByText("Couldn't recognize this bottle. Please enter details manually."),
    ).not.toBeInTheDocument()
  })

  it('a recognition matching an existing ingredient (case-insensitive) lands on the duplicate-confirmation screen instead of the add form (BOTTLE-01)', async () => {
    stubFetch({
      recognizeResponse: 'success',
      ingredients: [...FIXTURE_INGREDIENTS, FIXTURE_MATCHING_NOT_IN_STOCK],
    })
    renderTab()

    await screen.findByText('Havana Club')

    selectPhoto()
    fireEvent.click(await screen.findByRole('button', { name: 'Use this photo' }))

    expect(
      await screen.findByText('This bottle is already in your inventory'),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument()
  })

  it('"Mark in stock" from the duplicate-confirmation screen sends PATCH /api/ingredients/:id/stock with { inStock: true } for the matched id', async () => {
    const fetchMock = stubFetch({
      recognizeResponse: 'success',
      ingredients: [...FIXTURE_INGREDIENTS, FIXTURE_MATCHING_NOT_IN_STOCK],
    })
    renderTab()

    await screen.findByText('Havana Club')

    selectPhoto()
    fireEvent.click(await screen.findByRole('button', { name: 'Use this photo' }))
    await screen.findByText('This bottle is already in your inventory')

    fireEvent.click(screen.getByRole('button', { name: /Mark in stock/ }))

    await screen.findByText('Havana Club')

    const stockCall = fetchMock.mock.calls.find(
      ([url]) => url === `/api/ingredients/${FIXTURE_MATCHING_NOT_IN_STOCK.id}/stock`,
    )
    expect(stockCall).toBeDefined()
    const [, init] = stockCall!
    expect(init?.method).toBe('PATCH')
    expect(JSON.parse(init?.body as string)).toEqual({ inStock: true })
  })

  it('when the matched ingredient is already in stock, the duplicate-confirmation screen shows a no-op state and sends no PATCH .../stock request', async () => {
    const fetchMock = stubFetch({
      recognizeResponse: 'success',
      ingredients: [...FIXTURE_INGREDIENTS, FIXTURE_MATCHING_IN_STOCK],
    })
    renderTab()

    await screen.findByText('Havana Club')

    selectPhoto()
    fireEvent.click(await screen.findByRole('button', { name: 'Use this photo' }))

    expect(
      await screen.findByText('This bottle is already in your inventory'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Mark in stock/ })).not.toBeInTheDocument()
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).endsWith('/stock')),
    ).toBe(false)
  })

  it('"Add as new anyway" from the duplicate-confirmation screen proceeds to the same prefilled add form a non-duplicate scan would show', async () => {
    stubFetch({
      recognizeResponse: 'success',
      ingredients: [...FIXTURE_INGREDIENTS, FIXTURE_MATCHING_NOT_IN_STOCK],
    })
    renderTab()

    await screen.findByText('Havana Club')

    selectPhoto()
    fireEvent.click(await screen.findByRole('button', { name: 'Use this photo' }))
    await screen.findByText('This bottle is already in your inventory')

    fireEvent.click(screen.getByRole('button', { name: 'Add as new anyway' }))

    expect(await screen.findByLabelText('Name')).toHaveValue('Bacardi Superior')
  })

  // Quick 260822-qzy
  it('a fuzzy-only match (no exact match) lands on the duplicate-confirmation screen with uncertain copy', async () => {
    stubFetch({
      recognizeResponse: 'success',
      ingredients: [...FIXTURE_INGREDIENTS, FIXTURE_MATCHING_FUZZY_ONLY],
    })
    renderTab()

    await screen.findByText('Havana Club')

    selectPhoto()
    fireEvent.click(await screen.findByRole('button', { name: 'Use this photo' }))

    expect(
      await screen.findByText('This might be Bacardi Superior Rum, already in your inventory'),
    ).toBeInTheDocument()
    expect(
      screen.queryByText('This bottle is already in your inventory'),
    ).not.toBeInTheDocument()
  })

  it('when both an exact match and a fuzzy-only candidate technically apply, the exact match always wins', async () => {
    stubFetch({
      recognizeResponse: 'success',
      ingredients: [
        ...FIXTURE_INGREDIENTS,
        FIXTURE_MATCHING_FUZZY_ONLY,
        FIXTURE_MATCHING_NOT_IN_STOCK,
      ],
    })
    renderTab()

    await screen.findByText('Havana Club')

    selectPhoto()
    fireEvent.click(await screen.findByRole('button', { name: 'Use this photo' }))

    expect(
      await screen.findByText('This bottle is already in your inventory'),
    ).toBeInTheDocument()
    expect(
      screen.queryByText('This might be Bacardi Superior Rum, already in your inventory'),
    ).not.toBeInTheDocument()
  })
})
