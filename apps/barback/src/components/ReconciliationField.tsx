import { Alert, Button } from 'antd'

// D-01: when a scan's web-verified value disagrees with the label-read
// value for a field, this renders a side-by-side Alert so the owner picks
// which to keep — the field's own Form.Item/Input (in the caller,
// AddEditIngredientView) stays the single source of truth for the actual
// controlled value; this component only overlays the disagreement prompt,
// it never renders its own Input. When there is no disagreement, this
// renders null and the caller's own Form.Item Input is the only thing
// visible for that field — matches the existing confidenceWarning Alert's
// "sits alongside, not inside, the form fields" composition style.
export interface ReconciliationFieldProps {
  fieldLabel: string
  labelValue: string | undefined
  webValue: string | undefined
  onChoose: (choice: 'label' | 'web') => void
}

function normalize(value: string | undefined): string {
  return (value ?? '').trim().toLowerCase()
}

export function ReconciliationField({
  fieldLabel,
  labelValue,
  webValue,
  onChoose,
}: ReconciliationFieldProps) {
  // No web value at all — nothing to reconcile.
  if (webValue === undefined || webValue.trim() === '') {
    return null
  }
  // Web value present but matches the label value (case-insensitive,
  // trimmed) — no disagreement, nothing to reconcile.
  if (normalize(webValue) === normalize(labelValue)) {
    return null
  }

  return (
    <Alert
      type="warning"
      title={`Different ${fieldLabel} values found`}
      showIcon
      style={{ marginBottom: 8 }}
      description={
        <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          <Button size="small" onClick={() => onChoose('label')}>
            Label: {labelValue && labelValue.trim() !== '' ? labelValue : '(blank)'}
          </Button>
          <Button size="small" onClick={() => onChoose('web')}>
            Web: {webValue}
          </Button>
        </div>
      }
    />
  )
}

// D-10: the add-ingredient form's source-honesty badge. Deliberately a pure
// function (no JSX) so it's directly unit-testable and directly reusable by
// Plan 08-05's BackfillReviewView badge rendering, per this task's own
// design note.
export function deriveVerificationBadgeLabel(
  webSearchPerformed: boolean,
  webSearchError: string | undefined,
  webResultsFound: boolean,
): 'Verified online' | 'Label only' | null {
  if (!webSearchPerformed) {
    return null
  }
  if (webSearchError || !webResultsFound) {
    return 'Label only'
  }
  return 'Verified online'
}
