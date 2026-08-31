import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type {
  Category,
  Glassware,
  Ingredient,
  Recipe,
  RecipeExtractionResponse,
  Tag,
} from '@my-bar/shared'
import { AddEditRecipeView } from './AddEditRecipeView.js'

// RECIPE-AI-03 (Plan 07-04 Task 2): jsdom has no Worker global; heic2any's
// module top-level references it at import time, so the import itself
// throws unless mocked here — matches IngredientsTab.test.tsx's identical
// mock-at-the-module-boundary approach. Every fixture photo below is a
// plain JPEG, so convertAndRotatePhoto's HEIC branch is never exercised.
vi.mock('heic2any', () => ({
  default: vi.fn(),
}))

// jsdom has no real canvas/Image decoder — without these stubs,
// convertAndRotatePhoto's canvas resize/rotate pass hangs forever waiting
// on `new Image()`'s onload, matching IngredientsTab.test.tsx's identical
// browser-API-boundary stub.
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

// Real File fixture — a hidden <input type="file"> only accepts a real File
// object via fireEvent.change's `files` override, jsdom doesn't stub this.
function fixturePhotoFile() {
  return new File(['fake-bytes'], 'recipe-card.jpg', { type: 'image/jpeg' })
}

function selectRecipePhoto(source: 'camera' | 'library' = 'camera') {
  const fileInput = document.querySelector(
    source === 'camera' ? 'input[type="file"][capture]' : 'input[type="file"]:not([capture])',
  ) as HTMLInputElement
  fireEvent.change(fileInput, { target: { files: [fixturePhotoFile()] } })
}

// Re-implements RecipeForm.test.tsx's three prior cases (G-02-6 regression
// guards) against AddEditRecipeView, updated for the new picker components:
// the recipe-ingredient line's category-or-specific-ingredient field is now
// the combined IngredientPicker (grouped AutoComplete, select a category
// option) instead of the old plain category <Select>, and glassware is now
// GlasswarePicker (AutoComplete) instead of the old GlasswareSelector
// <Select>. Interaction pattern (mousedown to open, click the rendered
// option by title — the dropdown's role="option" elements are a
// virtualization-only accessibility mirror with no click handler) carried
// over unchanged from RecipeForm.test.tsx/IngredientPicker.test.tsx.

const fixtureCategory: Category = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Spirits',
}

const fixtureIngredient: Ingredient = {
  id: '55555555-5555-5555-5555-555555555555',
  name: 'Bombay Sapphire',
  categoryId: fixtureCategory.id,
  categoryName: fixtureCategory.name,
  note: null,
  inStock: true,
}

const fixtureGlassware: Glassware = {
  id: '22222222-2222-2222-2222-222222222222',
  name: 'Coupe',
}

// Quick 260826-ord: id returned by the full-screen ingredient-creation
// flow's mocked POST /api/ingredients — mirrors IngredientPicker.test.tsx's
// own createdIngredientId fixture shape.
const createdIngredientId = '66666666-6666-6666-6666-666666666666'

const fixtureTags: Tag[] = [
  { id: '77777777-7777-7777-7777-777777777777', name: 'Gin', group: 'spirit' },
  { id: '88888888-8888-8888-8888-888888888888', name: 'Citrus', group: 'flavor' },
]

const fixtureRecipeResponse: Recipe = {
  id: '33333333-3333-3333-3333-333333333333',
  name: 'Test Cocktail',
  ingredients: [
    {
      id: '44444444-4444-4444-4444-444444444444',
      categoryId: fixtureCategory.id,
      categoryName: fixtureCategory.name,
      ingredientId: null,
      requiresSpecific: false,
      ingredientName: null,
      status: 'green',
      alternativeIngredientName: null,
      quantity: '2',
      unit: 'oz',
      displayOrder: 0,
    },
  ],
  method: ['Shake and strain'],
  glasswareId: fixtureGlassware.id,
  glasswareName: fixtureGlassware.name,
  garnish: null,
  description: null,
  tags: [],
  overallStatus: 'green',
  missingCategoryIds: [],
  missingCategoryNames: [],
  createdAt: new Date(),
  updatedAt: new Date(),
}

// Quick 260828-mem: a second recipe distinct from fixtureRecipeResponse
// (which itself doubles as the edit-mode self-exclusion fixture, name
// "Test Cocktail") — used by the duplicate-name warning tests below.
const fixtureOtherRecipe: Recipe = {
  ...fixtureRecipeResponse,
  id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  name: 'Old Fashioned',
}

let capturedBody:
  | {
      ingredients: { unit?: string; ingredientId?: string | null; requiresSpecific?: boolean }[]
      glasswareId?: string
      description?: string
      tagIds?: string[]
    }
  | undefined

// RECIPE-AI-02/03 (Plan 07-04): a mocked successful extraction response,
// shared by both the URL and photo test paths since both entry points
// consume the exact same RecipeExtractionResponse shape and prefill logic.
const fixtureExtractionResponse: RecipeExtractionResponse = {
  prefill: {
    name: 'Whiskey Sour',
    ingredients: [
      {
        categoryId: fixtureCategory.id,
        suggestedCategoryName: fixtureCategory.name,
        quantity: '2',
        unit: 'oz',
      },
    ],
    method: ['Shake with ice', 'Strain into a rocks glass'],
    garnish: 'Cherry',
  },
  lowConfidenceFields: ['garnish'],
}

