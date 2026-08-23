import { useMutation } from '@tanstack/react-query'
import { message } from 'antd'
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
    // WR-02: mirrors useToggleStock's onError toast — without this, a
    // failed batch lookup (e.g. ANTHROPIC_API_KEY unset, throwing before
    // the route's per-item try/catch is ever reached) just stopped the
    // "Look Up Bottles Online" button's loading spinner with no
    // indication anything went wrong and no obvious retry path.
    onError: () => {
      message.error("Couldn't look up bottles online — try again.")
    },
  })
}
