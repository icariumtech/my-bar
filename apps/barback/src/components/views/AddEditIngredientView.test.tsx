import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Ingredient, RecognizeBottleOutput } from '@my-bar/shared'
import { AddEditIngredientView } from './AddEditIngredientView.js'

// jsdom has no Worker global; heic2any's module top-level references it at
// import time (not just call time), so the import itself throws unless
// mocked here — matches IngredientsTab.test.tsx/imageConversion.test.ts's
// same mock-at-the-module-boundary approach. The retake-photo tests below
// use a plain JPEG File, so convertAndRotatePhoto's HEIC branch is never
// actually exercised.
vi.mock('heic2any', () => ({
  default: vi.fn(),
}))

// convertAndRotatePhoto unconditionally enters the canvas resize/rotate
// pass. jsdom has no real canvas/Image decoder, so without these stubs
// `new Image()` never fires onload for a data: URI and the promise hangs
// forever — matches IngredientsTab.test.tsx's same browser-API-boundary
// mocking approach.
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
  vi.stubGlobal('Image', MockImage as unknown as typeof Image)
}

const FIXTURE_CATEGORY = { id: '11111111-1111-1111-1111-111111111111', name: 'Rum' }

const FIXTURE_INGREDIENT_RESPONSE: Ingredient = {
  id: '22222222-2222-2222-2222-222222222222',
  name: 'Bacardi Superior',
  categoryId: FIXTURE_CATEGORY.id,
  categoryName: FIXTURE_CATEGORY.name,
  note: null,
  inStock: true,
}

// Edit-mode fixture with abv/volume/tastingNotes/notes/productPhoto all
// already set (mirrors a real ingredient that went through the Phase 8
// backfill) — used to cover the "bug fix" case: the form must render and
// preserve an already-stored productPhoto, not just a fresh scan's.
const FIXTURE_INGREDIENT_WITH_PHOTO: Ingredient = {
  id: '33333333-3333-3333-3333-333333333333',
  name: 'Averna',
  categoryId: FIXTURE_CATEGORY.id,
  categoryName: FIXTURE_CATEGORY.name,
  note: null,
  inStock: true,
  abv: '29%',
  volume: '750ml',
  tastingNotes: 'Bittersweet and herbal',
  notes: 'Made in Sicily',
  productPhoto: 'ZXhpc3RpbmctcGhvdG8=',
}

// Base fields every RecognizeBottleOutput fixture below needs — kept
// minimal and overridden per test via spread.
const BASE_WEB_LOOKUP_RESULT: RecognizeBottleOutput = {
  name: 'Bacardi Superior',
  categoryId: FIXTURE_CATEGORY.id,
  suggestedCategoryName: 'Rum',
  confidence: 0.9,
  webSearchPerformed: false,
  webResultsFound: false,
}

function stubFetch() {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'

    if (url === '/api/categories' && method === 'GET') {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => [FIXTURE_CATEGORY],
      } as Response)
    }
    if (url === '/api/categories' && method === 'POST') {
      // Echoes back whatever name the request sent, mirroring
      // CategoryPicker.test.tsx's own stubFetch precedent.
      return Promise.resolve({
        ok: true,
        status: 201,
        json: async () => ({
          id: '55555555-5555-5555-5555-555555555555',
          name: JSON.parse(init!.body as string).name,
        }),
      } as Response)
    }
    // Quick 260828-mem: AddEditIngredientView now calls useIngredients()
    // unconditionally on mount for the duplicate-name warning.
    if (url === '/api/ingredients' && method === 'GET') {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => [FIXTURE_INGREDIENT_RESPONSE, FIXTURE_INGREDIENT_WITH_PHOTO],
      } as Response)
    }
    if (url === '/api/ingredients' && method === 'POST') {
      return Promise.resolve({
        ok: true,
        status: 201,
        json: async () => FIXTURE_INGREDIENT_RESPONSE,
      } as Response)
    }
    if (url === `/api/ingredients/${FIXTURE_INGREDIENT_WITH_PHOTO.id}` && method === 'PATCH') {
      const patch = JSON.parse((init?.body as string) ?? '{}')
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ ...FIXTURE_INGREDIENT_WITH_PHOTO, ...patch }),
      } as Response)
    }
    if (url === `/api/ingredients/${FIXTURE_INGREDIENT_WITH_PHOTO.id}` && method === 'DELETE') {
      return Promise.resolve({ ok: true, status: 204 } as Response)
    }
    if (url === '/api/bottles/process-photo' && method === 'POST') {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ productPhoto: 'cmV0YWtlbi1waG90bw==' }),
      } as Response)
    }

    return Promise.reject(new Error(`Unhandled fetch in test: ${method} ${url}`))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderView(props: {
  ingredient?: Ingredient
  onBack: () => void
  prefilled?: Partial<{
    name: string
    categoryId: string
    abv: string
    volume: string
    tastingNotes: string
    notes: string
  }>
  confidenceWarning?: boolean
  recognitionError?: string
  suggestedCategoryName?: string
  webLookupResult?: RecognizeBottleOutput
  onSaved?: (ingredient: Ingredient) => void
}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <AddEditIngredientView {...props} />
    </QueryClientProvider>,
  )
}

