import { useState } from 'react'
import { Alert, Button, Typography } from 'antd'
import type { BackfillBottleResult, Ingredient, IngredientPatch } from '@my-bar/shared'
import { useUpdateIngredient } from '../../api/useIngredients.js'
import { FullScreenHeader } from '../FullScreenHeader.js'
import { ReconciliationField } from '../ReconciliationField.js'

export interface BackfillReviewViewProps {
  results: BackfillBottleResult[]
  ingredients: Ingredient[]
  onBack: () => void
}

type ReconcilableField = 'name' | 'abv' | 'volume' | 'tastingNotes'
type FieldChoices = Partial<Record<ReconcilableField, 'label' | 'web'>>

function normalize(value: string | undefined): string {
  return (value ?? '').trim().toLowerCase()
}

// Mirrors ReconciliationField's own no-disagreement check — a field only
// counts as "new info" when the web value is present and genuinely differs
// (case-insensitive, trimmed) from the ingredient's current value.
function fieldDiffers(labelValue: string | undefined, webValue: string | undefined): boolean {
  return webValue !== undefined && webValue.trim() !== '' && normalize(webValue) !== normalize(labelValue)
}

// Shared by both the row-level "show reconciliation controls vs. Label
// only" branch and the header's summary count, so the two never disagree
// about which rows count as "have new info".
//
// WR-03: a fetched `productPhoto` counts as new info on its own — checked
// before (not folded into) the `webVerified === undefined` guard below,
// since a result can come back with a usable photo and no confirmed text
// fields at all (`webVerified` itself undefined). Folding the photo check
// into the final boolean expression alone wouldn't fix this: the early
// `webVerified === undefined` return would still bail out first and never
// reach it.
function hasNewInfo(result: BackfillBottleResult, ingredient: Ingredient): boolean {
  if (!result.webSearchPerformed || result.webSearchError) {
    return false
  }
  if (result.productPhoto !== undefined) {
    return true
  }
  if (result.webVerified === undefined) {
    return false
  }
  const { name, abv, volume, tastingNotes } = result.webVerified
  return (
    fieldDiffers(ingredient.name, name) ||
    fieldDiffers(ingredient.abv ?? undefined, abv) ||
    fieldDiffers(ingredient.volume ?? undefined, volume) ||
    fieldDiffers(ingredient.tastingNotes ?? undefined, tastingNotes)
  )
}

