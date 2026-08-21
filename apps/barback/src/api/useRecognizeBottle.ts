import { useMutation } from '@tanstack/react-query'
import type { RecognizeBottleOutput } from '@my-bar/shared'
import { apiFetch } from './client.js'

// BOTTLE-02/D-04: wraps POST /api/bottles/recognize. Unlike
// useIngredients.ts's mutations, this result is ephemeral (a one-time
// prefill for AddEditIngredientView's form), never written into TanStack's
// cache under a query key — so no settle-time cache invalidation is wired.
export function useRecognizeBottle() {
  return useMutation({
    mutationFn: (base64Photo: string) =>
      apiFetch<RecognizeBottleOutput>('/bottles/recognize', {
        method: 'POST',
        body: JSON.stringify({ photo: base64Photo }),
      }),
  })
}
