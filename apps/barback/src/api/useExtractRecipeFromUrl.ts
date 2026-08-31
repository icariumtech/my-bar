import { useMutation } from '@tanstack/react-query'
import type { RecipeExtractionResponse } from '@my-bar/shared'
import { apiFetch } from './client.js'

// RECIPE-AI-02: wraps POST /api/recipes/extract-from-url. Mirrors
// useRecognizeBottle.ts's ephemeral-result pattern — this is a one-time
// prefill for AddEditRecipeView's form (D-01/D-02), never written into
// TanStack's cache under a query key, so no settle-time cache invalidation
// is wired.
export function useExtractRecipeFromUrl() {
  return useMutation({
    mutationFn: (url: string) =>
      apiFetch<RecipeExtractionResponse>('/recipes/extract-from-url', {
        method: 'POST',
        body: JSON.stringify({ url }),
      }),
  })
}
