import { useState } from 'react'
import { useRecipes } from '../api/useRecipes.js'
import { useKioskInactivity } from '../hooks/useKioskInactivity.js'
import { MoreBelow } from './MoreBelow.js'
import { RecipeCard } from './RecipeCard.js'
import { RecipeDetail } from './RecipeDetail.js'

// Quick 261230-lgd: the /party/ page. Shows exactly the recipes starred in
// Barback, alphabetically, with no stock logic or filters.
export function PartyMenu() {
  const [viewingId, setViewingId] = useState<string | undefined>(undefined)
  const { data: recipes, isError, refetch } = useRecipes()

  useKioskInactivity(() => setViewingId(undefined), 90000)

  if (viewingId) {
    return <RecipeDetail recipeId={viewingId} onBack={() => setViewingId(undefined)} ignoreStock />
  }

  // Checked before isError so a failed background refresh keeps the menu up.
  if (!recipes) {
    return (
      <div className="h-dvh flex flex-col items-center justify-center gap-md px-xl text-center">
        {isError ? (
          <>
            <h1 className="text-white">Something went wrong</h1>
            <p className="text-patron-text-secondary">
              Failed to load drinks. Please check your connection and try again.
            </p>
            <button
              onClick={() => refetch()}
              className="px-lg py-sm rounded bg-patron-accent text-white font-semibold"
            >
              Retry
            </button>
          </>
        ) : (
          <p className="text-white">Loading drinks…</p>
        )}
      </div>
    )
  }

  // Sorted here because the server's order is case-sensitive.
  const menu = recipes.filter((recipe) => recipe.starred).sort((a, b) => a.name.localeCompare(b.name))

  return (
    <div className="party-page min-h-dvh p-lg">
      <div className="mx-auto max-w-[48rem]">
        <header className="pub-sign">
          <h1>
            Crooked <span className="whitespace-nowrap">Window Pub</span>
          </h1>
          <p>Good drinks. Good company. Crooked by design.</p>
        </header>
        {menu.length === 0 ? (
          <p className="text-patron-text-secondary text-center py-xl">
            The menu isn&apos;t ready yet. Check back soon!
          </p>
        ) : (
          <>
            {menu.map((recipe, index) => (
              <div key={recipe.id}>
                {index > 0 && <div className="glow-divider" />}
                <RecipeCard recipe={recipe} onSelect={(selected) => setViewingId(selected.id)} ignoreStock />
              </div>
            ))}
            <MoreBelow />
          </>
        )}
      </div>
    </div>
  )
}
