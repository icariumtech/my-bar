import { Button, Form, Input, Tooltip, theme } from 'antd'
import { CloseCircleOutlined, MinusOutlined, PlusOutlined, WarningOutlined } from '@ant-design/icons'
import { IngredientPicker } from './pickers/IngredientPicker.js'
import { UnitDropdown } from './UnitDropdown.js'

// `recipeInput.ingredients` requires `.min(1)` — deliberately does NOT
// auto-seed an empty row on mount (that would silently satisfy the count
// without real data). The surrounding Form.Item's `rules={[{ required:
// true }]}` (set by RecipeForm/AddEditRecipeView) plus antd's own
// empty-array Form.List validation enforce the constraint; this component
// only renders whatever rows exist and lets add/remove mutate them.
//
// D-28/MATCH-05: each row's category-or-specific-ingredient field is the
// combined IngredientPicker (plan 02.1-05) instead of a static category
// <Select>. IngredientPicker's value is a composite object writing three
// related fields at once (categoryId/ingredientId/requiresSpecific) — it
// does NOT rely on antd Form.Item's automatic value/onChange cloning (that
// only carries one scalar). This component is always rendered inside
// RecipeForm's/AddEditRecipeView's <Form>, so Form.useFormInstance()
// always resolves to the surrounding form.
//
// [Rule 1 bug fix] antd/rc-component-form only includes a Form.List row's
// field in the values object passed to onFinish/validateFields if that
// exact name path is registered via a Form.Item somewhere in the tree —
// form.setFieldValue() alone writes into the internal store but does NOT
// register a field entity, so an unregistered path is silently dropped from
// the *submitted* values even though form.getFieldValue() can still read it
// directly (verified via a failing repro: onChange fired with the correct
// composite value, form.getFieldValue() reflected it, but the recipe's
// actual POST body omitted categoryId/ingredientId/requiresSpecific
// entirely). Since IngredientPicker writes those three fields purely via
// form.setFieldValue (no Form.Item name binding of its own — the composite-
// value contract above), each needs its own invisible Form.Item
// registration so recipe submission actually carries them.
function NoRenderField() {
  return null
}

// RECIPE-AI-04/D-03/D-04/D-06: optional, additive-only props consumed by
// Plan 07-04's AddEditRecipeView once AI extraction is wired in. Both
// default to undefined/empty so every existing call site (zero props) is
// visually and behaviorally unchanged.
export interface IngredientListFormProps {
  // Per-row Claude suggestion, indexed by Form.List field.name — index i's
  // `suggestedCategoryName` (if any) becomes row i's IngredientPicker
  // `suggestedText`. `undefined` entries (or a shorter array than the
  // row count) are simply "no suggestion for this row". Quick task
  // 260826-uw4: `suggestedIngredientName` (a specific, unmatched product
  // name) independently drives the "Not in inventory" badge and takes
  // priority over `suggestedCategoryName` as the picker's pre-seeded text.
  ingredientSuggestions?: Array<
    { suggestedCategoryName?: string; suggestedIngredientName?: string } | undefined
  >
  // Field paths flagged low-confidence or unit-inexact by the extraction
  // response (D-04/D-06), e.g. "ingredients.0" or "ingredients.0.unit" — a
  // sub-field flag under a row still tints the WHOLE row per
  // 07-UI-SPEC.md's "the row tint applies to the whole line".
  lowConfidenceFields?: string[]
  // Quick 260826-ord: forwards a row's "+ Add new ingredient" request up to
  // the caller (AddEditRecipeView), which opens a full-screen
  // AddEditIngredientView instead of IngredientPicker's old inline mini-form.
  // Called with the row's Form.List index, the typed name, and the row's own
  // extraction-suggested category name (may be undefined). Optional so every
  // existing zero-prop call site is unaffected — each row's IngredientPicker
  // still always receives a defined callback via the arrow function below.
  onRequestCreateIngredient?: (
    rowIndex: number,
    name: string,
    suggestedCategoryName: string | undefined,
  ) => void
}

