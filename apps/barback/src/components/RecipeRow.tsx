import { Button, message, Modal } from 'antd'
import { DeleteOutlined, EditOutlined, EyeOutlined, StarFilled, StarOutlined } from '@ant-design/icons'
import type { Recipe } from '@my-bar/shared'
import { useDeleteRecipe, useStarRecipe } from '../api/useRecipes.js'
import { MakeableStatusBadge } from './MakeableStatusBadge.js'

interface RecipeRowProps {
  recipe: Recipe
  onEdit?: (recipe: Recipe) => void
  onView?: (recipe: Recipe) => void
}

// No `onDelete` prop — delete is self-contained here (mirrors
// 02-PATTERNS.md's RecipeRow sketch): the row owns useDeleteRecipe()
// directly and gates the mutate call behind an antd Modal.confirm naming
// the recipe (T-02-14), rather than requiring the parent to wire a
// delete handler through.
export function RecipeRow({ recipe, onEdit, onView }: RecipeRowProps) {
  const deleteRecipe = useDeleteRecipe()
  const starRecipe = useStarRecipe()

  function handleDelete() {
    // 02-UI-SPEC.md Copywriting Contract: exact confirmation title/body,
    // named to this recipe — never a single-tap delete.
    Modal.confirm({
      title: `Delete ${recipe.name}?`,
      content: "This can't be undone.",
      okText: 'Delete',
      okButtonProps: { danger: true },
      onOk: () => deleteRecipe.mutate(recipe.id),
    })
  }

  return (
    <div className="relative overflow-hidden rounded-lg" style={{ minHeight: 48 }}>
      <div className="relative flex items-center justify-between gap-md min-h-[48px] px-md rounded-lg bg-bar-surface">
        <div className="flex flex-col min-w-0 flex-1 py-sm gap-xs">
          <span className="text-base break-words text-white">{recipe.name}</span>
          <MakeableStatusBadge status={recipe.overallStatus} />
        </div>

        <div className="flex items-center shrink-0">
          <Button
            type="text"
            icon={recipe.starred ? <StarFilled style={{ color: '#facc15' }} /> : <StarOutlined />}
            aria-label={`${recipe.starred ? 'Remove' : 'Add'} ${recipe.name} ${recipe.starred ? 'from' : 'to'} party menu`}
            aria-pressed={Boolean(recipe.starred)}
            loading={starRecipe.isPending}
            onClick={() =>
              starRecipe.mutate(
                { id: recipe.id, starred: !recipe.starred },
                { onError: () => void message.error(`Couldn't update ${recipe.name} — try again.`) },
              )
            }
            style={{ minHeight: 48, width: 40, padding: 0 }}
          />
          {onView && (
            <Button
              type="text"
              icon={<EyeOutlined />}
              aria-label={`View ${recipe.name}`}
              onClick={() => onView(recipe)}
              style={{ minHeight: 48, width: 40, padding: 0 }}
            />
          )}
          {onEdit && (
            <Button
              type="text"
              icon={<EditOutlined />}
              aria-label={`Edit ${recipe.name}`}
              onClick={() => onEdit(recipe)}
              style={{ minHeight: 48, width: 40, padding: 0 }}
            />
          )}
          <Button
            type="text"
            danger
            icon={<DeleteOutlined />}
            aria-label={`Delete ${recipe.name}`}
            loading={deleteRecipe.isPending}
            onClick={handleDelete}
            style={{ minHeight: 48, width: 40, padding: 0 }}
          />
        </div>
      </div>
    </div>
  )
}
