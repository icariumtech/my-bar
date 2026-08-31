import { z } from 'zod'

// RECIPE-AI-02/RECIPE-AI-03: the shared request/response contracts for both
// AI-assisted recipe creation entry points (URL import and photo upload).
// D-06 (07-CONTEXT.md): per-field confidence — unlike Phase 6's single
// bottleRecognitionExtraction.confidence banner, a recipe has many
// independently-fallible fields (name, each ingredient line, the whole
// method, garnish), so this schema tracks confidence per field/line rather
// than one overall score. See `recipeExtractionResponse.lowConfidenceFields`
// below for how those per-field signals surface to the client.

// POST /api/recipes/extract-from-url's request body.
export const extractRecipeFromUrlInput = z.object({
  url: z.string().trim().min(1).max(2000),
})
export type ExtractRecipeFromUrlInput = z.infer<typeof extractRecipeFromUrlInput>

// POST /api/recipes/extract-from-photo's request body — mirrors
// recognizeBottleInput's exact .max(8_000_000) bound (bottle.ts) so the
// same base64-JSON transport convention and DoS ceiling apply here too.
export const extractRecipeFromPhotoInput = z.object({
  photo: z.string().min(1).max(8_000_000),
})
export type ExtractRecipeFromPhotoInput = z.infer<typeof extractRecipeFromPhotoInput>

// POST /api/recipes/extract-from-text's request body. The 20,000-char bound
// is a generous DoS/cost ceiling, NOT the same kind of bound as
// extractRecipeFromPhotoInput's `.max(8_000_000)` above (that bound exists
// because photos are base64-encoded binary) — a full recipe article plus a
// long video description comfortably fits well under 20,000 characters
// (YouTube itself caps video descriptions at 5,000 characters).
export const extractRecipeFromTextInput = z.object({
  text: z.string().trim().min(1).max(20_000),
})
export type ExtractRecipeFromTextInput = z.infer<typeof extractRecipeFromTextInput>

// Claude's raw per-ingredient structured output. `unit` is constrained to
// the same fixed enum recipeIngredientInput uses (recipe.ts D-19) so a
// mapped prefill can never carry an out-of-band unit value.
// `unitIsInexactMapping` lets Claude flag a source unit it had to
// approximate into this fixed enum (e.g. "a splash" mapped to 'splash' with
// high confidence, vs. "1/4 cup" force-mapped to 'oz' with this flag set) —
// a distinct signal from the line's own `confidence`, surfaced separately in
// `recipeExtractionResponse.lowConfidenceFields` as `'ingredients.<index>.unit'`.
// Quick task 260826-uw4: `ingredientName` is populated by Claude ONLY when
// the line names one specific, identifiable bottled product/brand (e.g.
// "Lillet Blanc", "Rittenhouse Rye") as opposed to a generic pantry/prep or
// category-level item (e.g. "Simple Syrup", "Lemon Juice", "Ice") — left
// entirely absent for the latter (buildRecipeExtractionPrompt in
// apps/server/src/routes/recipes.ts makes this reliable).
export const recipeExtractionIngredient = z.object({
  categoryName: z.string(),
  ingredientName: z.string().optional(),
  quantity: z.string(),
  unit: z.enum(['oz', 'dash', 'splash', 'barspoon', 'muddled', 'part', 'tsp', 'tbsp', 'top']),
  unitIsInexactMapping: z.boolean().default(false),
  confidence: z.number().min(0).max(1),
})
export type RecipeExtractionIngredient = z.infer<typeof recipeExtractionIngredient>

// Claude's raw whole-recipe structured output — the direct
// output_config.format target for both extraction call sites (URL text and
// photo vision). Planner assumption (resolves 07-UI-SPEC.md's "Empty method
// steps" open item): `methodConfidence` is ONE confidence signal for the
// whole `method` array, not one per step. Planner assumption (resolves
// 07-UI-SPEC.md's "Multiple ingredients on one line" open item): Claude
// extracts exactly one ingredient per compound/ambiguous source line,
// picking the most likely reading and lowering that line's own `confidence`
// rather than splitting it into multiple entries.
export const recipeExtraction = z.object({
  name: z.string(),
  nameConfidence: z.number().min(0).max(1),
  ingredients: z.array(recipeExtractionIngredient),
  method: z.array(z.string()),
  methodConfidence: z.number().min(0).max(1),
  glasswareName: z.string().optional(),
  garnish: z.string().optional(),
  garnishConfidence: z.number().min(0).max(1).optional(),
  description: z.string().optional(),
})
export type RecipeExtraction = z.infer<typeof recipeExtraction>

