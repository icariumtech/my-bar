import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Form, Input, Modal, Spin, Tag, Typography } from 'antd'
import { CameraOutlined, DeleteOutlined } from '@ant-design/icons'
import type { Ingredient, IngredientInput, RecognizeBottleOutput } from '@my-bar/shared'
import {
  useCreateIngredient,
  useDeleteIngredient,
  useIngredients,
  useUpdateIngredient,
} from '../../api/useIngredients.js'
import { useProcessProductPhoto } from '../../api/useProcessProductPhoto.js'
import { convertAndRotatePhoto } from '../../utils/imageConversion.js'
import { CategoryPicker } from '../pickers/CategoryPicker.js'
import { FullScreenHeader } from '../FullScreenHeader.js'
import { ReconciliationField, deriveVerificationBadgeLabel } from '../ReconciliationField.js'

export interface AddEditIngredientViewProps {
  // Absent → create mode (submits through useCreateIngredient). Present →
  // edit mode, pre-filled from this ingredient and submitted through
  // useUpdateIngredient (INV-02). Deliberately ONE component rather than a
  // forked edit variant, so validation rules, length bounds, and copy
  // cannot drift between the two flows.
  ingredient?: Ingredient
  onBack: () => void
  // BOTTLE-03: pre-populates name/category/abv/volume/tastingNotes from
  // Claude Vision's extraction when no `ingredient` prop is present (add
  // mode only — edit mode via `ingredient` always takes priority). Every
  // field remains editable and existing validation rules are unchanged.
  prefilled?: Partial<IngredientInput>
  // D-08: shows a dismissible warning banner without blocking form
  // interaction or submission.
  confidenceWarning?: boolean
  // BOTTLE-04: shows a dismissible error banner while leaving the form
  // open and fully usable for manual entry.
  recognitionError?: string
  // BOTTLE-03 (revised by quick task 260822-hf4/D-10): surfaces Claude
  // Vision's suggested category name for owner confirmation when the
  // recognized bottle's category had no exact match server-side
  // (`prefilled.categoryId` is absent in that case). Passed straight
  // through to CategoryPicker's `suggestedText`; has no effect once a
  // category is committed (matched-category prefill, edit mode, or the
  // owner's own action).
  suggestedCategoryName?: string
  // Phase 8 (D-01/D-06/D-10): the raw scan response — carries
  // webVerified/webSearchPerformed/webSearchError/webResultsFound/
  // productPhoto. Passed straight through by IngredientsTab.tsx (this
  // plan's Task 3) rather than pre-shaped into a diff by the caller.
  // Absent in edit mode (edit mode never carries a fresh scan) and in
  // manual add mode with no scan.
  webLookupResult?: RecognizeBottleOutput
  // Quick 260826-ord: fires with the newly created Ingredient immediately
  // after a successful create-mode submit — never on an update — right
  // before the shared form.resetFields()/onBack() calls below. Added for
  // AddEditRecipeView's full-screen recipe-ingredient-creation flow, which
  // uses this to auto-resolve the triggering row's categoryId/ingredientId
  // on return. Other callers (e.g. IngredientsTab) simply omit it.
  onSaved?: (ingredient: Ingredient) => void
}

const nameRules = [
  { required: true, message: 'Name is required' },
  { max: 200, message: 'Name must be 200 characters or fewer' },
]
const categoryRules = [{ required: true, message: 'Category is required' }]
const abvRules = [{ max: 50, message: 'ABV must be 50 characters or fewer' }]
const volumeRules = [{ max: 50, message: 'Volume/Size must be 50 characters or fewer' }]
const tastingNotesRules = [
  { max: 200, message: 'Tasting Notes must be 200 characters or fewer' },
]
const notesRules = [{ max: 200, message: 'Notes must be 200 characters or fewer' }]

