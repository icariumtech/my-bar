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

// Lowercases, trims, strips any character that isn't a-z/0-9/whitespace
// (punctuation like apostrophes/periods/commas is replaced with a space so
// adjacent words never merge), collapses whitespace runs, and splits into a
// non-empty token array.
function normalizeTokens(value: string): string[] {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter((token) => token.length > 0)
}

// Quick 260822-qzy: checked only as a fallback when findIngredientMatch
// finds nothing — exact match always takes priority (enforced by
// IngredientsTab.tsx's call order, not by this function). This is a
// deliberately simple, dependency-free heuristic (no Levenshtein/fuzzy-
// matching library) intentionally tuned to favor recall over precision,
// since every fuzzy result routes through an explicit human confirmation
// step (DuplicateBottleView) rather than auto-merging.
export function findFuzzyIngredientMatch(
  name: string,
  ingredients: Ingredient[],
): Ingredient | undefined {
  const inputTokens = new Set(normalizeTokens(name))
  if (inputTokens.size === 0) return undefined

  return ingredients.find((i) => {
    const candidateTokens = new Set(normalizeTokens(i.name))
    if (candidateTokens.size === 0) return false

    let intersectionSize = 0
    for (const token of inputTokens) {
      if (candidateTokens.has(token)) intersectionSize++
    }
    const unionSize = new Set([...inputTokens, ...candidateTokens]).size
    const smallerSize = Math.min(inputTokens.size, candidateTokens.size)

    // Containment — handles one name having an extra descriptor word the
    // other lacks, in either direction.
    if (intersectionSize === smallerSize) return true
    // Overlap ratio — handles reordering and minor wording drift without
    // matching on a single shared brand word alone.
    return intersectionSize / unionSize >= 0.5
  })
}
