import { useMutation } from '@tanstack/react-query'
import type { RecipeExtractionResponse } from '@my-bar/shared'
import { apiFetch } from './client.js'

// RECIPE-AI-04/RECIPE-AI-05 (quick 260826-kzq): wraps POST
// /api/recipes/extract-from-text. Mirrors useExtractRecipeFromUrl.ts's
// ephemeral-result pattern — this is a one-time prefill for
// AddEditRecipeView's form, never written into TanStack's cache under a
// query key, so no settle-time cache invalidation is wired.
export function useExtractRecipeFromText() {
  return useMutation({
    mutationFn: (text: string) =>
      apiFetch<RecipeExtractionResponse>('/recipes/extract-from-text', {
        method: 'POST',
        body: JSON.stringify({ text }),
      }),
  })
}
