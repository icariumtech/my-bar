import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Form } from 'antd'
import type { FormInstance } from 'antd'
import type { Category, Ingredient } from '@my-bar/shared'
import { IngredientListForm } from './IngredientListForm.js'
import type { IngredientListFormProps } from './IngredientListForm.js'

// D-28/MATCH-05: exercises IngredientListForm's wiring of the combined
// IngredientPicker into each recipe ingredient row via a Form.Item
// noStyle/shouldUpdate render-prop reading/writing the row's
// categoryId/ingredientId/requiresSpecific through the surrounding form
// instance. Follows IngredientPicker.test.tsx's antd interaction pattern
// (mousedown to open, click the rendered option by title).

const fixtureCategory: Category = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Rum',
}

const fixtureIngredient: Ingredient = {
  id: '22222222-2222-2222-2222-222222222222',
  name: 'Havana Club',
  categoryId: fixtureCategory.id,
  categoryName: fixtureCategory.name,
  note: null,
  inStock: true,
}

function stubFetch() {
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

    return Promise.reject(new Error(`Unhandled fetch in test: ${method} ${url}`))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderInForm(props: IngredientListFormProps = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  let formInstance: FormInstance | undefined

  function Wrapper() {
    const [form] = Form.useForm()
    formInstance = form
    return (
      <Form form={form}>
        <IngredientListForm {...props} />
      </Form>
    )
  }

  const utils = render(
    <QueryClientProvider client={queryClient}>
      <Wrapper />
    </QueryClientProvider>,
  )

  return {
    ...utils,
    getForm: () => {
      if (!formInstance) throw new Error('form instance not set')
      return formInstance
    },
  }
}

function openFirstPicker() {
  const combobox = screen.getAllByRole('combobox')[0]
  fireEvent.mouseDown(combobox)
  return combobox
}

describe('IngredientListForm', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('a newly-added ingredient row defaults to ingredientId: null, requiresSpecific: false', async () => {
    stubFetch()
    const { getForm } = renderInForm()

    fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))

    const row = getForm().getFieldValue(['ingredients', 0])
    expect(row.ingredientId).toBeNull()
    expect(row.requiresSpecific).toBe(false)
  })

  it("selecting a category in the row's picker sets categoryId and leaves ingredientId/requiresSpecific at category-only defaults", async () => {
    stubFetch()
    const { getForm } = renderInForm()

    fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
    await screen.findAllByRole('combobox')

    openFirstPicker()
    fireEvent.click(await screen.findByTitle('Rum'))

    const row = getForm().getFieldValue(['ingredients', 0])
    expect(row.categoryId).toBe(fixtureCategory.id)
    expect(row.ingredientId).toBeNull()
    expect(row.requiresSpecific).toBe(false)
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it("selecting a specific ingredient in the row's picker sets categoryId/ingredientId/requiresSpecific together, and renders no checkbox", async () => {
    stubFetch()
    const { getForm } = renderInForm()

    fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
    await screen.findAllByRole('combobox')

    openFirstPicker()
    fireEvent.click(await screen.findByTitle('Havana Club (Rum)'))

    const row = getForm().getFieldValue(['ingredients', 0])
    expect(row.categoryId).toBe(fixtureCategory.id)
    expect(row.ingredientId).toBe(fixtureIngredient.id)
    expect(row.requiresSpecific).toBe(true)

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  describe('ingredientSuggestions / lowConfidenceFields (RECIPE-AI-04, D-03/D-04/D-06)', () => {
    it("passes the row's suggestedCategoryName through to its IngredientPicker as suggestedText", async () => {
      stubFetch()
      renderInForm({ ingredientSuggestions: [{ suggestedCategoryName: 'Mezcal' }] })

      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
      const combobox = (await screen.findAllByRole('combobox'))[0]

      expect(combobox).toHaveValue('Mezcal')
    })

    it('shows a "Low confidence" icon badge when lowConfidenceFields flags the row itself', async () => {
      stubFetch()
      renderInForm({ lowConfidenceFields: ['ingredients.0'] })

      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
      await screen.findAllByRole('combobox')

      expect(screen.getByRole('img', { name: 'Low confidence' })).toBeInTheDocument()
    })

    it('shows a "Low confidence" icon badge when lowConfidenceFields flags a sub-field of the row (e.g. its unit)', async () => {
      stubFetch()
      renderInForm({ lowConfidenceFields: ['ingredients.0.unit'] })

      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
      await screen.findAllByRole('combobox')

      expect(screen.getByRole('img', { name: 'Low confidence' })).toBeInTheDocument()
    })

    it('does not flag a different row than the one flagged (flag is index-specific)', async () => {
      stubFetch()
      renderInForm({ lowConfidenceFields: ['ingredients.0'] })

      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
      await screen.findAllByRole('combobox')

      const row0 = screen.getByTestId('ingredient-row-0')
      const row1 = screen.getByTestId('ingredient-row-1')
      expect(within(row0).getByRole('img', { name: 'Low confidence' })).toBeInTheDocument()
      expect(within(row1).queryByRole('img', { name: 'Low confidence' })).not.toBeInTheDocument()
    })

    it('renders exactly as today when neither prop is passed (existing callers)', async () => {
      stubFetch()
      renderInForm()

      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
      await screen.findAllByRole('combobox')

      expect(screen.queryByRole('img', { name: 'Low confidence' })).not.toBeInTheDocument()
      expect(screen.getAllByRole('combobox')[0]).toHaveValue('')
      expect(screen.queryByRole('img', { name: 'Not in inventory' })).not.toBeInTheDocument()
    })

    it('shows a "Not in inventory" icon badge for a row with an unresolved extraction suggestion (quick 260826-ord)', async () => {
      stubFetch()
      renderInForm({ ingredientSuggestions: [{ suggestedCategoryName: 'Mezcal' }] })

      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
      await screen.findAllByRole('combobox')

      expect(screen.getByRole('img', { name: 'Not in inventory' })).toBeInTheDocument()
    })

    it('hides the "Not in inventory" icon badge once the row resolves to a matching category (quick 260826-ord)', async () => {
      stubFetch()
      renderInForm({ ingredientSuggestions: [{ suggestedCategoryName: fixtureCategory.name }] })

      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
      await screen.findAllByRole('combobox')
      expect(screen.getByRole('img', { name: 'Not in inventory' })).toBeInTheDocument()

      openFirstPicker()
      // suggestedText pre-seeds the picker's own current-value display to
      // 'Rum' too, so a single title match is ambiguous — wait for the
      // dropdown's own 'Rum' option to also mount (a second match), then
      // click the last one (the actual clickable option).
      await waitFor(() => {
        expect(screen.getAllByTitle('Rum').length).toBeGreaterThan(1)
      })
      const matches = screen.getAllByTitle('Rum')
      fireEvent.click(matches[matches.length - 1])

      expect(screen.queryByRole('img', { name: 'Not in inventory' })).not.toBeInTheDocument()
    })

    it('shows both the "Low confidence" and "Not in inventory" icon badges together when both apply (quick 260826-ord)', async () => {
      stubFetch()
      renderInForm({
        ingredientSuggestions: [{ suggestedCategoryName: 'Mezcal' }],
        lowConfidenceFields: ['ingredients.0'],
      })

      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
      await screen.findAllByRole('combobox')

      expect(screen.getByRole('img', { name: 'Low confidence' })).toBeInTheDocument()
      expect(screen.getByRole('img', { name: 'Not in inventory' })).toBeInTheDocument()
    })

    it("never sets an inline backgroundColor on a flagged row's own wrapper element (quick 260826-uw4)", async () => {
      stubFetch()
      renderInForm({ lowConfidenceFields: ['ingredients.0'] })

      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
      await screen.findAllByRole('combobox')

      const row = screen.getByTestId('ingredient-row-0')
      expect(row.style.backgroundColor).toBe('')
    })

    it('keeps the "Not in inventory" badge visible when a specific ingredient guess is unmatched, even after the row\'s category resolves (quick 260826-uw4)', async () => {
      stubFetch()
      renderInForm({
        ingredientSuggestions: [
          { suggestedCategoryName: fixtureCategory.name, suggestedIngredientName: 'Lillet Blanc' },
        ],
      })

      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
      const combobox = (await screen.findAllByRole('combobox'))[0]

      // The picker's pre-seeded search text is 'Lillet Blanc' (the
      // suggestedIngredientName takes priority) — retype to search for the
      // category so its option actually renders in the dropdown. The typed
      // value itself also renders with a matching title on the combobox's
      // own display wrapper, so (mirroring this suite's existing "hides the
      // badge" test) wait for a second match to mount, then click the last.
      await userEvent.clear(combobox)
      await userEvent.type(combobox, fixtureCategory.name)
      await waitFor(() => {
        expect(screen.getAllByTitle(fixtureCategory.name).length).toBeGreaterThan(1)
      })
      const matches = screen.getAllByTitle(fixtureCategory.name)
      fireEvent.click(matches[matches.length - 1])

      expect(screen.getByRole('img', { name: 'Not in inventory' })).toBeInTheDocument()
    })

    it('clears the "Not in inventory" icon badge once the row resolves to the specific unmatched ingredient itself (quick 260826-uw4)', async () => {
      stubFetch()
      renderInForm({
        ingredientSuggestions: [
          { suggestedCategoryName: fixtureCategory.name, suggestedIngredientName: 'Lillet Blanc' },
        ],
      })

      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
      const combobox = (await screen.findAllByRole('combobox'))[0]

      // The picker's pre-seeded search text is 'Lillet Blanc' (the
      // suggestedIngredientName) — retype to search for the fixture
      // ingredient so its option actually renders in the dropdown.
      await userEvent.clear(combobox)
      await userEvent.type(combobox, fixtureIngredient.name)
      fireEvent.click(await screen.findByTitle(`${fixtureIngredient.name} (${fixtureCategory.name})`))

      expect(screen.queryByRole('img', { name: 'Not in inventory' })).not.toBeInTheDocument()
    })

    it('shows no badge for a generic item (category-only suggestion, no suggestedIngredientName) once its category resolves (quick 260826-uw4)', async () => {
      stubFetch()
      renderInForm({ ingredientSuggestions: [{ suggestedCategoryName: fixtureCategory.name }] })

      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
      await screen.findAllByRole('combobox')
      expect(screen.getByRole('img', { name: 'Not in inventory' })).toBeInTheDocument()

      openFirstPicker()
      await waitFor(() => {
        expect(screen.getAllByTitle(fixtureCategory.name).length).toBeGreaterThan(1)
      })
      const matches = screen.getAllByTitle(fixtureCategory.name)
      fireEvent.click(matches[matches.length - 1])

      expect(screen.queryByRole('img', { name: 'Not in inventory' })).not.toBeInTheDocument()
    })

    it("pre-seeds the picker with suggestedIngredientName over suggestedCategoryName when no category suggestion is present (quick 260826-uw4)", async () => {
      stubFetch()
      renderInForm({ ingredientSuggestions: [{ suggestedIngredientName: 'Lillet Blanc' }] })

      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
      const combobox = (await screen.findAllByRole('combobox'))[0]

      expect(combobox).toHaveValue('Lillet Blanc')
      expect(screen.getByRole('img', { name: 'Not in inventory' })).toBeInTheDocument()
    })

    it('reveals the original wording via Tooltip on hover for both icon badges (quick 260827-vi7)', async () => {
      stubFetch()
      renderInForm({
        ingredientSuggestions: [{ suggestedCategoryName: 'Mezcal' }],
        lowConfidenceFields: ['ingredients.0'],
      })

      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
      await screen.findAllByRole('combobox')

      const notInInventoryIcon = screen.getByRole('img', { name: 'Not in inventory' })
      const lowConfidenceIcon = screen.getByRole('img', { name: 'Low confidence' })

      await userEvent.hover(notInInventoryIcon)
      expect(await screen.findByText('Not in inventory')).toBeInTheDocument()

      await userEvent.hover(lowConfidenceIcon)
      expect(await screen.findByText('Low confidence')).toBeInTheDocument()
    })
  })

  describe('row layout (quick 260827-vi7)', () => {
    it('picker column is flex 1.5, quantity is flex 0.5, and unit is flex 0.5 (narrower than the prior 0.75)', async () => {
      stubFetch()
      renderInForm()

      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
      await screen.findAllByRole('combobox')

      // jsdom's CSSOM normalizes the single-value `flex` shorthand into its
      // full longhand serialization (flex-grow flex-shrink flex-basis) when
      // read back via .style.flex — '1.5' as written becomes '1.5 1 0%'.
      expect(screen.getByTestId('ingredient-picker-col-0').style.flex).toBe('1.5 1 0%')
      expect(screen.getByTestId('ingredient-qty-col-0').parentElement?.style.flex).toBe('0.5 1 0%')
      expect(screen.getByTestId('ingredient-unit-col-0').parentElement?.style.flex).toBe('0.5 1 0%')
    })
  })

  describe('warning icons row layout (quick 260828-csw)', () => {
    it('renders the icon(s) and the picker as siblings in one flex row when both badges apply', async () => {
      stubFetch()
      renderInForm({
        ingredientSuggestions: [{ suggestedCategoryName: 'Mezcal' }],
        lowConfidenceFields: ['ingredients.0'],
      })

      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
      await screen.findAllByRole('combobox')

      const row = screen.getByTestId('ingredient-picker-row-0')
      expect(row.style.display).toBe('flex')

      const notInInventoryIcon = screen.getByRole('img', { name: 'Not in inventory' })
      const lowConfidenceIcon = screen.getByRole('img', { name: 'Low confidence' })
      const combobox = screen.getAllByRole('combobox')[0]

      expect(row).toContainElement(notInInventoryIcon)
      expect(row).toContainElement(lowConfidenceIcon)
      expect(row).toContainElement(combobox)
    })

    it('renders only the picker (no empty icons gap) when neither badge applies', async () => {
      stubFetch()
      renderInForm()

      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
      await screen.findAllByRole('combobox')

      const row = screen.getByTestId('ingredient-picker-row-0')
      expect(row.children.length).toBe(1)
    })
  })

  describe('onRequestCreateIngredient wiring (quick 260826-ord)', () => {
    it('forwards a manually-typed name with no suggestion as (rowIndex, name, undefined)', async () => {
      stubFetch()
      const onRequestCreateIngredient = vi.fn()
      renderInForm({ onRequestCreateIngredient })

      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
      const combobox = (await screen.findAllByRole('combobox'))[0]
      await userEvent.type(combobox, 'Lemon Juice')
      fireEvent.click(await screen.findByTitle('+ Add new ingredient "Lemon Juice"'))

      expect(onRequestCreateIngredient).toHaveBeenCalledWith(0, 'Lemon Juice', undefined)
    })

    it("forwards the row's pre-seeded suggestedText as (rowIndex, name, suggestedCategoryName) when selected with no further typing", async () => {
      stubFetch()
      const onRequestCreateIngredient = vi.fn()
      renderInForm({
        ingredientSuggestions: [{ suggestedCategoryName: fixtureCategory.name }],
        onRequestCreateIngredient,
      })

      fireEvent.click(screen.getByRole('button', { name: /Add Ingredient/ }))
      const combobox = (await screen.findAllByRole('combobox'))[0]
      expect(combobox).toHaveValue(fixtureCategory.name)

      fireEvent.mouseDown(combobox)
      fireEvent.click(await screen.findByTitle(`+ Add new ingredient "${fixtureCategory.name}"`))

      expect(onRequestCreateIngredient).toHaveBeenCalledWith(0, fixtureCategory.name, fixtureCategory.name)
    })
  })
})