// D-26/BARBACK-02: full-screen replacement for the old AddEditIngredientForm
// Modal — same Form, validation rules, and submit logic as before, just a
// different shell (header + back button instead of Modal chrome) and a
// CategoryPicker (D-27) in place of the static Select +
// renderCategoryPopup inline-create pattern.
//
// Phase 8 (D-08/D-09): the single Note field split into 4 fields (ABV,
// Volume/Size, Tasting Notes, Notes) across both the manual and
// AI-prefilled paths through this one shared form. D-01: per-field
// reconciliation via ReconciliationField whenever a scan's web-verified
// value disagrees with the label-read value. D-10: a source-honesty badge.
// D-06: the fetched product photo, displayed for reference.
export function AddEditIngredientView({
  ingredient,
  onBack,
  prefilled,
  confidenceWarning,
  recognitionError,
  suggestedCategoryName,
  webLookupResult,
  onSaved,
}: AddEditIngredientViewProps) {
  const [form] = Form.useForm<IngredientInput>()

  const createIngredient = useCreateIngredient()
  const updateIngredient = useUpdateIngredient()
  const deleteIngredient = useDeleteIngredient()
  const processProductPhoto = useProcessProductPhoto()
  // Quick 260828-mem: non-blocking duplicate-name warning data source —
  // dedupes against IngredientList.tsx's already-mounted useIngredients()
  // call in most navigation flows rather than firing a genuinely new
  // round-trip.
  const { data: existingIngredients } = useIngredients()

  // Owner-requested: retaking the photo from edit mode. Tracked separately
  // from the form's `productPhoto` field (which it also updates, so Save
  // persists it) purely so the <img> preview below re-renders immediately
  // without needing a Form.useWatch subscription for every other field.
  const [retakenPhoto, setRetakenPhoto] = useState<string>()
  const retakePhotoInputRef = useRef<HTMLInputElement>(null)

  const isEditing = ingredient !== undefined
  const saving = isEditing ? updateIngredient.isPending : createIngredient.isPending
  const saveFailed = isEditing ? updateIngredient.isError : createIngredient.isError

  // Re-populate whenever this view mounts against a (possibly different)
  // ingredient — covers both Add→Edit and editing a second row without a
  // remount, mirroring the old Modal's open/ingredient-change effect.
  useEffect(() => {
    if (ingredient) {
      form.setFieldsValue({
        name: ingredient.name,
        categoryId: ingredient.categoryId,
        abv: ingredient.abv ?? undefined,
        volume: ingredient.volume ?? undefined,
        tastingNotes: ingredient.tastingNotes ?? undefined,
        notes: ingredient.notes ?? undefined,
        // Bug fix: this field was previously never populated in edit mode
        // (only the fresh-scan `webLookupResult.productPhoto` branch set
        // it), so a stored photo was silently dropped from the form —
        // meaning a plain Save-with-no-changes would submit `undefined`
        // and wipe out an already-fetched product photo. Registered as a
        // hidden Form.Item below, so it round-trips through onFinish
        // unchanged unless the owner explicitly edits it (currently no UI
        // does).
        productPhoto: ingredient.productPhoto ?? undefined,
      })
    } else if (prefilled) {
      form.setFieldsValue({ ...prefilled, productPhoto: webLookupResult?.productPhoto })
    } else {
      form.resetFields()
    }
  }, [ingredient, prefilled, webLookupResult, form])

  async function handleSubmit(values: IngredientInput) {
    try {
      if (ingredient) {
        // D-08: this PATCH never carries a stock field — the form has no
        // stock control, and useUpdateIngredient's contract (ingredientPatch)
        // structurally cannot flip it.
        await updateIngredient.mutateAsync({ id: ingredient.id, patch: values })
      } else {
        const created = await createIngredient.mutateAsync(values)
        onSaved?.(created)
      }
      form.resetFields()
      onBack()
    } catch {
      // Keep the owner's typed values on failure — do not reset the form.
    }
  }

  async function handleRetakePhoto(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    try {
      const base64 = await convertAndRotatePhoto(file)
      const result = await processProductPhoto.mutateAsync(base64)
      setRetakenPhoto(result.productPhoto)
      form.setFieldValue('productPhoto', result.productPhoto)
    } catch {
      // Keep whatever photo was already showing — never blocks the rest of
      // the form (mirrors this file's other best-effort AI paths).
    }
  }

  function handleDelete() {
    if (!ingredient) return
    // Mirrors RecipeRow/the old IngredientRow's Copywriting Contract
    // exactly — exact confirmation title/body, named to this ingredient,
    // never a single-tap delete. Delete moved here (edit mode) from the
    // list row per the owner's requested tap-row-to-view/edit flow.
    Modal.confirm({
      title: `Delete ${ingredient.name}?`,
      content: "This can't be undone.",
      okText: 'Delete',
      okButtonProps: { danger: true },
      onOk: async () => {
        await deleteIngredient.mutateAsync(ingredient.id)
        onBack()
      },
    })
  }

  // D-01: reconciliation only applies to fresh scans, never edit-mode —
  // edit mode has no webLookupResult, so labelValue is derived from
  // `ingredient` there and webValue is always undefined (ReconciliationField
  // renders null in that case).
  const labelName = isEditing ? ingredient?.name : prefilled?.name
  const labelAbv = isEditing ? (ingredient?.abv ?? undefined) : prefilled?.abv
  const labelVolume = isEditing ? (ingredient?.volume ?? undefined) : prefilled?.volume
  const labelTastingNotes = isEditing
    ? (ingredient?.tastingNotes ?? undefined)
    : prefilled?.tastingNotes

  const webName = webLookupResult?.webVerified?.name
  const webAbv = webLookupResult?.webVerified?.abv
  const webVolume = webLookupResult?.webVerified?.volume
  const webTastingNotes = webLookupResult?.webVerified?.tastingNotes

  const verificationBadgeLabel = deriveVerificationBadgeLabel(
    webLookupResult?.webSearchPerformed ?? false,
    webLookupResult?.webSearchError,
    webLookupResult?.webResultsFound ?? false,
  )

  // Quick 260828-mem: live, non-blocking duplicate-name warning — trimmed,
  // case-insensitive match against every OTHER ingredient (excludes this
  // record's own id in edit mode so an unchanged name never warns against
  // itself). Mirrors bottles.ts's findCategoryMatch/findIngredientMatch
  // trim().toLowerCase() convention, replicated client-side rather than
  // importing server code.
  const watchedName = Form.useWatch('name', form)
  const trimmedWatchedName = watchedName?.trim()
  const duplicateIngredient = trimmedWatchedName
    ? (existingIngredients ?? []).find(
        (i) =>
          i.id !== ingredient?.id &&
          i.name.trim().toLowerCase() === trimmedWatchedName.toLowerCase(),
      )
    : undefined
  const duplicateIngredientName = duplicateIngredient?.name

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      {/* (260812-m0i) inline header markup extracted to shared
          FullScreenHeader — fixes off-center title + replaces the
          plain-text "← Back" button with a circular icon-only one. */}
      <FullScreenHeader onBack={onBack} title={isEditing ? 'Edit Ingredient' : 'Add Ingredient'} />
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
        {recognitionError && (
          <Alert
            type="error"
            title="Couldn't recognize this bottle. Please enter details manually."
            showIcon
            closable
            style={{ marginBottom: 16 }}
          />
        )}
        {confidenceWarning && (
          <Alert
            type="warning"
            title="Low confidence — please double-check these fields"
            showIcon
            closable
            style={{ marginBottom: 16 }}
          />
        )}
        {/* D-10: source-honesty badge — reads "Verified online" only when
            the scan's web search actually ran, found results, and did not
            error; "Label only" when it ran but errored/found nothing;
            renders nothing when no search ever happened. */}
        {verificationBadgeLabel && (
          <div style={{ marginBottom: 16 }}>
            <Tag color={verificationBadgeLabel === 'Verified online' ? 'green' : 'default'}>
              {verificationBadgeLabel}
            </Tag>
          </div>
        )}
        {saveFailed && (
          <Alert
            type="error"
            title="Couldn't save — check your connection and try again."
            showIcon
            style={{ marginBottom: 16 }}
          />
        )}
        <Form form={form} layout="vertical" onFinish={handleSubmit} requiredMark={false}>
          <ReconciliationField
            fieldLabel="Name"
            labelValue={labelName}
            webValue={webName}
            onChoose={(choice) => form.setFieldValue('name', choice === 'web' ? webName : labelName)}
          />
          <Form.Item name="name" label="Name" rules={nameRules}>
            <Input placeholder="Bombay Sapphire Gin" maxLength={200} />
          </Form.Item>
          {duplicateIngredientName && (
            <Typography.Text
              type="warning"
              style={{ display: 'block', marginTop: -12, marginBottom: 16 }}
            >
              An ingredient named &quot;{duplicateIngredientName}&quot; already exists
            </Typography.Text>
          )}

          <Form.Item name="categoryId" label="Category" rules={categoryRules}>
            <CategoryPicker suggestedText={suggestedCategoryName} />
          </Form.Item>

          <ReconciliationField
            fieldLabel="ABV"
            labelValue={labelAbv}
            webValue={webAbv}
            onChoose={(choice) => form.setFieldValue('abv', choice === 'web' ? webAbv : labelAbv)}
          />
          <Form.Item name="abv" label="ABV" rules={abvRules}>
            <Input placeholder="45%" maxLength={50} />
          </Form.Item>

          <ReconciliationField
            fieldLabel="Volume/Size"
            labelValue={labelVolume}
            webValue={webVolume}
            onChoose={(choice) =>
              form.setFieldValue('volume', choice === 'web' ? webVolume : labelVolume)
            }
          />
          <Form.Item name="volume" label="Volume/Size" rules={volumeRules}>
            <Input placeholder="750ml" maxLength={50} />
          </Form.Item>

          <ReconciliationField
            fieldLabel="Tasting Notes"
            labelValue={labelTastingNotes}
            webValue={webTastingNotes}
            onChoose={(choice) =>
              form.setFieldValue(
                'tastingNotes',
                choice === 'web' ? webTastingNotes : labelTastingNotes,
              )
            }
          />
          <Form.Item name="tastingNotes" label="Tasting Notes" rules={tastingNotesRules}>
            <Input placeholder="Juniper-forward, citrus finish" maxLength={200} />
          </Form.Item>

          <Form.Item name="notes" label="Notes" rules={notesRules}>
            <Input placeholder="e.g. found at..." maxLength={200} />
          </Form.Item>
          <Typography.Text type="secondary" style={{ display: 'block', marginTop: -12, marginBottom: 16 }}>
            Your own notes — separate from AI-extracted tasting notes
          </Typography.Text>

          {/* D-06: registers productPhoto as a real Field entity so it
              flows through onFinish's submitted values when a web-fetched
              photo was present — never rendered as a visible input, the
              <img> preview below is the only visual representation. */}
          <Form.Item name="productPhoto" hidden>
            <Input type="hidden" />
          </Form.Item>

          {/* Bug fix: previously only rendered for a fresh scan's
              webLookupResult.productPhoto — an already-saved ingredient's
              own stored photo (edit mode, no fresh scan) never showed at
              all. Precedence (newest first): a photo just retaken here,
              then a fresh scan's photo, then the ingredient's stored one.
              Owner-requested: in edit mode, tapping the photo retakes it —
              same AI-crop/resize/pad treatment as a fresh scan, via
              /bottles/process-photo. */}
          {(() => {
            const currentPhoto = retakenPhoto ?? webLookupResult?.productPhoto ?? ingredient?.productPhoto
            if (!currentPhoto) return null
            return (
              <div
                role={isEditing ? 'button' : undefined}
                aria-label={isEditing ? 'Retake photo' : undefined}
                tabIndex={isEditing ? 0 : undefined}
                onClick={isEditing ? () => retakePhotoInputRef.current?.click() : undefined}
                onKeyDown={
                  isEditing
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          retakePhotoInputRef.current?.click()
                        }
                      }
                    : undefined
                }
                style={{
                  position: 'relative',
                  display: 'inline-block',
                  marginBottom: 16,
                  cursor: isEditing ? 'pointer' : undefined,
                }}
              >
                <img
                  src={`data:image/jpeg;base64,${currentPhoto}`}
                  alt="Product photo"
                  style={{
                    // See IngredientDetailView's identical fix — explicit
                    // auto so the browser always sizes from the image's own
                    // aspect ratio, not just maxHeight/maxWidth caps.
                    width: 'auto',
                    height: 'auto',
                    maxHeight: 200,
                    maxWidth: '100%',
                    display: 'block',
                    borderRadius: 8,
                    opacity: processProductPhoto.isPending ? 0.5 : 1,
                  }}
                />
                {isEditing && (
                  <div
                    style={{
                      position: 'absolute',
                      bottom: 8,
                      right: 8,
                      background: 'rgba(0, 0, 0, 0.6)',
                      borderRadius: '50%',
                      width: 32,
                      height: 32,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {processProductPhoto.isPending ? (
                      <Spin size="small" />
                    ) : (
                      <CameraOutlined style={{ color: 'white', fontSize: 16 }} />
                    )}
                  </div>
                )}
              </div>
            )
          })()}
          {isEditing && (
            <input
              ref={retakePhotoInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              style={{ display: 'none' }}
              onChange={handleRetakePhoto}
            />
          )}

          {/* Plain div — the submit action, not another data field. */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Button
              type="primary"
              htmlType="submit"
              loading={saving}
              block
              style={{ minHeight: 48 }}
            >
              Save Changes
            </Button>
            {/* Delete moved here from the list row (IngredientRow) per the
                owner's requested tap-row-to-view/edit flow — only
                reachable once already in edit mode, never a single-tap
                action from the list. */}
            {isEditing && (
              <Button
                danger
                icon={<DeleteOutlined />}
                loading={deleteIngredient.isPending}
                block
                style={{ minHeight: 48 }}
                onClick={handleDelete}
              >
                Delete
              </Button>
            )}
          </div>
        </Form>
      </main>
    </div>
  )
}