// options.urlExtraction/photoExtraction let individual tests opt a mocked
// extraction endpoint into 'success' (returns fixtureExtractionResponse) or
// 'fail' (mocked 500) — endpoints are always registered so every test can
// hit them, but tests that never trigger extraction simply never call them.
function stubFetch(
  recipeResponse: Recipe = fixtureRecipeResponse,
  options: {
    urlExtraction?: 'success' | 'fail'
    photoExtraction?: 'success' | 'fail'
    // Quick 260826-kzq: same success/fail-toggle convention as
    // urlExtraction/photoExtraction above, for the new From Text path.
    textExtraction?: 'success' | 'fail'
    // Task 3 (RECIPE-AI-04/D-06): lets individual tests exercise a specific
    // lowConfidenceFields combination without needing a new fixture per
    // test — overrides fixtureExtractionResponse entirely when present.
    urlExtractionResponse?: RecipeExtractionResponse
    // Quick 260826-kzq: analogous override for the From Text path.
    textExtractionResponse?: RecipeExtractionResponse
  } = {},
) {
  // Quick 260828-mem: tracks ingredients created via the POST branch below
  // so a subsequent GET /api/ingredients reflects them — mirrors real
  // server behavior. Needed because AddEditIngredientView now calls
  // useIngredients() unconditionally on mount (this quick task's own
  // change), which makes it an active query observer during the
  // full-screen ingredient-creation flow; useCreateIngredient's onSettled
  // invalidation now finds that active observer and triggers a real
  // refetch mid-flow (previously a no-op with nothing mounted to refetch)
  // — a static GET response would silently drop the newly created
  // ingredient from that refetch and break the "auto-resolves the
  // triggering row" test below.
  const createdIngredientsFromPost: Ingredient[] = []

  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'

    if (url === '/api/recipes/extract-from-url' && method === 'POST') {
      if (options.urlExtraction === 'fail') {
        return Promise.resolve({
          ok: false,
          status: 500,
          statusText: 'Internal Server Error',
          json: async () => ({ error: 'Extraction failed' }),
        } as Response)
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => options.urlExtractionResponse ?? fixtureExtractionResponse,
      } as Response)
    }

    if (url === '/api/recipes/extract-from-photo' && method === 'POST') {
      if (options.photoExtraction === 'fail') {
        return Promise.resolve({
          ok: false,
          status: 500,
          statusText: 'Internal Server Error',
          json: async () => ({ error: 'Extraction failed' }),
        } as Response)
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => fixtureExtractionResponse,
      } as Response)
    }

    if (url === '/api/recipes/extract-from-text' && method === 'POST') {
      if (options.textExtraction === 'fail') {
        return Promise.resolve({
          ok: false,
          status: 500,
          statusText: 'Internal Server Error',
          json: async () => ({ error: 'Extraction failed' }),
        } as Response)
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => options.textExtractionResponse ?? fixtureExtractionResponse,
      } as Response)
    }

    if (url === '/api/categories' && method === 'GET') {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => [fixtureCategory],
      } as Response)
    }

    if (url === '/api/ingredients' && method === 'GET') {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => [fixtureIngredient, ...createdIngredientsFromPost],
      } as Response)
    }

    // Quick 260828-mem: AddEditRecipeView now calls useRecipes()
    // unconditionally on mount for the duplicate-name warning — a fixed
    // two-item list is sufficient for all four new tests, since
    // fixtureRecipeResponse itself ("Test Cocktail") doubles as the
    // self-exclusion test's own edit-mode record.
    if (url === '/api/recipes' && method === 'GET') {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => [fixtureRecipeResponse, fixtureOtherRecipe],
      } as Response)
    }

    // Quick 260826-ord: backs the full-screen AddEditIngredientView's create
    // submit when triggered from a recipe ingredient row's "+ Add new
    // ingredient" — echoes back the request body's name/categoryId, mirrors
    // IngredientPicker.test.tsx's own POST /api/ingredients stub shape.
    if (url === '/api/ingredients' && method === 'POST') {
      const body = JSON.parse(init!.body as string) as { name: string; categoryId: string }
      const createdIngredient: Ingredient = {
        id: createdIngredientId,
        name: body.name,
        categoryId: body.categoryId,
        categoryName: fixtureCategory.name,
        note: null,
        inStock: true,
      }
      createdIngredientsFromPost.push(createdIngredient)
      return Promise.resolve({
        ok: true,
        status: 201,
        json: async () => createdIngredient,
      } as Response)
    }

    if (url === '/api/glassware' && method === 'GET') {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => [fixtureGlassware],
      } as Response)
    }

    if (url === '/api/tags' && method === 'GET') {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => fixtureTags,
      } as Response)
    }

    if (url === '/api/recipes' && method === 'POST') {
      capturedBody = JSON.parse(init!.body as string)
      return Promise.resolve({
        ok: true,
        status: 201,
        json: async () => recipeResponse,
      } as Response)
    }

    if (url === `/api/recipes/${recipeResponse.id}` && method === 'PATCH') {
      capturedBody = JSON.parse(init!.body as string)
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => recipeResponse,
      } as Response)
    }

    return Promise.reject(new Error(`Unhandled fetch in test: ${method} ${url}`))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderView(recipe?: Recipe, onBack: () => void = vi.fn()) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <AddEditRecipeView recipe={recipe} onBack={onBack} />
    </QueryClientProvider>,
  )
}

// GlasswarePicker/TagPicker are both rendered unconditionally, so
// /api/glassware and /api/tags fetch at mount. IngredientPicker only mounts
// once a row exists (IngredientListForm deliberately does not auto-seed a
// row — RECIPE-01's `.min(1)` requires real owner-entered data), so
// /api/categories and /api/ingredients only fetch after "Add Ingredient" is
// clicked — waited for separately inside fillBaseRecipe below, not here.
async function waitForReferenceDataLoaded(fetchMock: ReturnType<typeof stubFetch>) {
  await waitFor(() => {
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/glassware')).toBe(true)
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/tags')).toBe(true)
  })
}

async function waitForIngredientPickerDataLoaded(fetchMock: ReturnType<typeof stubFetch>) {
  await waitFor(() => {
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/categories')).toBe(true)
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/ingredients')).toBe(true)
  })
}

// Fills name + one ingredient row (category via IngredientPicker/qty/unit)
// + one method step. Does NOT touch glassware — callers select it
// separately when needed. Combobox DOM order: [0] IngredientPicker (row 0),
// [1] UnitDropdown (row 0), [2] GlasswarePicker.
async function fillBaseRecipe(fetchMock: ReturnType<typeof stubFetch>) {
  fireEvent.change(screen.getByLabelText('Recipe Name'), {
    target: { value: 'Test Cocktail' },
  })

  fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
  await waitForIngredientPickerDataLoaded(fetchMock)

  let comboboxes = screen.getAllByRole('combobox')
  fireEvent.mouseDown(comboboxes[0])
  fireEvent.click(await screen.findByTitle(fixtureCategory.name))

  fireEvent.change(screen.getByPlaceholderText('Qty'), { target: { value: '2' } })

  comboboxes = screen.getAllByRole('combobox')
  fireEvent.mouseDown(comboboxes[1])
  fireEvent.click(await screen.findByTitle('oz'))

  fireEvent.click(screen.getByRole('button', { name: /Add Step/ }))
  fireEvent.change(screen.getByPlaceholderText('Step 1'), {
    target: { value: 'Shake and strain' },
  })
}

