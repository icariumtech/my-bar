import { useMemo } from 'react'
import { Alert, Button, message, Modal, Spin } from 'antd'
import type { Recipe } from '@my-bar/shared'
import { useClearStars, useRecipes } from '../api/useRecipes.js'
import { RecipeRow } from './RecipeRow.js'

interface RecipeListProps {
  onEdit?: (recipe: Recipe) => void
  onView?: (recipe: Recipe) => void
  // 260812-e8j: search state now lives in RecipesTab (so the title/
  // Add-button row and the search Input can render together inside one
  // sticky wrapper) and is passed down here as a prop.
  query: string
}

// Mirrors IngredientList.tsx's structure exactly: loading/error/true-empty/
// filtered-empty states, an in-memory search filter (no query parameter is
// ever added to the recipes request), and a scrollable list of rows. Unlike
// IngredientList there is no category filter — recipes don't have a single
// category the way ingredients do. It no longer owns the search state
// (260812-e8j lifted that up to RecipesTab) — it only performs the
// in-memory filtering against the query prop and renders the four loading/
// error/true-empty/filtered-empty states.
export function RecipeList({ onEdit, onView, query }: RecipeListProps) {
  const { data: recipes, isPending, isError, refetch } = useRecipes()
  const clearStars = useClearStars()

  const filteredRecipes = useMemo(() => {
    if (!recipes) return undefined
    const normalizedQuery = query.trim().toLowerCase()
    return recipes.filter(
      (recipe) => normalizedQuery === '' || recipe.name.toLowerCase().includes(normalizedQuery),
    )
  }, [recipes, query])

  if (isPending) {
    return (
      <div className="flex justify-center pt-3xl">
        <Spin description="Loading recipes…" />
      </div>
    )
  }

  if (isError) {
    return (
      <div className="pt-lg px-md">
        <Alert
          type="error"
          showIcon
          title="Couldn't load recipes — check your connection and try again."
          action={
            <Button size="small" style={{ minHeight: 48 }} onClick={() => refetch()}>
              Retry
            </Button>
          }
        />
      </div>
    )
  }

  const hasAnyRecipes = (recipes?.length ?? 0) > 0
  const starredCount = recipes?.filter((recipe) => recipe.starred).length ?? 0
  const hasFilteredResults = (filteredRecipes?.length ?? 0) > 0

  function handleClearMenu() {
    Modal.confirm({
      title: 'Clear the party menu?',
      content: 'This removes the star from every recipe. The recipes themselves are kept.',
      okText: 'Clear',
      okButtonProps: { danger: true },
      onOk: () =>
        clearStars.mutate(undefined, {
          onError: () => void message.error("Couldn't clear the party menu — try again."),
        }),
    })
  }

  return (
    <div>
      {starredCount > 0 && (
        <div className="flex items-center justify-between gap-md">
          <span className="text-zinc-400">{starredCount} on the party menu</span>
          <Button type="text" loading={clearStars.isPending} onClick={handleClearMenu} style={{ minHeight: 48 }}>
            Clear menu
          </Button>
        </div>
      )}

      {!hasAnyRecipes && (
        <div className="text-center pt-3xl px-md">
          <h2 className="text-white">No recipes yet</h2>
          <p className="text-zinc-400 mt-sm">Add your first recipe to build your menu.</p>
        </div>
      )}

      {hasAnyRecipes && !hasFilteredResults && (
        <div className="text-center pt-3xl px-md">
          <p className="text-zinc-400">No matches for '{query}'</p>
        </div>
      )}

      {hasFilteredResults && (
        <ul className="flex flex-col gap-sm mt-md safe-area-inset-bottom">
          {filteredRecipes?.map((recipe) => (
            <li key={recipe.id}>
              <RecipeRow recipe={recipe} onEdit={onEdit} onView={onView} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