// D-08 (bottle.ts LOW_CONFIDENCE_THRESHOLD precedent, resolved separately
// here since a recipe's per-field flagging warrants its own named constant):
// below this threshold a field is added to `lowConfidenceFields` rather than
// silently trusted. Single source of truth shared by server
// (mapExtractionToPrefill) and this phase's frontend consumers
// (IngredientListForm row tint, AddEditRecipeView's Form.Item borders).
export const RECIPE_EXTRACTION_LOW_CONFIDENCE_THRESHOLD = 0.75

// Wire-response per-ingredient-line shape — distinct from
// recipeIngredientInput (recipe.ts) because categoryId is a REQUIRED uuid
// there, while an extraction's category guess may not match any existing
// category yet (owner must confirm/create it in the form, same
// suggest-and-confirm pattern as RecognizeBottleOutput in bottle.ts).
// `categoryId` is deliberately `.optional()`, never `.nullable()` — mirrors
// the ingredient-form prefill convention in
// apps/barback/src/components/IngredientsTab.tsx ("the key must be entirely
// omitted, never set to a literal null").
// Quick task 260826-uw4: `ingredientId`/`requiresSpecific`/
// `suggestedIngredientName` mirror — but are deliberately NOT identical to —
// the `categoryId`/`suggestedCategoryName` pair above. `ingredientId` is set
// (like `categoryId`) when the extracted specific-ingredient-name guess
// matched an existing row in the `ingredients` table; `requiresSpecific` is
// set to `true` alongside it, so an extraction-resolved specific ingredient
// locks the row exactly like a manual specific-ingredient selection does via
// IngredientPicker. Unlike `suggestedCategoryName` (always present for an
// extraction-derived row, matched or not), `suggestedIngredientName` is
// deliberately ABSENT both for a generic line with no `ingredientName` guess
// at all and for a line whose specific ingredient matched — it exists only
// to signal a genuine ingredient-level miss (mapExtractionToPrefill,
// apps/server/src/routes/recipes.ts).
export const extractedRecipeIngredient = z.object({
  categoryId: z.string().uuid().optional(),
  suggestedCategoryName: z.string(),
  ingredientId: z.string().uuid().optional(),
  requiresSpecific: z.boolean().optional(),
  suggestedIngredientName: z.string().optional(),
  quantity: z.string(),
  unit: z.enum(['oz', 'dash', 'splash', 'barspoon', 'muddled', 'part', 'tsp', 'tbsp', 'top']),
})
export type ExtractedRecipeIngredient = z.infer<typeof extractedRecipeIngredient>

// The form-ready prefill — shaped to drop directly into AddEditRecipeView's
// form state (Plan 07-04). `glasswareId` is likewise `.optional()`, omitted
// entirely on no-match (D-05: unlike category, an unmatched glassware guess
// gets no suggested-text/confirm step at all — see mapExtractionToPrefill).
export const recipeExtractionPrefill = z.object({
  name: z.string(),
  ingredients: z.array(extractedRecipeIngredient),
  method: z.array(z.string()),
  glasswareId: z.string().uuid().optional(),
  garnish: z.string().optional(),
  description: z.string().optional(),
})
export type RecipeExtractionPrefill = z.infer<typeof recipeExtractionPrefill>

// POST /api/recipes/extract-from-url and .../extract-from-photo's shared
// 200 response shape. `lowConfidenceFields` carries field paths (e.g.
// 'name', 'method', 'ingredients.0', 'ingredients.0.unit') rather than a
// single banner — see RECIPE_EXTRACTION_LOW_CONFIDENCE_THRESHOLD above.
export const recipeExtractionResponse = z.object({
  prefill: recipeExtractionPrefill,
  lowConfidenceFields: z.array(z.string()),
})
export type RecipeExtractionResponse = z.infer<typeof recipeExtractionResponse>
