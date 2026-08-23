import { Alert, Button } from 'antd'
import type { Ingredient } from '@my-bar/shared'
import { FullScreenHeader } from '../FullScreenHeader.js'

export interface DuplicateBottleViewProps {
  ingredient: Ingredient
  onMarkInStock: () => void
  onAddAnyway: () => void
  onBack: () => void
  marking: boolean
  // Quick 260822-qzy: true when this match came from findFuzzyIngredientMatch
  // (a near-duplicate name, not an exact match) — swaps the confident copy
  // for uncertain copy naming the matched ingredient. Both actions
  // (Mark in stock / Add as new anyway) are unaffected either way.
  isFuzzyMatch: boolean
}

// Quick 260822-h04: confirmation screen shown when a rescanned bottle's name
// exactly (case-insensitively) matches an ingredient already in inventory
// (findIngredientMatch). Structural shell mirrors ScanBottleView.tsx exactly
// (FullScreenHeader + padded/scrollable main + a full-width button stack).
export function DuplicateBottleView({
  ingredient,
  onMarkInStock,
  onAddAnyway,
  onBack,
  marking,
  isFuzzyMatch,
}: DuplicateBottleViewProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <FullScreenHeader onBack={onBack} title="Already in Inventory" />
      <main
        style={{
          flex: 1,
          padding: 16,
          paddingBottom: 'calc(16px + 48px + env(safe-area-inset-bottom))',
          overflow: 'auto',
        }}
      >
        {isFuzzyMatch ? (
          <Alert
            type="info"
            showIcon
            title={`This might be ${ingredient.name}, already in your inventory`}
            style={{ marginBottom: 16 }}
          />
        ) : (
          <Alert
            type="info"
            showIcon
            title="This bottle is already in your inventory"
            description={ingredient.name}
            style={{ marginBottom: 16 }}
          />
        )}

        <div className="flex flex-col gap-sm" style={{ marginTop: 16 }}>
          {ingredient.inStock ? (
            <Alert
              type="success"
              showIcon
              title={`${ingredient.name} is already marked in stock`}
            />
          ) : (
            <Button
              type="primary"
              onClick={onMarkInStock}
              loading={marking}
              disabled={marking}
              block
              style={{ minHeight: 48 }}
            >
              Mark in stock
            </Button>
          )}
          <Button onClick={onAddAnyway} disabled={marking} block style={{ minHeight: 48 }}>
            Add as new anyway
          </Button>
        </div>
      </main>
    </div>
  )
}
