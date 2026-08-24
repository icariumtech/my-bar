import { useMutation } from '@tanstack/react-query'
import type { ProcessProductPhotoOutput } from '@my-bar/shared'
import { apiFetch } from './client.js'

// Owner-requested pivot: lets AddEditIngredientView's edit mode retake an
// existing ingredient's photo and get back the same AI-cropped/resized/
// black-padded treatment a fresh scan's photo gets, without going through
// the full vision-recognition (name/category/ABV extraction) flow. Mirrors
// useRecognizeBottle.ts's ephemeral-result pattern — never written into
// TanStack's cache under a query key.
export function useProcessProductPhoto() {
  return useMutation({
    mutationFn: (base64Photo: string) =>
      apiFetch<ProcessProductPhotoOutput>('/bottles/process-photo', {
        method: 'POST',
        body: JSON.stringify({ photo: base64Photo }),
      }),
  })
}
