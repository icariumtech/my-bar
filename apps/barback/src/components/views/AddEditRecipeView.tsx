import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { Alert, Button, Form, Input, Popover, Spin, Typography } from 'antd'
import { CameraOutlined, FileTextOutlined, LinkOutlined } from '@ant-design/icons'
import { useQueryClient } from '@tanstack/react-query'
import type { Ingredient, Recipe, RecipeExtractionResponse, RecipeInput } from '@my-bar/shared'
import { useCreateRecipe, useRecipes, useUpdateRecipe } from '../../api/useRecipes.js'
import { useExtractRecipeFromUrl } from '../../api/useExtractRecipeFromUrl.js'
import { useExtractRecipeFromPhoto } from '../../api/useExtractRecipeFromPhoto.js'
import { useExtractRecipeFromText } from '../../api/useExtractRecipeFromText.js'
import { convertAndRotatePhoto } from '../../utils/imageConversion.js'
import { IngredientListForm } from '../IngredientListForm.js'
import { MethodStepList } from '../MethodStepList.js'
import { GlasswarePicker } from '../pickers/GlasswarePicker.js'
import { TagPicker } from '../pickers/TagPicker.js'
import { FullScreenHeader } from '../FullScreenHeader.js'
import { AddEditIngredientView } from './AddEditIngredientView.js'

// D-07 (07-CONTEXT.md) / 07-UI-SPEC.md Copywriting Contract: exact copy
// shown when a URL or photo extraction fails entirely — shared by both
// entry points (Task 2 reuses this same constant for the photo path).
const EXTRACTION_FAILURE_MESSAGE =
  "The URL or photo didn't contain a readable recipe. You can still create or edit the recipe manually below. Any fields that could be extracted are prefilled — edit them before saving."

// D-06/07-UI-SPEC.md § "Per-Field Confidence Flagging": exact amber
// left-border treatment applied to a flagged Form.Item.
const LOW_CONFIDENCE_BORDER = { borderLeft: '2px solid #fbbf24', paddingLeft: 8 }

export interface AddEditRecipeViewProps {
  // Absent → create mode (submits through useCreateRecipe). Present → edit
  // mode, pre-filled from this recipe and submitted through
  // useUpdateRecipe — identical convention to AddEditIngredientView's
  // single-component create/edit split.
  recipe?: Recipe
  onBack: () => void
}

const nameRules = [
  { required: true, message: 'Recipe name is required' },
  { max: 200, message: 'Recipe name must be 200 characters or fewer' },
]
const ingredientsRules = [{ required: true, message: 'At least one ingredient is required' }]
const methodRules = [{ required: true, message: 'At least one method step is required' }]

