import type { Ingredient } from '@my-bar/shared'

// D-09 (apps/server/src/routes/bottles.ts findCategoryMatch) client-side
// mirror: exact, case-insensitive name matching only — deliberately NO
// fuzzy/substring matching. Both sides of the comparison are trimmed so an
// ingredient name with incidental surrounding whitespace still matches
// correctly.
export function findIngredientMatch(
  name: string,
  ingredients: Ingredient[],
): Ingredient | undefined {
  const normalized = name.trim().toLowerCase()
  return ingredients.find((i) => i.name.trim().toLowerCase() === normalized)
}
