import { z } from 'zod'
import { triStateStatus } from './makeable.js'
import { tag } from './tag.js'

// D-19: unit is chosen from a fixed dropdown, never free text — prevents
// the same typo-drift Phase 1's D-01 avoided for categories.
// D-20: quantity is stored and displayed exactly as entered (no unit
// conversion) — the .max(20) bound is a DoS mitigation (T-02-02), not a
// meaningful precision limit.
// D-30/MATCH-05: ingredientId optionally locks this line to one specific
// ingredient (nullable — a plain category line has no specific ingredient
// selected). requiresSpecific defaults to true (locked) so new
// specific-ingredient selections are non-substitutable by default; a line
// with no ingredientId behaves as a plain category match regardless of
// this flag's value. Quick task 260827-vi7: Barback's IngredientPicker UI
// no longer exposes any way to set requiresSpecific to false once
// ingredientId is chosen — new rows always commit requiresSpecific: true,
// with no schema or default change here. Recipe data created before this
// change with ingredientId set and requiresSpecific: false continues to be
// read/written exactly as today; makeableEngine.ts's substitution-status
// branching for that combination is untouched by this quick task.
export const recipeIngredientInput = z.object({
  categoryId: z.string().uuid(),
  ingredientId: z.string().uuid().nullable().optional(),
  requiresSpecific: z.boolean().default(true),
  quantity: z.string().trim().min(1).max(20),
  unit: z.enum(['oz', 'dash', 'splash', 'barspoon', 'muddled', 'part', 'tsp', 'tbsp', 'top']),
})
export type RecipeIngredientInput = z.infer<typeof recipeIngredientInput>

// RECIPE-01 empty-input edge case: at least one ingredient line and one
// method step are both required — `.min(1)` rejects an empty recipe with
// 400 before any database write. D-16: method is an ordered array of step
// strings, not a single free-text block. D-17: glasswareId is optional
// ("or none"). D-18: garnish is free text only, never validated against
// categories/ingredients. D-40: description is optional free text, DoS
// bounded via .max(), same convention as garnish/method steps. D-33:
// tagIds is write-side only (ids, not joined name/group objects) — a
// client can never inject a fabricated tag label; the joined `tags` field
// below is exclusively a read-side, server-derived field.
export const recipeInput = z.object({
  name: z.string().trim().min(1).max(200),
  ingredients: z.array(recipeIngredientInput).min(1),
  method: z.array(z.string().trim().min(1).max(500)).min(1),
  glasswareId: z.string().uuid().optional(),
  garnish: z.string().trim().max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  tagIds: z.array(z.string().uuid()).optional(),
})
export type RecipeInput = z.infer<typeof recipeInput>

// Persisted/joined shape of a single recipe ingredient line: adds the row
// id, the joined categoryName (display field, mirrors ingredient.ts's
// categoryName pattern), displayOrder (D-16 ordering), the joined
// ingredientName (D-30, null for category-only lines), and the per-line
// tri-state status/alternativeIngredientName computed server-side by
// computeMakeable() (D-31 — alternativeIngredientName is non-null only on
// a 'yellow' line).
export const recipeIngredient = recipeIngredientInput.extend({
  id: z.string().uuid(),
  categoryName: z.string(),
  ingredientName: z.string().nullable(),
  displayOrder: z.number(),
  status: triStateStatus,
  alternativeIngredientName: z.string().nullable(),
})
export type RecipeIngredient = z.infer<typeof recipeIngredient>

// Full recipe response. overallStatus/missingCategoryIds/missingCategoryNames
// are computed exclusively server-side (MATCH-01/MATCH-02/MATCH-05) — there
// is no client-writable status field anywhere in this contract. D-31/D-32:
// overallStatus replaces the Phase 2 boolean `makeable` field entirely —
// every consumer of the old field is updated atomically in this same plan.
// missingCategoryIds/missingCategoryNames now represent only the categories
// behind 'red' lines — a 'yellow' line's category is not "missing", it just
// has a substitution caveat.
export const recipe = z.object({
  id: z.string().uuid(),
  name: z.string(),
  ingredients: z.array(recipeIngredient),
  method: z.array(z.string()),
  glasswareId: z.string().uuid().nullable(),
  glasswareName: z.string().nullable(),
  garnish: z.string().nullable(),
  // D-40: null when omitted, never undefined/empty-string.
  description: z.string().nullable(),
  // D-33: server-derived, pre-sorted by TAG_GROUP_ORDER then name — never
  // client-writable (see recipeInput above).
  tags: z.array(tag),
  // Party menu (quick 261230-lgd): on the /party/ page when true. Written
  // only via PUT /:id/star and POST /clear-stars, never recipeInput/
  // recipePatch, so editing a recipe can't reset it. Optional so existing
  // Recipe literals stay valid; the server always sends it.
  starred: z.boolean().optional(),
  overallStatus: triStateStatus,
  missingCategoryIds: z.array(z.string().uuid()),
  missingCategoryNames: z.array(z.string()),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
})
export type Recipe = z.infer<typeof recipe>

// D-16: the edit contract, unused until plan 02-02 but defined now so the
// contract exists in one place. Derived from recipeInput (via `.partial()`)
// rather than restated, so the same length bounds carry over automatically.
export const recipePatch = recipeInput
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  })
export type RecipePatch = z.infer<typeof recipePatch>

export const recipeStarInput = z.object({ starred: z.boolean() })
export type RecipeStarInput = z.infer<typeof recipeStarInput>