describe('AddEditIngredientView', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('renders no role="dialog" element and does render a "← Back" button (D-26: not Modal-wrapped)', () => {
    stubFetch()
    renderView({ onBack: vi.fn() })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Back/ })).toBeInTheDocument()
  })

  it('clicking "← Back" without submitting calls onBack and does not call either mutation', () => {
    const fetchMock = stubFetch()
    const onBack = vi.fn()
    renderView({ onBack })

    fireEvent.click(screen.getByRole('button', { name: /Back/ }))

    expect(onBack).toHaveBeenCalledTimes(1)
    expect(
      fetchMock.mock.calls.some(
        ([, init]) => (init as RequestInit | undefined)?.method === 'POST',
      ),
    ).toBe(false)
    expect(
      fetchMock.mock.calls.some(
        ([, init]) => (init as RequestInit | undefined)?.method === 'PATCH',
      ),
    ).toBe(false)
  })

  it("submitting a valid new ingredient calls useCreateIngredient's mutation and then onBack", async () => {
    const fetchMock = stubFetch()
    const onBack = vi.fn()
    renderView({ onBack })

    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Bacardi Superior' },
    })

    // Type a partial (not exact) match — the AutoComplete input's own
    // display wrapper carries a `title` attribute mirroring whatever raw
    // text is typed, so typing the category's exact full name would make
    // that wrapper's title collide with the real dropdown option's title
    // once categories finish loading, making `findByTitle` ambiguous.
    // `findByTitle` polls, so this also naturally waits out
    // CategoryPicker's own useCategories() fetch before a match is found.
    const combobox = screen.getByRole('combobox')
    fireEvent.change(combobox, { target: { value: 'Ru' } })
    fireEvent.click(await screen.findByTitle('Rum'))

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) =>
            url === '/api/ingredients' && (init as RequestInit | undefined)?.method === 'POST',
        ),
      ).toBe(true)
    })
    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1))
  })

  it('calls onSaved with the newly created ingredient right before onBack, on a successful create (quick 260826-ord)', async () => {
    const fetchMock = stubFetch()
    const onBack = vi.fn()
    const onSaved = vi.fn()
    renderView({ onBack, onSaved })

    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Bacardi Superior' },
    })

    const combobox = screen.getByRole('combobox')
    fireEvent.change(combobox, { target: { value: 'Ru' } })
    fireEvent.click(await screen.findByTitle('Rum'))

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) =>
            url === '/api/ingredients' && (init as RequestInit | undefined)?.method === 'POST',
        ),
      ).toBe(true)
    })
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(FIXTURE_INGREDIENT_RESPONSE))
    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1))
  })

  it('never calls onSaved on a successful edit-mode submit (quick 260826-ord)', async () => {
    const onBack = vi.fn()
    const onSaved = vi.fn()
    stubFetch()
    renderView({ ingredient: FIXTURE_INGREDIENT_WITH_PHOTO, onBack, onSaved })

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1))
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('prefills Name/ABV/Volume/Tasting Notes fields from `prefilled` when no `ingredient` prop is present (BOTTLE-03, D-08/D-09)', () => {
    stubFetch()
    renderView({
      onBack: vi.fn(),
      prefilled: {
        name: 'Bacardi Superior',
        categoryId: FIXTURE_CATEGORY.id,
        abv: '40%',
        volume: '750ml',
        tastingNotes: 'Light, oaky',
      },
    })

    expect(screen.getByLabelText('Name')).toHaveValue('Bacardi Superior')
    expect(screen.getByLabelText('ABV')).toHaveValue('40%')
    expect(screen.getByLabelText('Volume/Size')).toHaveValue('750ml')
    expect(screen.getByLabelText('Tasting Notes')).toHaveValue('Light, oaky')
  })

  it('confirms the old single Note field is genuinely gone, not just relabeled', () => {
    stubFetch()
    renderView({ onBack: vi.fn() })

    expect(screen.queryByLabelText('Note')).not.toBeInTheDocument()
  })

  it('renders the low-confidence warning banner when confidenceWarning is true (D-08)', () => {
    stubFetch()
    renderView({ onBack: vi.fn(), confidenceWarning: true })

    expect(
      screen.getByText('Low confidence — please double-check these fields'),
    ).toBeInTheDocument()
  })

  it('renders the recognition-error alert and leaves the form empty for manual entry (BOTTLE-04)', () => {
    stubFetch()
    renderView({ onBack: vi.fn(), recognitionError: 'anything' })

    expect(
      screen.getByText("Couldn't recognize this bottle. Please enter details manually."),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveValue('')
    expect(screen.getByLabelText('ABV')).toHaveValue('')
  })

  it('dismissing the confidenceWarning Alert does not clear an in-progress edit to Name', () => {
    stubFetch()
    const { container } = renderView({ onBack: vi.fn(), confidenceWarning: true })

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'My Typed Value' } })

    const closeButton = container.querySelector('.ant-alert-close-icon')
    expect(closeButton).not.toBeNull()
    fireEvent.click(closeButton as Element)

    expect(screen.getByLabelText('Name')).toHaveValue('My Typed Value')
  })

  it('when prefilled.categoryId is absent and suggestedCategoryName is provided, pre-populates the Category field without committing any category, and blocks Save until the owner acts', async () => {
    const fetchMock = stubFetch()
    renderView({
      onBack: vi.fn(),
      prefilled: { name: 'Del Maguey Vida', volume: '750ml' },
      suggestedCategoryName: 'Mezcal',
    })

    expect(screen.getByRole('combobox')).toHaveValue('Mezcal')

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    expect(await screen.findByText('Category is required')).toBeInTheDocument()
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) =>
          url === '/api/ingredients' && (init as RequestInit | undefined)?.method === 'POST',
      ),
    ).toBe(false)
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) =>
          url === '/api/categories' && (init as RequestInit | undefined)?.method === 'POST',
      ),
    ).toBe(false)
  })

  it("the owner can approve the pre-typed suggestion via the existing '+ Add' action, then save (approve-as-is)", async () => {
    const fetchMock = stubFetch()
    renderView({
      onBack: vi.fn(),
      prefilled: { name: 'Del Maguey Vida', volume: '750ml' },
      suggestedCategoryName: 'Mezcal',
    })

    const combobox = screen.getByRole('combobox')
    fireEvent.mouseDown(combobox)
    fireEvent.click(await screen.findByTitle('+ Add "Mezcal"'))

    // handleSelect's CREATE_OPTION_VALUE branch awaits createCategory's
    // mutateAsync before calling onChange — the categoryId field commits
    // asynchronously, a beat after this click event handler returns. Retry
    // the Save click until the field is valid and the ingredient POST
    // actually fires, rather than assuming a single synchronous click
    // lands after an async commit.
    await waitFor(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) =>
            url === '/api/ingredients' && (init as RequestInit | undefined)?.method === 'POST',
        ),
      ).toBe(true)
    })

    const createCall = fetchMock.mock.calls.find(
      ([url, init]) =>
        url === '/api/categories' && (init as RequestInit | undefined)?.method === 'POST',
    )
    const ingredientCall = fetchMock.mock.calls.find(
      ([url, init]) =>
        url === '/api/ingredients' && (init as RequestInit | undefined)?.method === 'POST',
    )
    expect(createCall).toBeDefined()
    expect(ingredientCall).toBeDefined()
    // stubFetch's POST /api/categories branch always returns this fixed id.
    const createdId = '55555555-5555-5555-5555-555555555555'
    const ingredientBody = JSON.parse((ingredientCall![1] as RequestInit).body as string) as {
      categoryId: string
    }
    expect(ingredientBody.categoryId).toBe(createdId)
  })

  it('the owner can edit the pre-typed suggestion into a different new name before creating it (edit-then-create)', async () => {
    const fetchMock = stubFetch()
    renderView({
      onBack: vi.fn(),
      prefilled: { name: 'Del Maguey Vida', volume: '750ml' },
      suggestedCategoryName: 'Mezcal',
    })

    const combobox = screen.getByRole('combobox')
    fireEvent.change(combobox, { target: { value: 'Mezcal Joven' } })

    expect(await screen.findByTitle('+ Add "Mezcal Joven"')).toBeInTheDocument()
    expect(screen.queryByTitle('+ Add "Mezcal"')).not.toBeInTheDocument()

    fireEvent.click(await screen.findByTitle('+ Add "Mezcal Joven"'))
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => {
      const createCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          url === '/api/categories' && (init as RequestInit | undefined)?.method === 'POST',
      )
      expect(createCall).toBeDefined()
      expect(JSON.parse((createCall![1] as RequestInit).body as string)).toEqual({
        name: 'Mezcal Joven',
      })
    })
  })

  it('the owner can clear the pre-typed suggestion and pick a different existing category instead (pick existing)', async () => {
    const fetchMock = stubFetch()
    renderView({
      onBack: vi.fn(),
      prefilled: { name: 'Del Maguey Vida', volume: '750ml' },
      suggestedCategoryName: 'Mezcal',
    })

    // Type a partial (not exact) match — same reasoning as the pre-existing
    // "submitting a valid new ingredient" test above: typing the exact full
    // category name would make the AutoComplete's own display-wrapper title
    // collide with the real dropdown option's title, making findByTitle
    // ambiguous.
    const combobox = screen.getByRole('combobox')
    fireEvent.change(combobox, { target: { value: 'Ru' } })
    fireEvent.click(await screen.findByTitle('Rum'))

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => {
      const ingredientCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          url === '/api/ingredients' && (init as RequestInit | undefined)?.method === 'POST',
      )
      expect(ingredientCall).toBeDefined()
      const ingredientBody = JSON.parse((ingredientCall![1] as RequestInit).body as string) as {
        categoryId: string
      }
      expect(ingredientBody.categoryId).toBe(FIXTURE_CATEGORY.id)
    })
  })

  // Phase 8, D-01/D-08/D-09/D-10 — reconciliation, source badge, product photo

  it('renders a reconciliation Alert for ABV when webVerified.abv differs from prefilled.abv, and clicking the web value updates the ABV field (D-01)', () => {
    stubFetch()
    renderView({
      onBack: vi.fn(),
      prefilled: { name: 'Woodford', categoryId: FIXTURE_CATEGORY.id, abv: '43%' },
      webLookupResult: {
        ...BASE_WEB_LOOKUP_RESULT,
        webSearchPerformed: true,
        webResultsFound: true,
        webVerified: { abv: '45.2%' },
      },
    })

    expect(screen.getByText('Different ABV values found')).toBeInTheDocument()
    expect(screen.getByText('Label: 43%')).toBeInTheDocument()
    expect(screen.getByText('Web: 45.2%')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Web: 45.2%'))

    expect(screen.getByLabelText('ABV')).toHaveValue('45.2%')
  })

  it('renders no reconciliation Alert for a field when webVerified matches the label value', () => {
    stubFetch()
    renderView({
      onBack: vi.fn(),
      prefilled: { name: 'Woodford', categoryId: FIXTURE_CATEGORY.id, abv: '43%' },
      webLookupResult: {
        ...BASE_WEB_LOOKUP_RESULT,
        webSearchPerformed: true,
        webResultsFound: true,
        webVerified: { abv: '43%' },
      },
    })

    expect(screen.queryByText('Different ABV values found')).not.toBeInTheDocument()
  })

  it('renders "Verified online" when the scan\'s web search ran, found results, and did not error (D-10)', () => {
    stubFetch()
    renderView({
      onBack: vi.fn(),
      prefilled: { name: 'Woodford', categoryId: FIXTURE_CATEGORY.id },
      webLookupResult: {
        ...BASE_WEB_LOOKUP_RESULT,
        webSearchPerformed: true,
        webSearchError: undefined,
        webResultsFound: true,
      },
    })

    expect(screen.getByText('Verified online')).toBeInTheDocument()
  })

  it('renders "Label only" when the scan\'s web search errored (D-10)', () => {
    stubFetch()
    renderView({
      onBack: vi.fn(),
      prefilled: { name: 'Woodford', categoryId: FIXTURE_CATEGORY.id },
      webLookupResult: {
        ...BASE_WEB_LOOKUP_RESULT,
        webSearchPerformed: true,
        webSearchError: 'too_many_requests',
        webResultsFound: true,
      },
    })

    expect(screen.getByText('Label only')).toBeInTheDocument()
    expect(screen.queryByText('Verified online')).not.toBeInTheDocument()
  })

  it('renders no badge when webLookupResult is undefined', () => {
    stubFetch()
    renderView({
      onBack: vi.fn(),
      prefilled: { name: 'Woodford', categoryId: FIXTURE_CATEGORY.id },
    })

    expect(screen.queryByText('Verified online')).not.toBeInTheDocument()
    expect(screen.queryByText('Label only')).not.toBeInTheDocument()
  })

  it('renders a fetched product photo when webLookupResult.productPhoto is present (D-06 display)', () => {
    stubFetch()
    renderView({
      onBack: vi.fn(),
      prefilled: { name: 'Woodford', categoryId: FIXTURE_CATEGORY.id },
      webLookupResult: {
        ...BASE_WEB_LOOKUP_RESULT,
        productPhoto: 'ZmFrZS1waG90bw==',
      },
    })

    const img = screen.getByAltText('Product photo') as HTMLImageElement
    expect(img).toBeInTheDocument()
    expect(img.src).toContain('data:image/jpeg;base64,ZmFrZS1waG90bw==')
  })

  it('renders no product photo when webLookupResult.productPhoto is absent', () => {
    stubFetch()
    renderView({
      onBack: vi.fn(),
      prefilled: { name: 'Woodford', categoryId: FIXTURE_CATEGORY.id },
    })

    expect(screen.queryByAltText('Product photo')).not.toBeInTheDocument()
  })

  // Bug fix: this field was previously never populated in edit mode, so an
  // already-saved ingredient's own stored photo silently never rendered —
  // only a fresh scan's webLookupResult.productPhoto did.
  it('renders the ingredient\'s own stored productPhoto in edit mode (no fresh scan)', () => {
    stubFetch()
    renderView({ ingredient: FIXTURE_INGREDIENT_WITH_PHOTO, onBack: vi.fn() })

    const img = screen.getByAltText('Product photo') as HTMLImageElement
    expect(img).toBeInTheDocument()
    expect(img.src).toContain('data:image/jpeg;base64,ZXhpc3RpbmctcGhvdG8=')
  })

  it('preserves an already-stored productPhoto through a plain Save-with-no-changes in edit mode', async () => {
    const fetchMock = stubFetch()
    const onBack = vi.fn()
    renderView({ ingredient: FIXTURE_INGREDIENT_WITH_PHOTO, onBack })

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1))
    const patchCall = fetchMock.mock.calls.find(
      ([url, init]) =>
        url === `/api/ingredients/${FIXTURE_INGREDIENT_WITH_PHOTO.id}` &&
        (init as RequestInit | undefined)?.method === 'PATCH',
    )
    expect(patchCall).toBeDefined()
    const body = JSON.parse((patchCall?.[1] as RequestInit).body as string)
    expect(body.productPhoto).toBe('ZXhpc3RpbmctcGhvdG8=')
  })

  // Owner-requested: tapping the photo in edit mode retakes it, processed
  // server-side the same way a fresh scan's photo is (AI-cropped/resized).
  it('retaking the photo in edit mode uploads it, processes it, and updates the preview + form field', async () => {
    stubCanvasAndImage()
    const fetchMock = stubFetch()
    renderView({ ingredient: FIXTURE_INGREDIENT_WITH_PHOTO, onBack: vi.fn() })

    fireEvent.click(screen.getByRole('button', { name: 'Retake photo' }))
    const fileInput = document.querySelector('input[type="file"][capture]') as HTMLInputElement
    fireEvent.change(fileInput, {
      target: { files: [new File(['fake-bytes'], 'bottle.jpg', { type: 'image/jpeg' })] },
    })

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/bottles/process-photo',
        expect.objectContaining({ method: 'POST' }),
      ),
    )

    const img = (await screen.findByAltText('Product photo')) as HTMLImageElement
    await waitFor(() => expect(img.src).toContain('data:image/jpeg;base64,cmV0YWtlbi1waG90bw=='))

    // Save should now submit the newly retaken photo, not the old one.
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
    await waitFor(() => {
      const patchCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          url === `/api/ingredients/${FIXTURE_INGREDIENT_WITH_PHOTO.id}` &&
          (init as RequestInit | undefined)?.method === 'PATCH',
      )
      expect(patchCall).toBeDefined()
      const body = JSON.parse((patchCall?.[1] as RequestInit).body as string)
      expect(body.productPhoto).toBe('cmV0YWtlbi1waG90bw==')
    })
  })

  it('does not render a photo as clickable/retakeable in add (create) mode', () => {
    stubFetch()
    renderView({
      onBack: vi.fn(),
      prefilled: { name: 'Woodford', categoryId: FIXTURE_CATEGORY.id },
      webLookupResult: { ...BASE_WEB_LOOKUP_RESULT, productPhoto: 'ZmFrZS1waG90bw==' },
    })

    expect(screen.queryByRole('button', { name: 'Retake photo' })).not.toBeInTheDocument()
  })

  it('does not render a Delete button in add (create) mode', () => {
    stubFetch()
    renderView({ onBack: vi.fn() })

    expect(screen.queryByRole('button', { name: /Delete/i })).not.toBeInTheDocument()
  })

  // Delete moved here from the list row (IngredientRow) — only reachable
  // once already in edit mode, matching the tap-row-to-view/edit flow.
  it('renders a Delete button in edit mode; confirming it calls DELETE and onBack', async () => {
    const fetchMock = stubFetch()
    const onBack = vi.fn()
    renderView({ ingredient: FIXTURE_INGREDIENT_WITH_PHOTO, onBack })

    fireEvent.click(screen.getByRole('button', { name: /Delete/i }))

    // antd Modal.confirm renders into a portal — its own "Delete" confirm
    // button is a second element with the same accessible name as the
    // trigger, so scope to the dialog role to disambiguate.
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1))
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) =>
          url === `/api/ingredients/${FIXTURE_INGREDIENT_WITH_PHOTO.id}` &&
          (init as RequestInit | undefined)?.method === 'DELETE',
      ),
    ).toBe(true)
  })

  describe('duplicate name warning (quick 260828-mem)', () => {
    it('shows a warning when the typed name matches an existing ingredient (add mode)', async () => {
      stubFetch()
      renderView({ onBack: vi.fn() })

      fireEvent.change(screen.getByLabelText('Name'), {
        target: { value: 'Bacardi Superior' },
      })

      expect(
        await screen.findByText(/Bacardi Superior.*already exists/),
      ).toBeInTheDocument()
    })

    it('does not warn against an ingredient\'s own unchanged name in edit mode (self-exclusion)', async () => {
      stubFetch()
      renderView({ ingredient: FIXTURE_INGREDIENT_WITH_PHOTO, onBack: vi.fn() })

      await screen.findByDisplayValue('Averna')
      await waitFor(() => expect(screen.queryByText(/already exists/)).not.toBeInTheDocument())
    })

    it('matches case-insensitively and trims surrounding whitespace', async () => {
      stubFetch()
      renderView({ onBack: vi.fn() })

      fireEvent.change(screen.getByLabelText('Name'), {
        target: { value: '  bacardi superior  ' },
      })

      expect(
        await screen.findByText(/Bacardi Superior.*already exists/),
      ).toBeInTheDocument()
    })

    it('shows no warning when the typed name matches no existing ingredient', async () => {
      stubFetch()
      renderView({ onBack: vi.fn() })

      fireEvent.change(screen.getByLabelText('Name'), {
        target: { value: 'Totally New Ingredient' },
      })

      await waitFor(() => expect(screen.queryByText(/already exists/)).not.toBeInTheDocument())
    })
  })
})
