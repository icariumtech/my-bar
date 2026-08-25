import { Button, Tag } from 'antd'
import type { Ingredient } from '@my-bar/shared'
import { FullScreenHeader } from '../FullScreenHeader.js'

interface IngredientDetailViewProps {
  ingredient: Ingredient
  onBack: () => void
  onEdit: (ingredient: Ingredient) => void
}

function DetailField({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null
  return (
    <div>
      <h3 className="text-white" style={{ marginBottom: 4 }}>
        {label}
      </h3>
      <span className="text-white">{value}</span>
    </div>
  )
}

// Read-only detail screen — replaces IngredientRow's old direct Edit/Delete
// buttons with a "tap row -> view -> Edit" flow (Delete now lives one level
// further in, on AddEditIngredientView's edit mode). Mirrors
// RecipeDetailView/RecipesTab's identical list/detail/edit shape, the
// established pattern for this app's other tab.
export function IngredientDetailView({ ingredient, onBack, onEdit }: IngredientDetailViewProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <FullScreenHeader onBack={onBack} title={ingredient.name} />
      <main
        style={{
          flex: 1,
          padding: 16,
          // 260812-drh pattern: reserve clearance for the fixed
          // BottomTabBar (48px min-height + safe-area inset) so the Edit
          // button isn't hidden behind it.
          paddingBottom: 'calc(16px + 48px + env(safe-area-inset-bottom))',
          overflow: 'auto',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <Tag color={ingredient.inStock ? 'green' : 'default'}>
              {ingredient.inStock ? 'In Stock' : 'Out of Stock'}
            </Tag>
          </div>

          {ingredient.productPhoto && (
            <img
              src={`data:image/jpeg;base64,${ingredient.productPhoto}`}
              alt={ingredient.name}
              style={{
                // The real fix: this container is a flex column, and
                // flexbox's default align-items: stretch forces a flex
                // item's cross-axis size (width, here) to fill the row
                // whenever that property computes to 'auto' — which
                // `width: 'auto'` explicitly IS, so that alone (this repo's
                // first attempted fix) did nothing; 'auto' is precisely the
                // value stretch overrides. alignSelf: 'center' opts this one
                // flex item out of stretch entirely (sizing from the
                // image's own intrinsic aspect ratio) and centers it
                // horizontally within the column at the same time.
                alignSelf: 'center',
                maxHeight: 240,
                maxWidth: '100%',
                display: 'block',
                borderRadius: 8,
              }}
            />
          )}

          <DetailField label="Category" value={ingredient.categoryName} />
          <DetailField label="ABV" value={ingredient.abv} />
          <DetailField label="Volume/Size" value={ingredient.volume} />
          <DetailField label="Tasting Notes" value={ingredient.tastingNotes} />
          <DetailField label="Notes" value={ingredient.notes} />

          <Button type="primary" block style={{ minHeight: 48 }} onClick={() => onEdit(ingredient)}>
            Edit
          </Button>
        </div>
      </main>
    </div>
  )
}