// D-07/T-08-12: one row per ingredient with a matching backfill result. The
// owner picks label-or-web per differing field (reusing Plan 08-03's
// ReconciliationField, not reimplemented) and only fields explicitly
// chosen "web" ever reach the PATCH body — omitted entirely, not set to
// the current value, so "never touch unreviewed fields" is safe by
// construction rather than by convention (D-01 at bulk scale).
function BackfillReviewRow({
  result,
  ingredient,
}: {
  result: BackfillBottleResult
  ingredient: Ingredient
}) {
  const updateIngredient = useUpdateIngredient()
  const [choices, setChoices] = useState<FieldChoices>({})
  const [photoAccepted, setPhotoAccepted] = useState(true)
  const [applied, setApplied] = useState(false)
  // WR-01: mirrors AddEditIngredientView's `saveFailed` Alert pattern — a
  // rejected mutateAsync (network error, 404, 400) previously just made the
  // Apply button stop loading with zero owner-visible feedback.
  const [applyFailed, setApplyFailed] = useState(false)

  const labelValues: Record<ReconcilableField, string | undefined> = {
    name: ingredient.name,
    abv: ingredient.abv ?? undefined,
    volume: ingredient.volume ?? undefined,
    tastingNotes: ingredient.tastingNotes ?? undefined,
  }
  const webValues: Record<ReconcilableField, string | undefined> = {
    name: result.webVerified?.name,
    abv: result.webVerified?.abv,
    volume: result.webVerified?.volume,
    tastingNotes: result.webVerified?.tastingNotes,
  }

  // WR-04: checked before the "no new info" early return below, and takes
  // priority over it. `useUpdateIngredient`'s success path invalidates the
  // `ingredients` query, so if the field(s) just applied were this row's
  // *only* differing field(s), the next refetch updates `ingredient` such
  // that `hasNewInfo(result, ingredient)` now evaluates to false — without
  // this check first, the row would fall into the "Label only" branch
  // right after a successful Apply, making the change look like it was
  // never recorded.
  if (applied) {
    return (
      <div style={{ padding: 12, borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
        <Typography.Text strong>{ingredient.name}</Typography.Text>
        <Typography.Text type="success" style={{ display: 'block', marginTop: 8 }}>
          Applied
        </Typography.Text>
      </div>
    )
  }

  if (!hasNewInfo(result, ingredient)) {
    return (
      <div style={{ padding: 12, borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
        <Typography.Text strong>{ingredient.name}</Typography.Text>
        <div>
          <Typography.Text type="secondary">Label only — no new info found</Typography.Text>
        </div>
      </div>
    )
  }

  const patch: IngredientPatch = {
    ...(choices.name === 'web' && webValues.name !== undefined && { name: webValues.name }),
    ...(choices.abv === 'web' && webValues.abv !== undefined && { abv: webValues.abv }),
    ...(choices.volume === 'web' && webValues.volume !== undefined && { volume: webValues.volume }),
    ...(choices.tastingNotes === 'web' &&
      webValues.tastingNotes !== undefined && { tastingNotes: webValues.tastingNotes }),
    ...(result.productPhoto && photoAccepted && { productPhoto: result.productPhoto }),
  }
  const hasAcceptedChange = Object.keys(patch).length > 0

  async function handleApply() {
    if (!hasAcceptedChange) return
    try {
      setApplyFailed(false)
      await updateIngredient.mutateAsync({ id: result.ingredientId, patch })
      setApplied(true)
    } catch {
      setApplyFailed(true)
    }
  }

  return (
    <div style={{ padding: 12, borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
      <Typography.Text strong>{ingredient.name}</Typography.Text>

      <ReconciliationField
        fieldLabel="Name"
        labelValue={labelValues.name}
        webValue={webValues.name}
        onChoose={(choice) => setChoices((prev) => ({ ...prev, name: choice }))}
      />
      <ReconciliationField
        fieldLabel="ABV"
        labelValue={labelValues.abv}
        webValue={webValues.abv}
        onChoose={(choice) => setChoices((prev) => ({ ...prev, abv: choice }))}
      />
      <ReconciliationField
        fieldLabel="Volume/Size"
        labelValue={labelValues.volume}
        webValue={webValues.volume}
        onChoose={(choice) => setChoices((prev) => ({ ...prev, volume: choice }))}
      />
      <ReconciliationField
        fieldLabel="Tasting Notes"
        labelValue={labelValues.tastingNotes}
        webValue={webValues.tastingNotes}
        onChoose={(choice) => setChoices((prev) => ({ ...prev, tastingNotes: choice }))}
      />

      {result.productPhoto && (
        <div style={{ marginTop: 8, marginBottom: 8 }}>
          <img
            src={`data:image/jpeg;base64,${result.productPhoto}`}
            alt="Fetched product photo"
            style={{ maxHeight: 120, maxWidth: '100%', display: 'block', borderRadius: 8, marginBottom: 8 }}
          />
          <Button
            size="small"
            type={photoAccepted ? 'primary' : 'default'}
            onClick={() => setPhotoAccepted(true)}
            style={{ marginRight: 8 }}
          >
            Use this photo
          </Button>
          <Button size="small" onClick={() => setPhotoAccepted(false)}>
            Skip
          </Button>
        </div>
      )}

      {applyFailed && (
        <Alert
          type="error"
          title="Couldn't apply — check your connection and try again."
          showIcon
          style={{ marginTop: 8 }}
        />
      )}
      {/* WR-04: no `applied` branch needed here — the early return above
          already renders the "Applied" success state once `applied` is
          true, so this point is only ever reached while still unapplied. */}
      <Button
        size="small"
        type="primary"
        loading={updateIngredient.isPending}
        disabled={!hasAcceptedChange}
        onClick={handleApply}
        style={{ marginTop: 8 }}
      >
        Apply
      </Button>
    </div>
  )
}

// D-07: the backfill batch's review screen, reached from SettingsTab's
// "Look Up Bottles Online" button. A result whose matching Ingredient was
// deleted between the backfill trigger and this review (edge case) is
// skipped rather than rendered.
export function BackfillReviewView({ results, ingredients, onBack }: BackfillReviewViewProps) {
  const rows = results
    .map((result) => ({
      result,
      ingredient: ingredients.find((i) => i.id === result.ingredientId),
    }))
    .filter(
      (row): row is { result: BackfillBottleResult; ingredient: Ingredient } =>
        row.ingredient !== undefined,
    )

  const newInfoCount = rows.filter(({ result, ingredient }) => hasNewInfo(result, ingredient)).length

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <FullScreenHeader onBack={onBack} title="Look Up Bottles Online" />
      <main
        style={{
          flex: 1,
          padding: 16,
          paddingBottom: 'calc(16px + 48px + env(safe-area-inset-bottom))',
          overflow: 'auto',
        }}
      >
        <Typography.Text style={{ display: 'block', marginBottom: 16 }}>
          {newInfoCount} of {rows.length} ingredients have new info
        </Typography.Text>
        {rows.map(({ result, ingredient }) => (
          <BackfillReviewRow key={result.ingredientId} result={result} ingredient={ingredient} />
        ))}
        <Button block style={{ minHeight: 48, marginTop: 16 }} onClick={onBack}>
          Done
        </Button>
      </main>
    </div>
  )
}
