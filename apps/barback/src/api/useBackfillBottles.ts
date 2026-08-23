import { useMutation } from '@tanstack/react-query'
import type { BackfillBottlesOutput } from '@my-bar/shared'
import { apiFetch } from './client.js'

// D-07: wraps POST /api/bottles/backfill. Mirrors useRecognizeBottle.ts's
// exact ephemeral-mutation pattern — the result is a one-time review-screen
// payload, never written into TanStack's cache under a query key, so no
// settle-time cache invalidation is wired.
export function useBackfillBottles() {
  return useMutation({
    mutationFn: (ingredientIds?: string[]) =>
      apiFetch<BackfillBottlesOutput>('/bottles/backfill', {
        method: 'POST',
        body: JSON.stringify({ ingredientIds }),
      }),
  })
}