export function IngredientListForm({
  ingredientSuggestions,
  lowConfidenceFields,
  onRequestCreateIngredient,
}: IngredientListFormProps = {}) {
  const form = Form.useFormInstance()
  const { token } = theme.useToken()

  return (
    <Form.List name="ingredients">
      {(fields, { add, remove }) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {fields.map((field) => {
            const rowPrefix = `ingredients.${field.name}`
            const rowFlagged = (lowConfidenceFields ?? []).some(
              (flagged) => flagged === rowPrefix || flagged.startsWith(`${rowPrefix}.`),
            )
            const suggestedCategoryName = ingredientSuggestions?.[field.name]?.suggestedCategoryName
            const suggestedIngredientName = ingredientSuggestions?.[field.name]?.suggestedIngredientName
            // Quick task 260826-uw4: the picker's pre-seeded search text
            // prefers a specific unmatched product name over the vaguer
            // category guess.
            const pickerSuggestedText = suggestedIngredientName ?? suggestedCategoryName
            return (
              <div
                key={field.key}
                data-testid={`ingredient-row-${field.name}`}
                style={{
                  display: 'flex',
                  gap: 8,
                  alignItems: 'flex-start',
                }}
              >
                <Form.Item name={[field.name, 'categoryId']} noStyle>
                  <NoRenderField />
                </Form.Item>
                <Form.Item name={[field.name, 'ingredientId']} noStyle>
                  <NoRenderField />
                </Form.Item>
                <Form.Item name={[field.name, 'requiresSpecific']} noStyle>
                  <NoRenderField />
                </Form.Item>
                <div
                  data-testid={`ingredient-picker-col-${field.name}`}
                  style={{ flex: 1.5, margin: 0 }}
                >
                  <Form.Item noStyle shouldUpdate key={`${field.key}-picker`}>
                    {() => {
                      const categoryId = form.getFieldValue(['ingredients', field.name, 'categoryId'])
                      const ingredientId = form.getFieldValue(['ingredients', field.name, 'ingredientId']) ?? null
                      const requiresSpecific =
                        form.getFieldValue(['ingredients', field.name, 'requiresSpecific']) ?? false
                      // RECIPE-AI-04/quick-260826-ord: distinct "needs creation"
                      // signal, independent of the amber low-confidence row
                      // tint above — an extraction suggestion exists but the
                      // row has nothing committed (category or ingredient) yet.
                      // Quick task 260826-uw4: two independently-computed
                      // branches feed the same badge — `categoryUnmatched`
                      // (unchanged) and `ingredientUnmatched` (new, does NOT
                      // check categoryId, since a specific bottle can be
                      // genuinely missing even when its category resolved).
                      const categoryUnmatched =
                        suggestedCategoryName !== undefined && categoryId === undefined && ingredientId === null
                      const ingredientUnmatched = suggestedIngredientName !== undefined && ingredientId === null
                      const needsCreation = categoryUnmatched || ingredientUnmatched
                      return (
                        // Quick task 260828-csw: warning icons now sit to the
                        // LEFT of the picker on one row (instead of stacking
                        // above it as a block-level sibling). This wrapper
                        // lives INSIDE the outer ingredient-picker-col-{index}
                        // div (which stays flex: 1.5) — it doesn't change
                        // that div's own sizing, only what's rendered inside.
                        <div
                          data-testid={`ingredient-picker-row-${field.name}`}
                          style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                        >
                          {(needsCreation || rowFlagged) && (
                            <div style={{ display: 'flex', gap: 6 }}>
                              {needsCreation && (
                                <Tooltip title="Not in inventory">
                                  <CloseCircleOutlined
                                    aria-label="Not in inventory"
                                    style={{ color: token.colorError, fontSize: 16 }}
                                  />
                                </Tooltip>
                              )}
                              {/* Quick task 260827-vi7: replaces the old
                                  small text Tag (260826-uw4's prior
                                  rendering target) with an icon-only badge
                                  — same trigger condition
                                  (lowConfidenceFields), just a different
                                  rendering target; original wording is
                                  preserved via aria-label + Tooltip. */}
                              {rowFlagged && (
                                <Tooltip title="Low confidence">
                                  <WarningOutlined
                                    aria-label="Low confidence"
                                    style={{ color: token.colorWarning, fontSize: 16 }}
                                  />
                                </Tooltip>
                              )}
                            </div>
                          )}
                          <div style={{ flex: 1 }}>
                            <IngredientPicker
                              value={{ categoryId, ingredientId, requiresSpecific }}
                              suggestedText={pickerSuggestedText}
                              onRequestCreateIngredient={(name) =>
                                onRequestCreateIngredient?.(field.name, name, suggestedCategoryName)
                              }
                              onChange={(next) => {
                                form.setFieldValue(['ingredients', field.name, 'categoryId'], next.categoryId)
                                form.setFieldValue(
                                  ['ingredients', field.name, 'ingredientId'],
                                  next.ingredientId,
                                )
                                form.setFieldValue(
                                  ['ingredients', field.name, 'requiresSpecific'],
                                  next.requiresSpecific,
                                )
                              }}
                            />
                          </div>
                        </div>
                      )
                    }}
                  </Form.Item>
                </div>
                <Form.Item
                  {...field}
                  name={[field.name, 'quantity']}
                  data-testid={`ingredient-qty-col-${field.name}`}
                  style={{ flex: 0.5, margin: 0 }}
                >
                  <Input placeholder="Qty" maxLength={20} />
                </Form.Item>
                <Form.Item
                  {...field}
                  name={[field.name, 'unit']}
                  data-testid={`ingredient-unit-col-${field.name}`}
                  style={{ flex: 0.5, margin: 0 }}
                >
                  <UnitDropdown />
                </Form.Item>
                <Button
                  danger
                  icon={<MinusOutlined />}
                  aria-label="Remove ingredient"
                  onClick={() => remove(field.name)}
                  style={{ minHeight: 48, minWidth: 48 }}
                />
              </div>
            )
          })}
          <Button
            type="dashed"
            icon={<PlusOutlined />}
            onClick={() => add({ ingredientId: null, requiresSpecific: false })}
            block
            style={{ minHeight: 48 }}
          >
            Add Ingredient
          </Button>
        </div>
      )}
    </Form.List>
  )
}