// D-26/BARBACK-02: full-screen replacement for the old RecipeForm Modal —
// same Form, validation rules, and useCreateRecipe/useUpdateRecipe submit
// logic as before (RecipeForm.tsx, now deleted), just a different shell
// (header + back button instead of Modal chrome, mirroring
// AddEditIngredientView's Modal-to-full-screen conversion) and a
// GlasswarePicker (D-27) in place of the static GlasswareSelector <Select>
// (GlasswareSelector.tsx, now deleted — GlasswarePicker self-fetches, so
// this component no longer calls useGlassware() itself).
export function AddEditRecipeView({ recipe, onBack }: AddEditRecipeViewProps) {
  const [form] = Form.useForm<RecipeInput>()
  const queryClient = useQueryClient()
  const createRecipe = useCreateRecipe()
  const updateRecipe = useUpdateRecipe()
  // Quick 260828-mem: non-blocking duplicate-name warning data source —
  // dedupes against RecipeList.tsx's already-mounted useRecipes() call in
  // most navigation flows rather than firing a genuinely new round-trip.
  const { data: existingRecipes } = useRecipes()
  const extractFromUrl = useExtractRecipeFromUrl()
  const extractFromPhoto = useExtractRecipeFromPhoto()
  const extractFromText = useExtractRecipeFromText()

  // Quick 260826-ord: which row (if any) is mid-full-screen-ingredient-
  // creation. Set by a row's "+ Add new ingredient" -> IngredientListForm's
  // onRequestCreateIngredient -> handleRequestCreateIngredient below.
  const [creatingIngredientFor, setCreatingIngredientFor] = useState<
    { rowIndex: number; name: string; suggestedCategoryName: string | undefined } | undefined
  >()

  // RECIPE-AI-02/D-01/D-02: "From URL" popover-local state — the
  // popover is the entire URL-entry surface (never a Modal, D-02).
  const [urlPopoverOpen, setUrlPopoverOpen] = useState(false)
  const [urlValue, setUrlValue] = useState('')

  // RECIPE-AI-04/RECIPE-AI-05 (quick 260826-kzq): "From Text" popover-local
  // state, mirroring the "From URL" popover exactly (Popover-triggered
  // action, never a Modal).
  const [textPopoverOpen, setTextPopoverOpen] = useState(false)
  const [textValue, setTextValue] = useState('')

  // RECIPE-AI-03: "Scan Photo" choice popover local state, mirroring
  // SearchFilterBar's Take Photo / Choose from Library pattern. Two
  // always-mounted hidden inputs (not one input toggling `capture`) because
  // Android's browser only offers the gallery picker when an input has no
  // capture hint at all (IngredientsTab.tsx's identical precedent).
  const [scanPhotoPopoverOpen, setScanPhotoPopoverOpen] = useState(false)
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const libraryInputRef = useRef<HTMLInputElement>(null)

  // Quick 260826-go7: bumped on every new extraction attempt AND on cancel,
  // so a captured attemptId can detect it's been superseded/cancelled once
  // its own mutateAsync() promise resolves — reset() alone only flips the
  // mutation hook's own isPending back to false, it does NOT stop the
  // already-in-flight awaited promise from resolving with a stale result.
  const extractionAttemptRef = useRef(0)

  // RECIPE-AI-04/RECIPE-AI-05/D-06/D-07: extraction-result state shared by
  // both the URL path and the photo path — both funnel through
  // applyExtractionResult/applyExtractionFailure below so prefill/error/flag
  // handling is identical regardless of source.
  const [extractionError, setExtractionError] = useState<string | null>(null)
  const [lowConfidenceFields, setLowConfidenceFields] = useState<string[]>([])
  // Task 3: the raw per-ingredient extraction lines from the last
  // successful extraction — kept only for their suggestedCategoryName,
  // passed straight through to IngredientListForm's ingredientSuggestions
  // prop. Always replaced wholesale on the next success (D-08: one
  // extraction result live at a time), never merged with prior state.
  const [extractionIngredients, setExtractionIngredients] =
    useState<RecipeExtractionResponse['prefill']['ingredients']>()

  const isExtracting = extractFromUrl.isPending || extractFromPhoto.isPending || extractFromText.isPending

  const isEditing = recipe !== undefined
  const saving = isEditing ? updateRecipe.isPending : createRecipe.isPending
  const saveFailed = isEditing ? updateRecipe.isError : createRecipe.isError
  const saveError = isEditing ? updateRecipe.error : createRecipe.error
  // G-02-6: apiFetch throws the server's real validation message when one
  // is present — surface it verbatim instead of a static, misleadingly
  // network-sounding string. Falls back to the generic copy only if the
  // error somehow carries no message (defensive; apiFetch always sets one).
  const saveErrorMessage =
    saveError instanceof Error && saveError.message
      ? saveError.message
      : "Couldn't save recipe — check your connection and try again."

  // Re-populate whenever this view mounts against a (possibly different)
  // recipe — mirrors AddEditIngredientView's identical effect (no `open`
  // gate; full-screen views mount/unmount instead of open/close). Drops the
  // server-only id/categoryName/ingredientName/displayOrder/status/
  // alternativeIngredientName fields from each ingredient line, and carries
  // forward ingredientId/requiresSpecific (D-30/D-31, beyond RecipeForm's
  // original categoryId-only mapping) since the form needs the full
  // RecipeInput shape back.
  useEffect(() => {
    if (recipe) {
      form.setFieldsValue({
        name: recipe.name,
        ingredients: recipe.ingredients.map((ing) => ({
          categoryId: ing.categoryId,
          ingredientId: ing.ingredientId,
          requiresSpecific: ing.requiresSpecific,
          quantity: ing.quantity,
          unit: ing.unit,
        })),
        method: recipe.method,
        glasswareId: recipe.glasswareId ?? undefined,
        garnish: recipe.garnish ?? undefined,
        description: recipe.description ?? undefined,
        tagIds: recipe.tags.map((t) => t.id),
      })
    } else {
      form.resetFields()
    }
  }, [recipe, form])

  // RECIPE-AI-04: applies a successful extraction's prefill/flags to the
  // form. Called identically from the URL-fetch handler here and the photo
  // handler (Task 2) so both entry points share one prefill code path.
  function applyExtractionResult(data: RecipeExtractionResponse) {
    // The cast is deliberate: recipeExtractionPrefill's per-ingredient
    // categoryId is optional() (D-03's unmatched-category case), while
    // RecipeInput's categoryId is required — the owner must resolve any
    // unset category before Save's existing validation passes, which is
    // the intended review-before-save UX (RECIPE-AI-04), not a bug.
    form.setFieldsValue(data.prefill as unknown as Partial<RecipeInput>)
    setLowConfidenceFields(data.lowConfidenceFields)
    setExtractionIngredients(data.prefill.ingredients)
    setExtractionError(null)
  }

  function applyExtractionFailure() {
    setExtractionError(EXTRACTION_FAILURE_MESSAGE)
  }

  async function handleFetchUrl() {
    const trimmed = urlValue.trim()
    if (!trimmed) return
    setUrlPopoverOpen(false)
    const attemptId = ++extractionAttemptRef.current
    try {
      const data = await extractFromUrl.mutateAsync(trimmed)
      if (attemptId !== extractionAttemptRef.current) return
      applyExtractionResult(data)
      setUrlValue('')
    } catch {
      if (attemptId !== extractionAttemptRef.current) return
      applyExtractionFailure()
    }
  }

  // RECIPE-AI-04/RECIPE-AI-05 (quick 260826-kzq): mirrors handleFetchUrl's
  // exact structure — pasted text goes straight into the same
  // extractRecipeViaVision()/mapExtractionToPrefill() pipeline the URL/photo
  // paths already use, with no fetch/Readability step at all.
  async function handleExtractText() {
    const trimmed = textValue.trim()
    if (!trimmed) return
    setTextPopoverOpen(false)
    const attemptId = ++extractionAttemptRef.current
    try {
      const data = await extractFromText.mutateAsync(trimmed)
      if (attemptId !== extractionAttemptRef.current) return
      applyExtractionResult(data)
      setTextValue('')
    } catch {
      if (attemptId !== extractionAttemptRef.current) return
      applyExtractionFailure()
    }
  }

  // RECIPE-AI-03: mirrors IngredientsTab.tsx's handlePhotoSelected — reset
  // the input immediately so re-selecting the identical file still fires
  // onChange next time, then run the file through the same
  // convertAndRotatePhoto -> extraction -> applyExtractionResult/Failure
  // pipeline Task 1 established for the URL path.
  async function handlePhotoSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    const attemptId = ++extractionAttemptRef.current
    try {
      const base64 = await convertAndRotatePhoto(file)
      const data = await extractFromPhoto.mutateAsync(base64)
      if (attemptId !== extractionAttemptRef.current) return
      applyExtractionResult(data)
    } catch {
      if (attemptId !== extractionAttemptRef.current) return
      applyExtractionFailure()
    }
  }

  // Quick 260826-go7: cancels whichever extraction is in flight (URL or
  // photo) — bumping the ref invalidates the in-flight attempt's captured
  // attemptId so its post-await continuation becomes a no-op, and reset()
  // on both mutations flips isPending back to false immediately (confirmed
  // via query-core@5.101.4 source: reset() detaches the observer from the
  // in-flight Mutation instance), which is what isExtracting and every
  // button's disabled/loading prop already key off.
  function handleCancelExtraction() {
    extractionAttemptRef.current += 1
    extractFromUrl.reset()
    extractFromPhoto.reset()
    extractFromText.reset()
  }

  // Quick 260826-ord: opens the full-screen ingredient-creation sub-view for
  // the row that requested it (see the early return near the end of this
  // component's render for the swap itself).
  function handleRequestCreateIngredient(
    rowIndex: number,
    name: string,
    suggestedCategoryName: string | undefined,
  ) {
    setCreatingIngredientFor({ rowIndex, name, suggestedCategoryName })
  }

  async function handleSubmit(values: RecipeInput) {
    try {
      if (recipe) {
        await updateRecipe.mutateAsync({ id: recipe.id, patch: values })
      } else {
        await createRecipe.mutateAsync(values)
      }
      form.resetFields()
      onBack()
    } catch {
      // Keep the owner's typed values on failure — do not reset the form.
    }
  }

  // RECIPE-AI-04: sub-props derived for IngredientListForm — lowConfidence
  // flags scoped to the "ingredients." prefix (Task 3's central Form
  // onFieldsChange handler below owns clearing; this just narrows what
  // IngredientListForm sees), and per-row suggestions from the last
  // extraction's raw ingredient lines (Plan 07-03's existing prop shape).
  const ingredientLowConfidenceFields = lowConfidenceFields.filter((flag) =>
    flag.startsWith('ingredients.'),
  )
  const ingredientSuggestions = extractionIngredients?.map((ing) => ({
    suggestedCategoryName: ing.suggestedCategoryName,
    suggestedIngredientName: ing.suggestedIngredientName,
  }))

  // Quick 260828-mem: live, non-blocking duplicate-name warning — trimmed,
  // case-insensitive match against every OTHER recipe (excludes this
  // record's own id in edit mode so an unchanged name never warns against
  // itself). Mirrors bottles.ts's findCategoryMatch/findIngredientMatch
  // trim().toLowerCase() convention, replicated client-side rather than
  // importing server code.
  const watchedName = Form.useWatch('name', form)
  const trimmedWatchedName = watchedName?.trim()
  const duplicateRecipe = trimmedWatchedName
    ? (existingRecipes ?? []).find(
        (r) => r.id !== recipe?.id && r.name.trim().toLowerCase() === trimmedWatchedName.toLowerCase(),
      )
    : undefined
  const duplicateRecipeName = duplicateRecipe?.name

  // Quick 260826-ord: full-screen swap to AddEditIngredientView while a row
  // is mid-creation. `form` (from Form.useForm() above) is untouched by this
  // early return — it's created once per AddEditRecipeView mount, and this
  // component itself never unmounts here, only the JSX it returns
  // temporarily changes. onSaved writes the triggering row's
  // categoryId/ingredientId/requiresSpecific straight into that same form
  // instance and optimistically appends the new ingredient to the
  // ['ingredients'] query cache (local read-cache convenience only — never
  // treated as inventory source of truth; useCreateIngredient's own
  // onSettled invalidation still reconciles to server truth moments later),
  // so the row's IngredientPicker shows the new ingredient's name
  // immediately once this component's JSX swaps back to the recipe Form.
  if (creatingIngredientFor) {
    return (
      <AddEditIngredientView
        onBack={() => setCreatingIngredientFor(undefined)}
        prefilled={{ name: creatingIngredientFor.name }}
        suggestedCategoryName={creatingIngredientFor.suggestedCategoryName}
        onSaved={(created) => {
          form.setFieldValue(
            ['ingredients', creatingIngredientFor.rowIndex, 'categoryId'],
            created.categoryId,
          )
          form.setFieldValue(
            ['ingredients', creatingIngredientFor.rowIndex, 'ingredientId'],
            created.id,
          )
          form.setFieldValue(
            ['ingredients', creatingIngredientFor.rowIndex, 'requiresSpecific'],
            true,
          )
          queryClient.setQueryData<Ingredient[]>(['ingredients'], (old) =>
            old ? [...old, created] : [created],
          )
        }}
      />
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      {/* (260812-m0i) inline header markup extracted to shared
          FullScreenHeader — fixes off-center title + replaces the
          plain-text "← Back" button with a circular icon-only one. */}
      {/* RECIPE-AI-03: always mounted (regardless of view) so the refs stay
          valid whenever the owner taps Take Photo/Choose from Library —
          mirrors IngredientsTab.tsx's identical two-hidden-input pattern. */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={handlePhotoSelected}
      />
      <input
        ref={libraryInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handlePhotoSelected}
      />
      <FullScreenHeader onBack={onBack} title={isEditing ? 'Edit Recipe' : 'Add Recipe'} />
      <main
        style={{
          flex: 1,
          padding: 16,
          // 260812-drh: reserve clearance for the fixed BottomTabBar
          // (48px min-height + safe-area inset) so the Save button isn't
          // hidden behind it.
          paddingBottom: 'calc(16px + 48px + env(safe-area-inset-bottom))',
          overflow: 'auto',
        }}
      >
        {/* RECIPE-AI-02/RECIPE-AI-03/D-01/D-02: "Import from URL" and "Scan
            Photo" actions live in a button row here — between the header
            and the Form — rather than inside the shared FullScreenHeader
            component itself, to avoid touching its other 5 consumers. */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          <Popover
            trigger="click"
            open={urlPopoverOpen}
            onOpenChange={setUrlPopoverOpen}
            placement="bottom"
            content={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 260 }}>
                <label htmlFor="recipe-url-input">Recipe URL</label>
                <Input
                  id="recipe-url-input"
                  placeholder="Paste a recipe link (e.g. example.com/recipe/...)"
                  value={urlValue}
                  onChange={(event) => setUrlValue(event.target.value)}
                  disabled={isExtracting}
                />
                <Button
                  type="primary"
                  onClick={handleFetchUrl}
                  loading={extractFromUrl.isPending}
                  disabled={isExtracting}
                >
                  Fetch
                </Button>
              </div>
            }
          >
            <Button icon={<LinkOutlined />} disabled={isExtracting || saving}>
              From URL
            </Button>
          </Popover>
          <Popover
            trigger="click"
            open={scanPhotoPopoverOpen}
            onOpenChange={setScanPhotoPopoverOpen}
            placement="bottom"
            content={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 200 }}>
                <Button
                  type="primary"
                  block
                  style={{ minHeight: 48 }}
                  onClick={() => {
                    setScanPhotoPopoverOpen(false)
                    cameraInputRef.current?.click()
                  }}
                >
                  Take Photo
                </Button>
                <Button
                  block
                  style={{ minHeight: 48 }}
                  onClick={() => {
                    setScanPhotoPopoverOpen(false)
                    libraryInputRef.current?.click()
                  }}
                >
                  Choose from Library
                </Button>
              </div>
            }
          >
            <Button icon={<CameraOutlined />} disabled={isExtracting || saving}>
              Scan Photo
            </Button>
          </Popover>
          <Popover
            trigger="click"
            open={textPopoverOpen}
            onOpenChange={setTextPopoverOpen}
            placement="bottom"
            content={
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 320 }}>
                <label htmlFor="recipe-text-input">Recipe Text</label>
                <Input.TextArea
                  id="recipe-text-input"
                  placeholder="Paste recipe text here (e.g. from a video description)"
                  value={textValue}
                  onChange={(event) => setTextValue(event.target.value)}
                  disabled={isExtracting}
                  rows={6}
                  maxLength={20000}
                />
                <Button
                  type="primary"
                  onClick={handleExtractText}
                  loading={extractFromText.isPending}
                  disabled={isExtracting}
                >
                  Extract
                </Button>
              </div>
            }
          >
            <Button icon={<FileTextOutlined />} disabled={isExtracting || saving}>
              From Text
            </Button>
          </Popover>
        </div>

        {isExtracting && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <Spin size="small" />
            <span>Extracting recipe…</span>
            <Button size="small" danger onClick={handleCancelExtraction} style={{ marginLeft: 'auto' }}>
              Cancel
            </Button>
          </div>
        )}

        {extractionError && (
          <Alert
            type="error"
            title="Couldn't extract recipe"
            description={extractionError}
            showIcon
            closable
            onClose={() => setExtractionError(null)}
            style={{ marginBottom: 16 }}
          />
        )}

        {saveFailed && (
          <Alert type="error" title={saveErrorMessage} showIcon style={{ marginBottom: 16 }} />
        )}
        <Form
          form={form}
          layout="vertical"
          onFinish={handleSubmit}
          requiredMark={false}
          // RECIPE-AI-04/D-06: central per-field confidence-flag clearing —
          // a changed field's full dot-joined path clears any flag that is
          // either that path (or a descendant of it, e.g. editing the whole
          // `ingredients` array clears `ingredients.0`) OR an ancestor of it
          // (e.g. editing `method.0` clears the parent `method` flag). Both
          // directions are needed since Form.List children register as
          // `[list, index, ...]` full paths distinct from the parent's own
          // flagged path.
          onFieldsChange={(changedFields) => {
            const changedPrefixes = changedFields.map((field) => field.name.join('.'))
            setLowConfidenceFields((fields) =>
              fields.filter(
                (flag) =>
                  !changedPrefixes.some(
                    (prefix) =>
                      flag === prefix ||
                      flag.startsWith(`${prefix}.`) ||
                      prefix.startsWith(`${flag}.`),
                  ),
              ),
            )
          }}
        >
          <Form.Item
            name="name"
            label="Recipe Name"
            rules={nameRules}
            style={lowConfidenceFields.includes('name') ? LOW_CONFIDENCE_BORDER : undefined}
          >
            <Input placeholder="e.g. Margarita" maxLength={200} />
          </Form.Item>
          {duplicateRecipeName && (
            <Typography.Text
              type="warning"
              style={{ display: 'block', marginTop: -12, marginBottom: 16 }}
            >
              A recipe named &quot;{duplicateRecipeName}&quot; already exists
            </Typography.Text>
          )}

          <Form.Item name="ingredients" label="Ingredients" rules={ingredientsRules}>
            <IngredientListForm
              ingredientSuggestions={ingredientSuggestions}
              lowConfidenceFields={ingredientLowConfidenceFields}
              onRequestCreateIngredient={handleRequestCreateIngredient}
            />
          </Form.Item>

          <Form.Item
            name="method"
            label="Method"
            rules={methodRules}
            style={lowConfidenceFields.includes('method') ? LOW_CONFIDENCE_BORDER : undefined}
          >
            <MethodStepList />
          </Form.Item>

          {/* Optional per D-17 — no required rule. */}
          <Form.Item name="glasswareId" label="Glassware">
            <GlasswarePicker />
          </Form.Item>

          {/* Optional per D-18 — free text, never validated against
              categories/ingredients. */}
          <Form.Item
            name="garnish"
            label="Garnish"
            style={lowConfidenceFields.includes('garnish') ? LOW_CONFIDENCE_BORDER : undefined}
          >
            <Input.TextArea placeholder="e.g. Lime wheel, salt rim" maxLength={200} />
          </Form.Item>

          {/* D-40: optional free text, no rules — description/story shown
              on the Patron detail view. */}
          <Form.Item name="description" label="Description / Story">
            <Input.TextArea
              placeholder="e.g. A smooth, sippable classic..."
              maxLength={2000}
              rows={4}
            />
          </Form.Item>

          {/* D-33/D-35: optional — no rules — a recipe with zero tags
              assigned saves successfully. */}
          <Form.Item name="tagIds" label="Tags">
            <TagPicker />
          </Form.Item>

          <div>
            <Button
              type="primary"
              htmlType="submit"
              loading={saving}
              disabled={isExtracting}
              block
              style={{ minHeight: 48 }}
            >
              Save Recipe
            </Button>
          </div>
        </Form>
      </main>
    </div>
  )
}
