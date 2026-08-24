import { z } from 'zod'

// D-06: Claude extracts name, a free-text category guess, and other
// identifiable label details (volume/ABV/notes) — no new form fields, these
// map onto the existing 3-field ingredient form (name/category/note).
// D-07: confidence is self-reported by Claude (0-1), never assumed — a
// structured-output field, not a treated-as-always-usable parse.
//
// Phase 8: `notes` renamed to `tastingNotes` (internal Claude-output field,
// never exposed to the frontend under its old name — safe to rename; every
// bottles.ts reference to `.notes` on a parsed extraction is updated to
// `.tastingNotes`). `webVerified` is new, optional — Claude populates it
// only when it actually searches and finds something (D-02/D-03). The
// product photo is no longer a Claude-discovered URL — it's always the
// owner's own captured photo, processed server-side (see
// bottles.ts's detectProductPhotoBoundingBox/imageProcessing.ts).
export const webVerifiedFields = z.object({
  name: z.string().optional(),
  category: z.string().optional(),
  abv: z.string().optional(),
  volume: z.string().optional(),
  tastingNotes: z.string().optional(),
})
export type WebVerifiedFields = z.infer<typeof webVerifiedFields>

export const bottleRecognitionExtraction = z.object({
  name: z.string(),
  category: z.string(),
  volume: z.string().optional(),
  abv: z.string().optional(),
  tastingNotes: z.string().optional(),
  confidence: z.number().min(0).max(1),
  webVerified: webVerifiedFields.optional(),
})
export type BottleRecognitionExtraction = z.infer<typeof bottleRecognitionExtraction>

// D-11: the photo travels from browser to server as a base64-encoded string
// in a normal JSON POST body (no @fastify/multipart dependency). The
// .max(8_000_000) bound is a defense-in-depth secondary limit — the route's
// `bodyLimit: 5_242_880` (T-06-01) is the primary DoS mitigation and rejects
// oversized bodies with 413 before this schema ever runs.
export const recognizeBottleInput = z.object({
  photo: z.string().min(1).max(8_000_000),
})
export type RecognizeBottleInput = z.infer<typeof recognizeBottleInput>

// POST /api/bottles/process-photo's request/response contract — lets the
// owner retake an existing ingredient's photo from edit mode and get back
// the same AI-cropped, resized, black-padded treatment a fresh scan's photo
// gets, without going through the full vision-recognition (name/category/
// ABV extraction) flow. Same base64-JSON transport and size bound as
// recognizeBottleInput (D-11) since it's the same "raw camera photo in" shape.
export const processProductPhotoInput = z.object({
  photo: z.string().min(1).max(8_000_000),
})
export type ProcessProductPhotoInput = z.infer<typeof processProductPhotoInput>

export const processProductPhotoOutput = z.object({
  productPhoto: z.string(),
})
export type ProcessProductPhotoOutput = z.infer<typeof processProductPhotoOutput>

// The response shape Plan 06-02/06-03's useRecognizeBottle hook consumes
// verbatim to prefill the add-ingredient form. Revised contract (quick task
// 260822-hf4, D-10 revision): `categoryId` is `null` when Claude's guessed
// category name has no exact case-insensitive match against an existing
// category (D-09 unchanged — the matching logic itself did not move).
// `suggestedCategoryName` is always present — either the matched category's
// canonical stored name (when `categoryId` is set) or Claude's sanitized
// free-text guess (when `categoryId` is `null`). This replaces D-10's
// original silent server-side auto-create with an owner-confirmation step
// surfaced through `CategoryPicker`'s new `suggestedText` prop.
// Phase 8: `note` stays exactly as-is (still computed via formatNote() in
// bottles.ts, for backward compat with apps/barback's IngredientsTab.tsx,
// which Plan 08-03 — not this plan — migrates off of it). New fields are
// additive: split abv/volume/tastingNotes, the web-verified reconciliation
// object (D-01 — both label and web values always present when they
// differ, never auto-merged), search-outcome metadata (D-03), and a
// processed product photo (base64 JPEG, D-05).
export const recognizeBottleOutput = z.object({
  name: z.string(),
  categoryId: z.string().uuid().nullable(),
  suggestedCategoryName: z.string(),
  note: z.string().optional(),
  abv: z.string().optional(),
  volume: z.string().optional(),
  tastingNotes: z.string().optional(),
  webVerified: webVerifiedFields.optional(),
  confidence: z.number().min(0).max(1),
  webSearchPerformed: z.boolean(),
  webSearchError: z.string().optional(),
  webResultsFound: z.boolean(),
  productPhoto: z.string().optional(),
})
export type RecognizeBottleOutput = z.infer<typeof recognizeBottleOutput>

// D-08: below this threshold the frontend shows a dismissible "Low
// confidence — please double-check these fields" banner rather than
// silently trusting Claude's guess. Single source of truth shared by
// server (this file) and the Plan 06-03/06-04 frontend banner.
export const LOW_CONFIDENCE_THRESHOLD = 0.6

// D-07: the backfill pass's structured-output contract — a text-only (no
// photo) re-run of the same web-verification idea as
// bottleRecognitionExtraction, but scoped to just what a web search can
// confirm about an already-known bottle identity. Reuses webVerifiedFields
// rather than redefining it — the shape of "what Claude can confirm" is
// identical whether triggered by a fresh scan or a backfill pass.
export const webOnlyVerificationExtraction = z.object({
  webVerified: webVerifiedFields.optional(),
})
export type WebOnlyVerificationExtraction = z.infer<typeof webOnlyVerificationExtraction>

// POST /api/bottles/backfill's request body. Omitting ingredientIds (or
// sending {}) means "process every ingredient" — the SettingsTab trigger's
// default behavior.
export const backfillBottlesInput = z.object({
  ingredientIds: z.array(z.string().uuid()).optional(),
})
export type BackfillBottlesInput = z.infer<typeof backfillBottlesInput>

// One row per ingredient the backfill pass processed, in request order.
// T-08-12/D-01 at bulk scale: webVerified is diff data for
// BackfillReviewView to reconcile against the ingredient's current stored
// value — this schema carries no write intent of its own.
export const backfillBottleResult = z.object({
  ingredientId: z.string().uuid(),
  name: z.string(),
  webVerified: webVerifiedFields.optional(),
  webSearchPerformed: z.boolean(),
  webSearchError: z.string().optional(),
  webResultsFound: z.boolean(),
  productPhoto: z.string().optional(),
})
export type BackfillBottleResult = z.infer<typeof backfillBottleResult>

export const backfillBottlesOutput = z.object({
  results: z.array(backfillBottleResult),
})
export type BackfillBottlesOutput = z.infer<typeof backfillBottlesOutput>