describe('AddEditRecipeView', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    capturedBody = undefined
  })

  it('renders no role="dialog" element and does render a "Back" button', async () => {
    stubFetch()
    renderView()

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()
  })

  it(
    'submits the selected unit as its real value, not undefined (G-02-6)',
    async () => {
      const fetchMock = stubFetch()
      renderView()
      await waitForReferenceDataLoaded(fetchMock)

      await fillBaseRecipe(fetchMock)

      fireEvent.click(screen.getByRole('button', { name: 'Save Recipe' }))

      await waitFor(() => expect(capturedBody).toBeDefined())
      expect(capturedBody!.ingredients[0].unit).toBe('oz')
    },
    // fillBaseRecipe chains several sequential waitFor/findByTitle polls;
    // passes in ~700ms locally but has twice exceeded vitest's 5000ms
    // default under CI's concurrent `pnpm -r test` load (2026-08-31 runs
    // 33404368822, rerun 99598197214) — not a logic failure.
    10000,
  )

  it('submits tsp as its real value, and tbsp/top are present as selectable UnitDropdown options', async () => {
    const fetchMock = stubFetch()
    renderView()
    await waitForReferenceDataLoaded(fetchMock)

    fireEvent.change(screen.getByLabelText('Recipe Name'), {
      target: { value: 'Test Cocktail' },
    })

    fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
    await waitForIngredientPickerDataLoaded(fetchMock)

    let comboboxes = screen.getAllByRole('combobox')
    fireEvent.mouseDown(comboboxes[0])
    fireEvent.click(await screen.findByTitle(fixtureCategory.name))

    fireEvent.change(screen.getByPlaceholderText('Qty'), { target: { value: '2' } })

    comboboxes = screen.getAllByRole('combobox')
    fireEvent.mouseDown(comboboxes[1])
    expect(await screen.findByTitle('tbsp')).toBeInTheDocument()
    expect(await screen.findByTitle('top')).toBeInTheDocument()
    fireEvent.click(await screen.findByTitle('tsp'))

    fireEvent.click(screen.getByRole('button', { name: /Add Step/ }))
    fireEvent.change(screen.getByPlaceholderText('Step 1'), {
      target: { value: 'Shake and strain' },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Save Recipe' }))

    await waitFor(() => expect(capturedBody).toBeDefined())
    expect(capturedBody!.ingredients[0].unit).toBe('tsp')
  })

  it('submits the selected glasswareId as its real value, not undefined (G-02-6)', async () => {
    const fetchMock = stubFetch()
    renderView()
    await waitForReferenceDataLoaded(fetchMock)

    await fillBaseRecipe(fetchMock)

    const comboboxes = screen.getAllByRole('combobox')
    fireEvent.mouseDown(comboboxes[2])
    fireEvent.click(await screen.findByTitle(fixtureGlassware.name))

    fireEvent.click(screen.getByRole('button', { name: 'Save Recipe' }))

    await waitFor(() => expect(capturedBody).toBeDefined())
    expect(capturedBody!.glasswareId).toBe(fixtureGlassware.id)
  })

  it("shows the server's real validation message in the save-failure Alert, not the generic connection copy (G-02-6)", async () => {
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'

      if (url === '/api/categories' && method === 'GET') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => [fixtureCategory],
        } as Response)
      }
      if (url === '/api/ingredients' && method === 'GET') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => [fixtureIngredient],
        } as Response)
      }
      if (url === '/api/glassware' && method === 'GET') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => [fixtureGlassware],
        } as Response)
      }
      if (url === '/api/tags' && method === 'GET') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => fixtureTags,
        } as Response)
      }
      // Quick 260828-mem: AddEditRecipeView now calls useRecipes()
      // unconditionally on mount — an empty list is sufficient here since
      // this pre-existing test doesn't exercise duplicate-name matching.
      if (url === '/api/recipes' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [] } as Response)
      }
      if (url === '/api/recipes' && method === 'POST') {
        return Promise.resolve({
          ok: false,
          status: 400,
          statusText: 'Bad Request',
          json: async () => ({ error: 'Recipe name is required' }),
        } as Response)
      }
      return Promise.reject(new Error(`Unhandled fetch in test: ${method} ${url}`))
    })
    vi.stubGlobal('fetch', fetchMock)

    renderView()
    await waitForReferenceDataLoaded(fetchMock)
    await fillBaseRecipe(fetchMock)

    fireEvent.click(screen.getByRole('button', { name: 'Save Recipe' }))

    expect(await screen.findByText('Recipe name is required')).toBeInTheDocument()
    expect(
      screen.queryByText("Couldn't save recipe — check your connection and try again."),
    ).not.toBeInTheDocument()
  })

  it('selecting a specific ingredient (not just a category) sends ingredientId/requiresSpecific: true in the POST body', async () => {
    const fetchMock = stubFetch()
    renderView()
    await waitForReferenceDataLoaded(fetchMock)

    fireEvent.change(screen.getByLabelText('Recipe Name'), {
      target: { value: 'Test Cocktail' },
    })

    fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
    await waitForIngredientPickerDataLoaded(fetchMock)

    let comboboxes = screen.getAllByRole('combobox')
    fireEvent.mouseDown(comboboxes[0])
    fireEvent.click(
      await screen.findByTitle(`${fixtureIngredient.name} (${fixtureCategory.name})`),
    )

    fireEvent.change(screen.getByPlaceholderText('Qty'), { target: { value: '2' } })

    comboboxes = screen.getAllByRole('combobox')
    fireEvent.mouseDown(comboboxes[1])
    fireEvent.click(await screen.findByTitle('oz'))

    fireEvent.click(screen.getByRole('button', { name: /Add Step/ }))
    fireEvent.change(screen.getByPlaceholderText('Step 1'), {
      target: { value: 'Shake and strain' },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Save Recipe' }))

    await waitFor(() => expect(capturedBody).toBeDefined())
    expect(capturedBody!.ingredients[0].ingredientId).toBe(fixtureIngredient.id)
    expect(capturedBody!.ingredients[0].requiresSpecific).toBe(true)
  })

  it('editing a recipe with 2 tags and a description pre-fills both fields from the server response', async () => {
    const editRecipe: Recipe = {
      ...fixtureRecipeResponse,
      description: 'A smooth, sippable classic.',
      tags: fixtureTags,
    }
    const fetchMock = stubFetch(editRecipe)
    renderView(editRecipe)
    await waitForReferenceDataLoaded(fetchMock)

    expect(
      await screen.findByDisplayValue('A smooth, sippable classic.'),
    ).toBeInTheDocument()

    for (const tag of fixtureTags) {
      expect(await screen.findByTitle(tag.name)).toBeInTheDocument()
    }
  })

  it('re-saving an edited recipe unchanged round-trips the same tagIds/description back (D-40/D-33)', async () => {
    const editRecipe: Recipe = {
      ...fixtureRecipeResponse,
      description: 'A smooth, sippable classic.',
      tags: fixtureTags,
    }
    const fetchMock = stubFetch(editRecipe)
    renderView(editRecipe)
    await waitForReferenceDataLoaded(fetchMock)
    await screen.findByDisplayValue('A smooth, sippable classic.')

    fireEvent.click(screen.getByRole('button', { name: 'Save Recipe' }))

    await waitFor(() => expect(capturedBody).toBeDefined())
    expect(capturedBody!.description).toBe('A smooth, sippable classic.')
    expect([...capturedBody!.tagIds!].sort()).toEqual(
      fixtureTags.map((t) => t.id).sort(),
    )
  })

  it('saves successfully with zero tags and an empty description (D-35/D-40 — both optional)', async () => {
    const fetchMock = stubFetch()
    const onBack = vi.fn()
    renderView(undefined, onBack)
    await waitForReferenceDataLoaded(fetchMock)

    await fillBaseRecipe(fetchMock)

    fireEvent.click(screen.getByRole('button', { name: 'Save Recipe' }))

    await waitFor(() => expect(onBack).toHaveBeenCalled())
    expect(
      screen.queryByText("Couldn't save recipe — check your connection and try again."),
    ).not.toBeInTheDocument()
    expect(capturedBody!.tagIds ?? []).toEqual([])
  })

  // RECIPE-AI-02/D-01/D-02 (Plan 07-04 Task 1): "From URL" is a
  // Popover-triggered action on this same form, never a Modal.
  it('renders no role="dialog" element for the From URL popover (D-02)', () => {
    stubFetch()
    renderView()

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('submitting a successful URL extraction prefills the form and closes the popover', async () => {
    const fetchMock = stubFetch(fixtureRecipeResponse, { urlExtraction: 'success' })
    renderView()
    await waitForReferenceDataLoaded(fetchMock)

    fireEvent.click(screen.getByRole('button', { name: /From URL/ }))
    fireEvent.change(screen.getByLabelText('Recipe URL'), {
      target: { value: 'https://example.com/recipe/whiskey-sour' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Fetch' }))

    expect(await screen.findByDisplayValue('Whiskey Sour')).toBeInTheDocument()
    // The popover closes on success — antd toggles the trigger's
    // `ant-popover-open` class based on the `open` prop, the reliable signal
    // here (rc-trigger freezes the popup content's own last-rendered DOM
    // while hidden rather than unmounting it, so checking the popup's own
    // contents for absence/staleness is not reliable in jsdom).
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /From URL/ })).not.toHaveClass(
        'ant-popover-open',
      ),
    )
    // urlValue is cleared too — re-opening forces a fresh render against
    // the now-cleared state.
    fireEvent.click(screen.getByRole('button', { name: /From URL/ }))
    expect(screen.getByLabelText('Recipe URL')).toHaveValue('')
  })

  it('the Fetch button is a no-op when the URL input is empty/whitespace-only', async () => {
    const fetchMock = stubFetch(fixtureRecipeResponse, { urlExtraction: 'success' })
    renderView()
    await waitForReferenceDataLoaded(fetchMock)

    fireEvent.click(screen.getByRole('button', { name: /From URL/ }))
    fireEvent.change(screen.getByLabelText('Recipe URL'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Fetch' }))

    expect(
      fetchMock.mock.calls.some(([url]) => url === '/api/recipes/extract-from-url'),
    ).toBe(false)
    // Quick 260826-luz: the new close-on-submit path must not fire on the
    // empty-value no-op — the popover stays open.
    expect(screen.getByRole('button', { name: /From URL/ })).toHaveClass('ant-popover-open')
  })

  it('a failed URL extraction shows a dismissible "Couldn\'t extract recipe" alert without clearing owner-typed fields', async () => {
    const fetchMock = stubFetch(fixtureRecipeResponse, { urlExtraction: 'fail' })
    renderView()
    await waitForReferenceDataLoaded(fetchMock)

    fireEvent.change(screen.getByLabelText('Recipe Name'), {
      target: { value: 'My Own Recipe Name' },
    })

    fireEvent.click(screen.getByRole('button', { name: /From URL/ }))
    fireEvent.change(screen.getByLabelText('Recipe URL'), {
      target: { value: 'https://example.com/not-a-recipe' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Fetch' }))

    expect(await screen.findByText("Couldn't extract recipe")).toBeInTheDocument()
    expect(screen.getByDisplayValue('My Own Recipe Name')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'close' }))
    expect(screen.queryByText("Couldn't extract recipe")).not.toBeInTheDocument()
  })

  // Scan Photo doesn't exist until Task 2 — this test only covers Import
  // from URL + Save Recipe here; Task 2 adds a parallel test covering the
  // Scan Photo button once it exists.
  it('disables From URL and Save Recipe while a URL extraction is in flight', async () => {
    let resolveExtraction: (() => void) | undefined
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (url === '/api/categories' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureCategory] } as Response)
      }
      if (url === '/api/ingredients' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureIngredient] } as Response)
      }
      if (url === '/api/glassware' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureGlassware] } as Response)
      }
      if (url === '/api/tags' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => fixtureTags } as Response)
      }
      // Quick 260828-mem: AddEditRecipeView now calls useRecipes()
      // unconditionally on mount — an empty list is sufficient here since
      // none of these pre-existing tests exercise duplicate-name matching.
      if (url === '/api/recipes' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [] } as Response)
      }
      if (url === '/api/recipes/extract-from-url' && method === 'POST') {
        return new Promise<Response>((resolve) => {
          resolveExtraction = () =>
            resolve({ ok: true, status: 200, json: async () => fixtureExtractionResponse } as Response)
        })
      }
      return Promise.reject(new Error(`Unhandled fetch in test: ${method} ${url}`))
    })
    vi.stubGlobal('fetch', fetchMock)

    renderView()
    await waitForReferenceDataLoaded(fetchMock)

    fireEvent.click(screen.getByRole('button', { name: /From URL/ }))
    fireEvent.change(screen.getByLabelText('Recipe URL'), {
      target: { value: 'https://example.com/recipe/whiskey-sour' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Fetch' }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Save Recipe' })).toBeDisabled())
    expect(screen.getByRole('button', { name: /From URL/ })).toBeDisabled()

    resolveExtraction?.()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save Recipe' })).not.toBeDisabled())
  })

  // Quick 260826-luz: the From URL popover must close the instant Fetch is
  // clicked (before the extraction resolves) so the busy row (Spin +
  // Cancel, quick 260826-go7) is visible/reachable underneath — not only
  // once the request finally settles, which is what the plain "closes the
  // popover" test above already covers for the success path.
  it('closes the From URL popover immediately when Fetch is clicked, before the extraction resolves', async () => {
    let resolveExtraction: (() => void) | undefined
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (url === '/api/categories' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureCategory] } as Response)
      }
      if (url === '/api/ingredients' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureIngredient] } as Response)
      }
      if (url === '/api/glassware' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureGlassware] } as Response)
      }
      if (url === '/api/tags' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => fixtureTags } as Response)
      }
      // Quick 260828-mem: AddEditRecipeView now calls useRecipes()
      // unconditionally on mount — an empty list is sufficient here since
      // none of these pre-existing tests exercise duplicate-name matching.
      if (url === '/api/recipes' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [] } as Response)
      }
      if (url === '/api/recipes/extract-from-url' && method === 'POST') {
        return new Promise<Response>((resolve) => {
          resolveExtraction = () =>
            resolve({ ok: true, status: 200, json: async () => fixtureExtractionResponse } as Response)
        })
      }
      return Promise.reject(new Error(`Unhandled fetch in test: ${method} ${url}`))
    })
    vi.stubGlobal('fetch', fetchMock)

    renderView()
    await waitForReferenceDataLoaded(fetchMock)

    fireEvent.click(screen.getByRole('button', { name: /From URL/ }))
    fireEvent.change(screen.getByLabelText('Recipe URL'), {
      target: { value: 'https://example.com/recipe/whiskey-sour' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Fetch' }))

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /From URL/ })).not.toHaveClass(
        'ant-popover-open',
      ),
    )
    // Still pending — proves the popover closed before the request
    // resolved, not merely after.
    expect(screen.getByRole('button', { name: 'Save Recipe' })).toBeDisabled()

    resolveExtraction?.()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save Recipe' })).not.toBeDisabled())
  })

  // Quick 260826-go7: clicking Cancel during an in-flight URL extraction
  // must unblock the form immediately (before the deferred fetch ever
  // resolves), and a later-arriving stale response must be discarded.
  it('clicking Cancel during a URL extraction immediately re-enables the form and discards a later-arriving stale result', async () => {
    let resolveExtraction: (() => void) | undefined
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (url === '/api/categories' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureCategory] } as Response)
      }
      if (url === '/api/ingredients' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureIngredient] } as Response)
      }
      if (url === '/api/glassware' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureGlassware] } as Response)
      }
      if (url === '/api/tags' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => fixtureTags } as Response)
      }
      // Quick 260828-mem: AddEditRecipeView now calls useRecipes()
      // unconditionally on mount — an empty list is sufficient here since
      // none of these pre-existing tests exercise duplicate-name matching.
      if (url === '/api/recipes' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [] } as Response)
      }
      if (url === '/api/recipes/extract-from-url' && method === 'POST') {
        return new Promise<Response>((resolve) => {
          resolveExtraction = () =>
            resolve({ ok: true, status: 200, json: async () => fixtureExtractionResponse } as Response)
        })
      }
      return Promise.reject(new Error(`Unhandled fetch in test: ${method} ${url}`))
    })
    vi.stubGlobal('fetch', fetchMock)

    renderView()
    await waitForReferenceDataLoaded(fetchMock)

    fireEvent.click(screen.getByRole('button', { name: /From URL/ }))
    fireEvent.change(screen.getByLabelText('Recipe URL'), {
      target: { value: 'https://example.com/recipe/whiskey-sour' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Fetch' }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Save Recipe' })).toBeDisabled())

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    // reset() flips isPending back to false, but @tanstack/react-query's
    // notifyManager batches the resulting store-change notification via a
    // scheduleFn (setTimeout 0), not synchronously — so this still needs a
    // waitFor, unlike a plain useState update. Critically, this happens
    // BEFORE resolveExtraction() is ever called below: the form unblocks
    // without waiting for the in-flight network request to settle.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Save Recipe' })).not.toBeDisabled(),
    )
    expect(screen.getByRole('button', { name: /From URL/ })).not.toBeDisabled()

    resolveExtraction?.()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(screen.queryByDisplayValue('Whiskey Sour')).not.toBeInTheDocument()
    expect(screen.queryByText("Couldn't extract recipe")).not.toBeInTheDocument()
  })

  // Quick 260826-kzq: "From Text" — pastes raw recipe text through the same
  // Claude structured-extraction + prefill pipeline as URL/photo, mirroring
  // the URL-flow tests above exactly.
  function openTextPopoverAndType(text: string) {
    fireEvent.click(screen.getByRole('button', { name: /From Text/ }))
    fireEvent.change(screen.getByLabelText('Recipe Text'), { target: { value: text } })
  }

  it('submitting a successful text extraction prefills the form and closes the popover', async () => {
    const fetchMock = stubFetch(fixtureRecipeResponse, { textExtraction: 'success' })
    renderView()
    await waitForReferenceDataLoaded(fetchMock)

    openTextPopoverAndType('Margarita: 2oz tequila, 1oz lime juice, shake and strain.')
    fireEvent.click(screen.getByRole('button', { name: 'Extract' }))

    expect(await screen.findByDisplayValue('Whiskey Sour')).toBeInTheDocument()
    // Same popover-close signal the URL test above uses — antd toggles the
    // trigger's `ant-popover-open` class based on the `open` prop.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /From Text/ })).not.toHaveClass('ant-popover-open'),
    )
    // textValue is cleared too — re-opening forces a fresh render against
    // the now-cleared state.
    fireEvent.click(screen.getByRole('button', { name: /From Text/ }))
    expect(screen.getByLabelText('Recipe Text')).toHaveValue('')
  })

  it('the Extract button is a no-op when the text input is empty/whitespace-only', async () => {
    const fetchMock = stubFetch(fixtureRecipeResponse, { textExtraction: 'success' })
    renderView()
    await waitForReferenceDataLoaded(fetchMock)

    openTextPopoverAndType('   ')
    fireEvent.click(screen.getByRole('button', { name: 'Extract' }))

    expect(
      fetchMock.mock.calls.some(([url]) => url === '/api/recipes/extract-from-text'),
    ).toBe(false)
    // Quick 260826-luz: the new close-on-submit path must not fire on the
    // empty-value no-op — the popover stays open.
    expect(screen.getByRole('button', { name: /From Text/ })).toHaveClass('ant-popover-open')
  })

  it("a failed text extraction shows a dismissible \"Couldn't extract recipe\" alert without clearing owner-typed fields", async () => {
    const fetchMock = stubFetch(fixtureRecipeResponse, { textExtraction: 'fail' })
    renderView()
    await waitForReferenceDataLoaded(fetchMock)

    fireEvent.change(screen.getByLabelText('Recipe Name'), {
      target: { value: 'My Own Recipe Name' },
    })

    openTextPopoverAndType('Some pasted text that will fail extraction.')
    fireEvent.click(screen.getByRole('button', { name: 'Extract' }))

    expect(await screen.findByText("Couldn't extract recipe")).toBeInTheDocument()
    expect(screen.getByDisplayValue('My Own Recipe Name')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'close' }))
    expect(screen.queryByText("Couldn't extract recipe")).not.toBeInTheDocument()
  })

  it('disables From URL, Scan Photo, From Text, and Save Recipe while a text extraction is in flight', async () => {
    let resolveExtraction: (() => void) | undefined
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (url === '/api/categories' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureCategory] } as Response)
      }
      if (url === '/api/ingredients' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureIngredient] } as Response)
      }
      if (url === '/api/glassware' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureGlassware] } as Response)
      }
      if (url === '/api/tags' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => fixtureTags } as Response)
      }
      // Quick 260828-mem: AddEditRecipeView now calls useRecipes()
      // unconditionally on mount — an empty list is sufficient here since
      // none of these pre-existing tests exercise duplicate-name matching.
      if (url === '/api/recipes' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [] } as Response)
      }
      if (url === '/api/recipes/extract-from-text' && method === 'POST') {
        return new Promise<Response>((resolve) => {
          resolveExtraction = () =>
            resolve({ ok: true, status: 200, json: async () => fixtureExtractionResponse } as Response)
        })
      }
      return Promise.reject(new Error(`Unhandled fetch in test: ${method} ${url}`))
    })
    vi.stubGlobal('fetch', fetchMock)

    renderView()
    await waitForReferenceDataLoaded(fetchMock)

    openTextPopoverAndType('Margarita: 2oz tequila, 1oz lime juice.')
    fireEvent.click(screen.getByRole('button', { name: 'Extract' }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Save Recipe' })).toBeDisabled())
    expect(screen.getByRole('button', { name: /From URL/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Scan Photo/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /From Text/ })).toBeDisabled()

    resolveExtraction?.()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save Recipe' })).not.toBeDisabled())
  })

  // Quick 260826-luz: mirrors the From URL version above — the From Text
  // popover must close the instant Extract is clicked, before the
  // extraction resolves, so the Cancel button (previously hidden entirely
  // underneath the open From Text popover's taller content) becomes
  // visible/reachable.
  it('closes the From Text popover immediately when Extract is clicked, before the extraction resolves', async () => {
    let resolveExtraction: (() => void) | undefined
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (url === '/api/categories' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureCategory] } as Response)
      }
      if (url === '/api/ingredients' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureIngredient] } as Response)
      }
      if (url === '/api/glassware' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureGlassware] } as Response)
      }
      if (url === '/api/tags' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => fixtureTags } as Response)
      }
      // Quick 260828-mem: AddEditRecipeView now calls useRecipes()
      // unconditionally on mount — an empty list is sufficient here since
      // none of these pre-existing tests exercise duplicate-name matching.
      if (url === '/api/recipes' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [] } as Response)
      }
      if (url === '/api/recipes/extract-from-text' && method === 'POST') {
        return new Promise<Response>((resolve) => {
          resolveExtraction = () =>
            resolve({ ok: true, status: 200, json: async () => fixtureExtractionResponse } as Response)
        })
      }
      return Promise.reject(new Error(`Unhandled fetch in test: ${method} ${url}`))
    })
    vi.stubGlobal('fetch', fetchMock)

    renderView()
    await waitForReferenceDataLoaded(fetchMock)

    openTextPopoverAndType('Margarita: 2oz tequila, 1oz lime juice.')
    fireEvent.click(screen.getByRole('button', { name: 'Extract' }))

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /From Text/ })).not.toHaveClass(
        'ant-popover-open',
      ),
    )
    // Still pending — proves the popover closed before the request
    // resolved, not merely after.
    expect(screen.getByRole('button', { name: 'Save Recipe' })).toBeDisabled()

    resolveExtraction?.()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save Recipe' })).not.toBeDisabled())
  })

  it('clicking Cancel during a text extraction immediately re-enables the form and discards a later-arriving stale result', async () => {
    let resolveExtraction: (() => void) | undefined
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (url === '/api/categories' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureCategory] } as Response)
      }
      if (url === '/api/ingredients' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureIngredient] } as Response)
      }
      if (url === '/api/glassware' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureGlassware] } as Response)
      }
      if (url === '/api/tags' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => fixtureTags } as Response)
      }
      // Quick 260828-mem: AddEditRecipeView now calls useRecipes()
      // unconditionally on mount — an empty list is sufficient here since
      // none of these pre-existing tests exercise duplicate-name matching.
      if (url === '/api/recipes' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [] } as Response)
      }
      if (url === '/api/recipes/extract-from-text' && method === 'POST') {
        return new Promise<Response>((resolve) => {
          resolveExtraction = () =>
            resolve({ ok: true, status: 200, json: async () => fixtureExtractionResponse } as Response)
        })
      }
      return Promise.reject(new Error(`Unhandled fetch in test: ${method} ${url}`))
    })
    vi.stubGlobal('fetch', fetchMock)

    renderView()
    await waitForReferenceDataLoaded(fetchMock)

    openTextPopoverAndType('Margarita: 2oz tequila, 1oz lime juice.')
    fireEvent.click(screen.getByRole('button', { name: 'Extract' }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Save Recipe' })).toBeDisabled())

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Save Recipe' })).not.toBeDisabled(),
    )
    expect(screen.getByRole('button', { name: /From Text/ })).not.toBeDisabled()

    resolveExtraction?.()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(screen.queryByDisplayValue('Whiskey Sour')).not.toBeInTheDocument()
    expect(screen.queryByText("Couldn't extract recipe")).not.toBeInTheDocument()
  })

  it("the Cancel button uses antd's danger styling", async () => {
    let resolveExtraction: (() => void) | undefined
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (url === '/api/categories' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureCategory] } as Response)
      }
      if (url === '/api/ingredients' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureIngredient] } as Response)
      }
      if (url === '/api/glassware' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureGlassware] } as Response)
      }
      if (url === '/api/tags' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => fixtureTags } as Response)
      }
      // Quick 260828-mem: AddEditRecipeView now calls useRecipes()
      // unconditionally on mount — an empty list is sufficient here since
      // none of these pre-existing tests exercise duplicate-name matching.
      if (url === '/api/recipes' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [] } as Response)
      }
      if (url === '/api/recipes/extract-from-url' && method === 'POST') {
        return new Promise<Response>((resolve) => {
          resolveExtraction = () =>
            resolve({ ok: true, status: 200, json: async () => fixtureExtractionResponse } as Response)
        })
      }
      return Promise.reject(new Error(`Unhandled fetch in test: ${method} ${url}`))
    })
    vi.stubGlobal('fetch', fetchMock)

    renderView()
    await waitForReferenceDataLoaded(fetchMock)

    fireEvent.click(screen.getByRole('button', { name: /From URL/ }))
    fireEvent.change(screen.getByLabelText('Recipe URL'), {
      target: { value: 'https://example.com/recipe/whiskey-sour' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Fetch' }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveClass('ant-btn-dangerous')

    resolveExtraction?.()
  })

  // RECIPE-AI-03 (Plan 07-04 Task 2): "Scan Photo" — camera/library capture
  // sharing the URL path's prefill/error handling.
  it('renders exactly one capture="environment" input (never toggled dynamically, D-02 precedent)', () => {
    stubFetch()
    renderView()

    expect(document.querySelectorAll('input[type="file"][capture]').length).toBe(1)
    expect(document.querySelectorAll('input[type="file"]').length).toBe(2)
  })

  it('clicking Scan Photo opens a Take Photo / Choose from Library choice popover', () => {
    stubFetch()
    renderView()

    fireEvent.click(screen.getByRole('button', { name: /Scan Photo/ }))

    expect(screen.getByRole('button', { name: 'Take Photo' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Choose from Library' })).toBeInTheDocument()
  })

  it('selecting a photo via the hidden camera input runs it through extraction and prefills the form', async () => {
    stubCanvasAndImage()
    const fetchMock = stubFetch(fixtureRecipeResponse, { photoExtraction: 'success' })
    renderView()
    await waitForReferenceDataLoaded(fetchMock)

    selectRecipePhoto('camera')

    expect(await screen.findByDisplayValue('Whiskey Sour')).toBeInTheDocument()
  })

  it('a failed mocked photo extraction shows the same "Couldn\'t extract recipe" alert as the URL path', async () => {
    stubCanvasAndImage()
    const fetchMock = stubFetch(fixtureRecipeResponse, { photoExtraction: 'fail' })
    renderView()
    await waitForReferenceDataLoaded(fetchMock)

    selectRecipePhoto('library')

    expect(await screen.findByText("Couldn't extract recipe")).toBeInTheDocument()
  })

  it('disables Scan Photo while a photo extraction is in flight', async () => {
    stubCanvasAndImage()
    let resolveExtraction: (() => void) | undefined
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (url === '/api/categories' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureCategory] } as Response)
      }
      if (url === '/api/ingredients' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureIngredient] } as Response)
      }
      if (url === '/api/glassware' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureGlassware] } as Response)
      }
      if (url === '/api/tags' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => fixtureTags } as Response)
      }
      // Quick 260828-mem: AddEditRecipeView now calls useRecipes()
      // unconditionally on mount — an empty list is sufficient here since
      // none of these pre-existing tests exercise duplicate-name matching.
      if (url === '/api/recipes' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [] } as Response)
      }
      if (url === '/api/recipes/extract-from-photo' && method === 'POST') {
        return new Promise<Response>((resolve) => {
          resolveExtraction = () =>
            resolve({ ok: true, status: 200, json: async () => fixtureExtractionResponse } as Response)
        })
      }
      return Promise.reject(new Error(`Unhandled fetch in test: ${method} ${url}`))
    })
    vi.stubGlobal('fetch', fetchMock)

    renderView()
    await waitForReferenceDataLoaded(fetchMock)

    selectRecipePhoto('camera')

    await waitFor(() => expect(screen.getByRole('button', { name: /Scan Photo/ })).toBeDisabled())
    expect(screen.getByRole('button', { name: /From URL/ })).toBeDisabled()

    resolveExtraction?.()
    await waitFor(() => expect(screen.getByRole('button', { name: /Scan Photo/ })).not.toBeDisabled())
  })

  // Quick 260826-go7: identical cancel-then-discard behavior for the photo
  // extraction path.
  it('clicking Cancel during a photo extraction immediately re-enables the form and discards a later-arriving stale result', async () => {
    stubCanvasAndImage()
    let resolveExtraction: (() => void) | undefined
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (url === '/api/categories' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureCategory] } as Response)
      }
      if (url === '/api/ingredients' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureIngredient] } as Response)
      }
      if (url === '/api/glassware' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [fixtureGlassware] } as Response)
      }
      if (url === '/api/tags' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => fixtureTags } as Response)
      }
      // Quick 260828-mem: AddEditRecipeView now calls useRecipes()
      // unconditionally on mount — an empty list is sufficient here since
      // none of these pre-existing tests exercise duplicate-name matching.
      if (url === '/api/recipes' && method === 'GET') {
        return Promise.resolve({ ok: true, status: 200, json: async () => [] } as Response)
      }
      if (url === '/api/recipes/extract-from-photo' && method === 'POST') {
        return new Promise<Response>((resolve) => {
          resolveExtraction = () =>
            resolve({ ok: true, status: 200, json: async () => fixtureExtractionResponse } as Response)
        })
      }
      return Promise.reject(new Error(`Unhandled fetch in test: ${method} ${url}`))
    })
    vi.stubGlobal('fetch', fetchMock)

    renderView()
    await waitForReferenceDataLoaded(fetchMock)

    selectRecipePhoto('camera')

    await waitFor(() => expect(screen.getByRole('button', { name: /Scan Photo/ })).toBeDisabled())

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    // See the URL-extraction cancel test above for why this needs a
    // waitFor (notifyManager batches the store-change notification via
    // setTimeout 0) — still happens well before resolveExtraction() below.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Scan Photo/ })).not.toBeDisabled(),
    )
    expect(screen.getByRole('button', { name: /From URL/ })).not.toBeDisabled()

    resolveExtraction?.()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(screen.queryByDisplayValue('Whiskey Sour')).not.toBeInTheDocument()
    expect(screen.queryByText("Couldn't extract recipe")).not.toBeInTheDocument()
  })

  // RECIPE-AI-04/D-06 (Plan 07-04 Task 3): per-field confidence flagging —
  // amber left border on flagged Form.Items, cleared centrally via the
  // Form's onFieldsChange the moment the owner edits that field.
  describe('per-field confidence flagging (D-06)', () => {
    const LOW_CONFIDENCE_BORDER_STYLE = { borderLeft: '2px solid #fbbf24' }

    function formItemFor(labelText: string) {
      return screen.getByText(labelText, { selector: 'label' }).closest('.ant-form-item') as HTMLElement
    }

    async function triggerUrlExtraction(response: RecipeExtractionResponse) {
      const fetchMock = stubFetch(fixtureRecipeResponse, { urlExtractionResponse: response })
      renderView()
      await waitForReferenceDataLoaded(fetchMock)

      fireEvent.click(screen.getByRole('button', { name: /From URL/ }))
      fireEvent.change(screen.getByLabelText('Recipe URL'), {
        target: { value: 'https://example.com/recipe/old-fashioned' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Fetch' }))
      await screen.findByDisplayValue(response.prefill.name)
    }

    const baseIngredient = {
      categoryId: fixtureCategory.id,
      suggestedCategoryName: fixtureCategory.name,
      quantity: '2',
      unit: 'oz' as const,
    }

    it('flags Recipe Name with an amber left border when lowConfidenceFields includes "name", clearing on edit', async () => {
      await triggerUrlExtraction({
        prefill: {
          name: 'Old Fashioned',
          ingredients: [baseIngredient],
          method: ['Stir with ice'],
        },
        lowConfidenceFields: ['name'],
      })

      expect(formItemFor('Recipe Name')).toHaveStyle(LOW_CONFIDENCE_BORDER_STYLE)

      fireEvent.change(screen.getByLabelText('Recipe Name'), { target: { value: 'New Name' } })

      expect(formItemFor('Recipe Name')).not.toHaveStyle(LOW_CONFIDENCE_BORDER_STYLE)
    })

    it('flags Method with an amber left border when lowConfidenceFields includes "method", clearing when any step is edited', async () => {
      await triggerUrlExtraction({
        prefill: {
          name: 'Old Fashioned',
          ingredients: [baseIngredient],
          method: ['Stir with ice'],
        },
        lowConfidenceFields: ['method'],
      })
      await screen.findByDisplayValue('Stir with ice')

      expect(formItemFor('Method')).toHaveStyle(LOW_CONFIDENCE_BORDER_STYLE)

      fireEvent.change(screen.getByDisplayValue('Stir with ice'), {
        target: { value: 'Stir well with ice' },
      })

      expect(formItemFor('Method')).not.toHaveStyle(LOW_CONFIDENCE_BORDER_STYLE)
    })

    it('flags Garnish with an amber left border when lowConfidenceFields includes "garnish", clearing on edit', async () => {
      // fixtureExtractionResponse already carries garnish: 'Cherry' +
      // lowConfidenceFields: ['garnish'].
      await triggerUrlExtraction(fixtureExtractionResponse)

      expect(formItemFor('Garnish')).toHaveStyle(LOW_CONFIDENCE_BORDER_STYLE)

      fireEvent.change(screen.getByDisplayValue('Cherry'), { target: { value: 'Orange twist' } })

      expect(formItemFor('Garnish')).not.toHaveStyle(LOW_CONFIDENCE_BORDER_STYLE)
    })

    it('passes an "ingredients.N" flag through to IngredientListForm, showing a "Low confidence" icon badge on that row', async () => {
      await triggerUrlExtraction({
        prefill: {
          name: 'Old Fashioned',
          ingredients: [baseIngredient],
          method: ['Stir with ice'],
        },
        lowConfidenceFields: ['ingredients.0'],
      })

      await waitFor(() =>
        expect(screen.getByRole('img', { name: 'Low confidence' })).toBeInTheDocument(),
      )
    })

    it("editing a flagged field clears ONLY that field's flag, leaving other simultaneously-flagged fields still flagged", async () => {
      await triggerUrlExtraction({
        prefill: {
          name: 'Old Fashioned',
          ingredients: [baseIngredient],
          method: ['Stir with ice'],
          garnish: 'Cherry',
        },
        lowConfidenceFields: ['name', 'garnish'],
      })

      expect(formItemFor('Recipe Name')).toHaveStyle(LOW_CONFIDENCE_BORDER_STYLE)
      expect(formItemFor('Garnish')).toHaveStyle(LOW_CONFIDENCE_BORDER_STYLE)

      fireEvent.change(screen.getByLabelText('Recipe Name'), { target: { value: 'New Name' } })

      expect(formItemFor('Recipe Name')).not.toHaveStyle(LOW_CONFIDENCE_BORDER_STYLE)
      expect(formItemFor('Garnish')).toHaveStyle(LOW_CONFIDENCE_BORDER_STYLE)
    })
  })

  // Quick 260826-ord: "+ Add new ingredient" on a recipe ingredient row now
  // opens a full-screen AddEditIngredientView (swapped in by AddEditRecipeView
  // itself, never unmounting) instead of IngredientPicker's old inline
  // mini-form, and auto-resolves the triggering row on save.
  describe('full-screen ingredient creation from a recipe row (quick 260826-ord)', () => {
    it('opens a full-screen Add Ingredient form prefilled with the typed name, and Back returns to the untouched in-progress recipe', async () => {
      const fetchMock = stubFetch()
      renderView()
      await waitForReferenceDataLoaded(fetchMock)
      await fillBaseRecipe(fetchMock)

      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))

      // Combobox DOM order after adding a second row: [0] row0
      // IngredientPicker, [1] row0 UnitDropdown, [2] row1 IngredientPicker.
      let comboboxes = screen.getAllByRole('combobox')
      const newRowCombobox = comboboxes[2]
      await userEvent.type(newRowCombobox, 'Lemon Juice')
      fireEvent.click(await screen.findByTitle('+ Add new ingredient "Lemon Juice"'))

      expect(screen.getByRole('heading', { name: 'Add Ingredient' })).toBeInTheDocument()
      expect(screen.getByLabelText('Name')).toHaveValue('Lemon Juice')
      expect(screen.queryByLabelText('Recipe Name')).not.toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: /Back/ }))

      expect(screen.getByLabelText('Recipe Name')).toHaveValue('Test Cocktail')
      comboboxes = screen.getAllByRole('combobox')
      expect(comboboxes[0]).toHaveValue(fixtureCategory.name)
      expect(comboboxes[2]).toHaveValue('')
    })

    it('saving the full-screen form auto-resolves the triggering row to the newly created ingredient', async () => {
      const fetchMock = stubFetch()
      renderView()
      await waitForReferenceDataLoaded(fetchMock)
      await fillBaseRecipe(fetchMock)

      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))

      let comboboxes = screen.getAllByRole('combobox')
      const newRowCombobox = comboboxes[2]
      await userEvent.type(newRowCombobox, 'Lemon Juice')
      fireEvent.click(await screen.findByTitle('+ Add new ingredient "Lemon Juice"'))

      expect(screen.getByRole('heading', { name: 'Add Ingredient' })).toBeInTheDocument()

      const categoryCombobox = screen.getByRole('combobox')
      fireEvent.mouseDown(categoryCombobox)
      fireEvent.click(await screen.findByTitle(fixtureCategory.name))

      fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

      expect(await screen.findByLabelText('Recipe Name')).toHaveValue('Test Cocktail')
      comboboxes = screen.getAllByRole('combobox')
      expect(comboboxes[0]).toHaveValue(fixtureCategory.name)
      await waitFor(() => expect(comboboxes[2]).toHaveValue('Lemon Juice'))
      // Quick task 260827-vi7: IngredientPicker no longer renders a
      // checkbox to observe requiresSpecific from the DOM — the row's
      // auto-resolution to the newly created (specific) ingredient is
      // fully verified by the combobox's displayed value above; the
      // underlying requiresSpecific: true commit is covered directly by
      // IngredientPicker.test.tsx / IngredientListForm.test.tsx.
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    })

    it('flags an unmatched extraction-suggested category as "Not in inventory", and the full-screen form prefills both Name and Category from it', async () => {
      const fetchMock = stubFetch(fixtureRecipeResponse, {
        urlExtractionResponse: {
          prefill: {
            name: 'Mezcal Sour',
            ingredients: [{ suggestedCategoryName: 'Mezcal', quantity: '2', unit: 'oz' }],
            method: ['Shake and strain'],
          },
          lowConfidenceFields: [],
        },
      })
      renderView()
      await waitForReferenceDataLoaded(fetchMock)

      fireEvent.click(screen.getByRole('button', { name: /From URL/ }))
      fireEvent.change(screen.getByLabelText('Recipe URL'), {
        target: { value: 'https://example.com/recipe/mezcal-sour' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Fetch' }))

      await screen.findByDisplayValue('Mezcal Sour')
      await waitForIngredientPickerDataLoaded(fetchMock)

      expect(screen.getByRole('img', { name: 'Not in inventory' })).toBeInTheDocument()
      const rowCombobox = screen.getAllByRole('combobox')[0]
      expect(rowCombobox).toHaveValue('Mezcal')

      fireEvent.mouseDown(rowCombobox)
      fireEvent.click(await screen.findByTitle('+ Add new ingredient "Mezcal"'))

      expect(screen.getByLabelText('Name')).toHaveValue('Mezcal')
      expect(screen.getByRole('combobox')).toHaveValue('Mezcal')
    })

    it('flags an unmatched specific ingredient name as "Not in inventory" even when its category matched (quick 260826-uw4)', async () => {
      const fetchMock = stubFetch(fixtureRecipeResponse, {
        urlExtractionResponse: {
          prefill: {
            name: 'Lillet Sour',
            ingredients: [
              {
                categoryId: fixtureCategory.id,
                suggestedCategoryName: fixtureCategory.name,
                suggestedIngredientName: 'Lillet Blanc',
                quantity: '2',
                unit: 'oz',
              },
            ],
            method: ['Shake and strain'],
          },
          lowConfidenceFields: [],
        },
      })
      renderView()
      await waitForReferenceDataLoaded(fetchMock)

      fireEvent.click(screen.getByRole('button', { name: /From URL/ }))
      fireEvent.change(screen.getByLabelText('Recipe URL'), {
        target: { value: 'https://example.com/recipe/lillet-sour' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Fetch' }))

      await screen.findByDisplayValue('Lillet Sour')
      await waitForIngredientPickerDataLoaded(fetchMock)

      // The row's category IS already committed (a real categoryId is set
      // on the prefill line), but nothing specific has been picked yet
      // (ingredientId is still null) — so per quick task 260827-n4d's fix,
      // IngredientPicker's picker priority shows the still-unresolved
      // suggestedIngredientName ('Lillet Blanc'), not the auto-matched
      // category name, until the owner actually picks something specific.
      // The "Not in inventory" badge and the picker's own displayed text
      // are now consistent with each other on this row (quick 260826-uw4's
      // core fix: a specific bottle can be genuinely missing even though
      // its category matched fine).
      expect(screen.getByRole('img', { name: 'Not in inventory' })).toBeInTheDocument()
      const rowCombobox = screen.getAllByRole('combobox')[0]
      expect(rowCombobox).toHaveValue('Lillet Blanc')
    })
  })

  describe('duplicate name warning (quick 260828-mem)', () => {
    it('shows a warning when the typed name matches an existing recipe (add mode)', async () => {
      const fetchMock = stubFetch()
      renderView()
      await waitForReferenceDataLoaded(fetchMock)

      fireEvent.change(screen.getByLabelText('Recipe Name'), {
        target: { value: 'Old Fashioned' },
      })

      expect(await screen.findByText(/Old Fashioned.*already exists/)).toBeInTheDocument()
    })

    it('does not warn against a recipe\'s own unchanged name in edit mode (self-exclusion)', async () => {
      const fetchMock = stubFetch(fixtureRecipeResponse)
      renderView(fixtureRecipeResponse)
      await waitForReferenceDataLoaded(fetchMock)

      await screen.findByDisplayValue('Test Cocktail')
      await waitFor(() => expect(screen.queryByText(/already exists/)).not.toBeInTheDocument())
    })

    it('matches case-insensitively and trims surrounding whitespace', async () => {
      const fetchMock = stubFetch()
      renderView()
      await waitForReferenceDataLoaded(fetchMock)

      fireEvent.change(screen.getByLabelText('Recipe Name'), {
        target: { value: '  OLD FASHIONED  ' },
      })

      expect(await screen.findByText(/Old Fashioned.*already exists/)).toBeInTheDocument()
    })

    it('shows no warning when the typed name matches no existing recipe', async () => {
      const fetchMock = stubFetch()
      renderView()
      await waitForReferenceDataLoaded(fetchMock)

      fireEvent.change(screen.getByLabelText('Recipe Name'), {
        target: { value: 'Brand New Drink' },
      })

      await waitFor(() => expect(screen.queryByText(/already exists/)).not.toBeInTheDocument())
    })
  })
})
