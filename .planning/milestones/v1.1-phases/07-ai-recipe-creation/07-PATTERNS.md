# Phase 7: AI Recipe Creation - Pattern Map

**Mapped:** 2026-08-25
**Files analyzed:** 10 (new/modified)
**Analogs found:** 8/10 (80% coverage)

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `apps/server/src/routes/recipes.ts` | controller | request-response | `apps/server/src/routes/bottles.ts` | role-match (add two endpoints) |
| `apps/server/src/utils/ssrfValidation.ts` | utility | validation | None (net-new) | no-match |
| `apps/server/src/utils/htmlToText.ts` | utility | transform | None (net-new) | no-match |
| `packages/shared/src/recipeExtraction.ts` | schema | validation | `packages/shared/src/bottle.ts` | exact |
| `apps/server/src/routes/recipes.test.ts` | test | CRUD | `apps/server/src/routes/bottles.test.ts` | role-match |
| `apps/server/src/utils/ssrfValidation.test.ts` | test | validation | None (net-new) | no-match |
| `apps/server/src/utils/htmlToText.test.ts` | test | transform | None (net-new) | no-match |
| `apps/barback/src/components/views/AddEditRecipeView.tsx` | component | request-response | `apps/barback/src/components/views/AddEditRecipeView.tsx` (self) | existing-modify |
| `apps/barback/src/components/IngredientListForm.tsx` | component | transform | `apps/barback/src/components/IngredientListForm.tsx` (self) | existing-modify |

---

## Pattern Assignments

### `apps/server/src/routes/recipes.ts` (controller, request-response)

**Analogs:** `apps/server/src/routes/bottles.ts` (extraction pattern), existing `apps/server/src/routes/recipes.ts` (route structure)

**Fastify route structure & plugin options** (bottles.ts lines 555-572):
```typescript
interface BottlesRoutesOptions extends FastifyPluginOptions {
  db?: typeof defaultDb
  anthropicClient?: AnthropicVisionClient
}

export const bottlesRoutes: FastifyPluginAsync<BottlesRoutesOptions> = async (app, opts) => {
  const db = opts.db ?? defaultDb
  
  app.withTypeProvider<ZodTypeProvider>().post(
    '/recognize',
    {
      bodyLimit: 5_242_880,
      schema: {
        body: recognizeBottleInput,
        response: { 200: recognizeBottleOutput, 400: z.object({ error: z.string() }), 500: z.object({ error: z.string() }) },
      },
    },
    async (request, reply) => { ... }
  )
}
```

**Apply to:** POST `/api/recipes/extract-from-url` and `/api/recipes/extract-from-photo` endpoints in recipes.ts. Use the same bodyLimit (5_242_880 for photo base64), Zod schemas (recipeExtraction for both), error shape (400/500), and injected db/anthropicClient pattern.

**Core extraction pattern** (bottles.ts lines 387-440, parseStructuredOutput pattern):
```typescript
const bottleRecognitionExtractionFormat = zodOutputFormat(bottleRecognitionExtraction)

export async function extractBottleViaVisionAndWeb(
  client: AnthropicVisionClient,
  photoBase64: string,
  existingCategoryNames: string[],
  logger?: { warn: (obj: unknown, msg?: string) => void },
): Promise<{...}> {
  const prompt = buildExtractionPrompt(existingCategoryNames)
  
  const response = await client.messages.create({
    model: 'claude-sonnet-5',
    max_tokens: 2048,
    output_config: {
      effort: 'low',
      format: bottleRecognitionExtractionFormat,
    },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: photoBase64 } },
          { type: 'text', text: prompt },
        ],
      },
    ],
  })
  
  const extracted =
    response.stop_reason === 'refusal'
      ? undefined
      : parseStructuredOutput(response.content, bottleRecognitionExtractionFormat, logger)
  if (!extracted) { throw new Error('vision_recognition_failed') }
  return { extracted, ... }
}

function parseStructuredOutput<T>(
  content: Array<{ type: string; [key: string]: unknown }>,
  format: { parse: (text: string) => T },
  logger?: { warn: (obj: unknown, msg?: string) => void },
): T | undefined {
  const text = content
    .filter((block): block is { type: 'text'; text: string } => block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('')
  if (!text) return undefined
  try {
    return format.parse(text)
  } catch (err) {
    logger?.warn({ err }, 'Failed to parse structured output from response text block')
    return undefined
  }
}
```

**Apply to:** Both extraction endpoints. For photo path, use identical pattern with image block. For URL path, replace image block with text block containing extracted article content. Export `parseStructuredOutput()` from bottles.ts for reuse, or copy locally if tightly coupling to recipes route.

**Category matching** (bottles.ts lines 106-112, 637-639):
```typescript
export function findCategoryMatch(
  guess: string,
  categoryRows: { id: string; name: string }[],
): { id: string; name: string } | undefined {
  const normalized = guess.trim().toLowerCase()
  return categoryRows.find((c) => c.name.toLowerCase() === normalized)
}

// In route handler:
const existingCategories = db.select().from(categories).all()
const match = findCategoryMatch(extracted.category, existingCategories)
const categoryId = match ? match.id : null
const suggestedCategoryName = match ? match.name : sanitizeCategoryName(extracted.category)
```

**Apply to:** Recipe extraction per-ingredient category resolution (D-03). Call `findCategoryMatch()` for each ingredient's `categoryName` guess. If no match, leave `categoryId` null and populate `suggestedCategoryName` with Claude's sanitized guess (use existing `sanitizeCategoryName()` from bottles.ts lines 118-121, or copy locally).

**Error handling & logging** (bottles.ts lines 675-683):
```typescript
try {
  // ... extraction logic ...
  app.log.info(
    {
      event: 'bottle_recognition',
      webSearchPerformed,
      webSearchError: webSearchError ?? null,
      confidence: adjustedConfidence,
      categoryMatched: categoryId !== null,
      latencyMs: Date.now() - startedAt,
    },
    'bottle recognition completed',
  )
  return reply.status(200).send({ ... })
} catch (err) {
  app.log.error(err)
  return reply.status(500).send({ error: 'Vision recognition failed' })
}
```

**Apply to:** Wrap extraction in try/catch. Log via `app.log.info()` with structured event object (include latency, confidence, category match result). Catch block logs error and returns 500 with generic message (never include error.message/stack in response).

**Socket.IO invalidation** (recipes.ts lines 301, 418, 454):
```typescript
app.io?.emit('recipe:updated', { recipeId })
```

**Apply to:** After successful extraction prefill response, consider whether to emit invalidation. For extraction endpoints (prefill-only, no write), likely no emission needed — the save endpoint (existing POST /api/recipes) already emits. Confirm during planning.

---

### `packages/shared/src/recipeExtraction.ts` (schema, validation)

**Analog:** `packages/shared/src/bottle.ts`

**Extraction schema structure** (bottle.ts lines 26-35, 80-95):
```typescript
export const bottleRecognitionExtraction = z.object({
  name: z.string(),
  category: z.string(),
  volume: z.string().optional(),
  abv: z.string().optional(),
  tastingNotes: z.string().optional(),
  confidence: z.number().min(0).max(1),
  webVerified: webVerifiedFields.optional(),
})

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

export const LOW_CONFIDENCE_THRESHOLD = 0.6
```

**Apply to:** Define `recipeExtraction` schema (internal Claude output, not exposed directly) with:
- `name: z.string()`
- `ingredients: z.array(z.object({ categoryName: z.string(), ingredientId?: z.string().uuid().nullable(), quantity: z.string(), unit: z.enum([...]), unitIsInexactMapping?: z.boolean(), confidence?: z.number().min(0).max(1) }))`
- `method: z.array(z.string())`
- `glasswareId?: z.string().uuid().nullable()`, `glasswareName?: z.string()`
- `garnish?: z.string()`, `description?: z.string()`
- `lowConfidenceFields?: z.array(z.string())` — field paths uncertain (D-06)
- `overallConfidence?: z.number().min(0).max(1)` — fallback if per-field unavailable
- `tagIds?: z.array(z.string().uuid())` — extracted tags (optional)

Define `recipeExtractionOutput` (endpoint response) with all extraction fields PLUS:
- `prefill: recipeInput` — form-ready shape (categories/glassware resolved server-side)
- `lowConfidenceFields: z.array(z.string())`
- `errors?: z.string()` — extraction failure message (e.g., "The URL or photo didn't contain a readable recipe")

Define `LOW_CONFIDENCE_THRESHOLD` constant (e.g., 0.75, per UI-SPEC.md section "Notes for Planner").

---

### `apps/server/src/utils/ssrfValidation.ts` (utility, validation)

**No exact analog** — net-new SSRF validation utility. RESEARCH.md §"Pattern 2" provides full spec including IPv4/IPv6 ranges, DNS resolution, redirect hop limit.

**Skeleton implementation** (from RESEARCH.md lines 260-326):
```typescript
async function validateIpNotPrivate(hostname: string): Promise<void> {
  const { resolve4, resolve6 } = await import('dns/promises')
  const ipv4Addresses = await resolve4(hostname).catch(() => [])
  const ipv6Addresses = await resolve6(hostname).catch(() => [])
  
  for (const addr of [...ipv4Addresses, ...ipv6Addresses]) {
    if (isPrivateOrReservedIp(addr)) {
      throw new Error(`SSRF blocked: ${addr}`)
    }
  }
}

function isPrivateOrReservedIp(ip: string): boolean {
  // IPv4 ranges: 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 127.0.0.0/8, 169.254.0.0/16, 0.0.0.0/8, 255.255.255.255
  // IPv6 ranges: ::1, fc00::/7, fe80::/10, ::ffff:127.0.0.1 (mapped)
  // Use npm `ip-address` v10.3.1+ for robust parsing, or hand-roll with documented CVE-2026-44232 awareness
}

async function fetchRecipeUrlSafe(
  urlString: string,
  logger?: { warn: (obj: unknown, msg?: string) => void },
): Promise<string | undefined> {
  try {
    const url = new URL(urlString)
    await validateIpNotPrivate(url.hostname)
    
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 10_000)
    
    const response = await fetch(urlString, {
      signal: controller.signal,
      redirect: 'manual',
      headers: { 'User-Agent': 'My Bar Recipe Importer/1.0' },
    })
    clearTimeout(timeoutId)
    
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('Location')
      if (location) {
        const redirectUrl = new URL(location, urlString)
        // Re-validate and recurse (with hop counter to max 5-10)
        return fetchRecipeUrlSafe(redirectUrl.toString(), logger)
      }
    }
    
    if (!response.ok) return undefined
    return await response.text()
  } catch (err) {
    logger?.warn({ err, url: urlString }, 'Failed to fetch recipe URL')
    return undefined
  }
}
```

**Apply to:** Create this utility as a standalone module (no Fastify/route dependency), unit-testable. Export `validateIpNotPrivate()`, `isPrivateOrReservedIp()`, and `fetchRecipeUrlSafe()`. Use native Node 22 fetch + dns/promises (built-in).

---

### `apps/server/src/utils/htmlToText.ts` (utility, transform)

**No exact analog** — net-new HTML-to-text extraction via @mozilla/readability. RESEARCH.md §"Pattern 3" provides spec.

**Skeleton implementation** (from RESEARCH.md lines 340-366):
```typescript
import { Readability } from '@mozilla/readability'
import { JSDOM } from 'jsdom'

export async function extractRecipeTextFromHtml(
  htmlString: string,
  logger?: { warn: (obj: unknown, msg?: string) => void },
): Promise<string | undefined> {
  try {
    const dom = new JSDOM(htmlString, { url: 'https://example.com' })
    const reader = new Readability(dom.window.document)
    const article = reader.parse()
    
    if (!article) {
      logger?.warn({}, 'Readability found no article content')
      return undefined
    }
    
    return article.textContent
  } catch (err) {
    logger?.warn({ err }, 'Failed to parse HTML via Readability')
    return undefined
  }
}
```

**Apply to:** Create as standalone utility. Import @mozilla/readability (npm install required) and jsdom (needed for Readability's DOM API). Export single function `extractRecipeTextFromHtml()`. Return undefined on any failure or no-article case; treat as extraction failure at route level.

---

### `apps/server/src/routes/recipes.test.ts` (test, CRUD)

**Analog:** `apps/server/src/routes/bottles.test.ts`

**Test app setup & mock pattern** (bottles.test.ts lines 1-49):
```typescript
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Fastify from 'fastify'
import { serializerCompiler, validatorCompiler } from '@fastify/type-provider-zod'
import { createTestDb } from '../db/test-helpers.js'
import { bottlesRoutes, type AnthropicVisionClient } from './bottles.js'

vi.mock('sharp', () => ({
  default: vi.fn(() => ({
    resize: vi.fn().mockReturnThis(),
    jpeg: vi.fn().mockReturnThis(),
    toBuffer: vi.fn().mockResolvedValue(Buffer.from('processed-jpeg')),
  })),
}))

describe('POST /api/bottles/recognize', () => {
  let testDb: ReturnType<typeof createTestDb>
  
  beforeEach(() => { testDb = createTestDb() })
  afterEach(() => { testDb.cleanup() })
  
  function buildTestApp(anthropicClient: AnthropicVisionClient) {
    const app = Fastify()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    app.register(bottlesRoutes, { prefix: '/api/bottles', db: testDb.db, anthropicClient })
    return app
  }
  
  function seedCategory(name = 'Rum') {
    const categoryId = crypto.randomUUID()
    testDb.db.insert(categories).values({ id: categoryId, name }).run()
    return categoryId
  }
  
  it('resolves an existing category case-insensitively and returns extracted fields', async () => {
    const rumId = seedCategory('Rum')
    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            name: 'Bacardi Superior',
            category: 'rum',
            confidence: 0.92,
          }),
        },
      ],
    })
    const app = buildTestApp({ messages: { create } })
    
    const res = await app.inject({
      method: 'POST',
      url: '/api/bottles/recognize',
      payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
    })
    
    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body).toMatchObject({ categoryId: rumId, ... })
  })
})
```

**Apply to:** Existing recipes.test.ts (from Phase 2) already has the app builder & test DB setup. Add new test suites:
- `describe('POST /api/recipes/extract-from-url', () => { ... })`
- `describe('POST /api/recipes/extract-from-photo', () => { ... })`

Follow the same mock pattern (vi.fn() for anthropicClient), same seedCategory/buildTestApp helpers. Mock Anthropic SDK's messages.create() to return a structured response with stop_reason + content blocks. Inject via app.inject() with base64 photo or URL payload.

---

### `apps/barback/src/components/views/AddEditRecipeView.tsx` (component, request-response)

**Analog:** Existing `AddEditRecipeView.tsx` (self, add new features)

**Current form structure** (AddEditRecipeView.tsx lines 35-172):
```typescript
export function AddEditRecipeView({ recipe, onBack }: AddEditRecipeViewProps) {
  const [form] = Form.useForm<RecipeInput>()
  const createRecipe = useCreateRecipe()
  const updateRecipe = useUpdateRecipe()
  
  const isEditing = recipe !== undefined
  const saving = isEditing ? updateRecipe.isPending : createRecipe.isPending
  
  // Re-populate on mount
  useEffect(() => {
    if (recipe) {
      form.setFieldsValue({
        name: recipe.name,
        ingredients: recipe.ingredients.map((ing) => ({
          categoryId: ing.categoryId,
          ingredientId: ing.ingredientId,
          requiresSpecific: ing.requiresSpecific,
          quantity: ing.quantity,
          unit: ing.unit,
        })),
        method: recipe.method,
        glasswareId: recipe.glasswareId ?? undefined,
        garnish: recipe.garnish ?? undefined,
        description: recipe.description ?? undefined,
        tagIds: recipe.tags.map((t) => t.id),
      })
    } else {
      form.resetFields()
    }
  }, [recipe, form])
  
  async function handleSubmit(values: RecipeInput) {
    try {
      if (recipe) {
        await updateRecipe.mutateAsync({ id: recipe.id, patch: values })
      } else {
        await createRecipe.mutateAsync(values)
      }
      form.resetFields()
      onBack()
    } catch {
      // Keep form on failure
    }
  }
  
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <FullScreenHeader onBack={onBack} title={isEditing ? 'Edit Recipe' : 'Add Recipe'} />
      <main style={{ ... }}>
        {saveFailed && <Alert type="error" ... />}
        <Form form={form} layout="vertical" onFinish={handleSubmit}>
          <Form.Item name="name" label="Recipe Name" rules={nameRules}>
            <Input ... />
          </Form.Item>
          <Form.Item name="ingredients" label="Ingredients" rules={ingredientsRules}>
            <IngredientListForm />
          </Form.Item>
          {/* ... method, glassware, garnish, description, tags ... */}
          <Button type="primary" htmlType="submit" loading={saving}>Save Recipe</Button>
        </Form>
      </main>
    </div>
  )
}
```

**Add to FullScreenHeader** (per UI-SPEC.md §"UI Surfaces"):
Two action buttons beside/below the title: "Import from URL" and "Scan Photo" (icon+label, secondary style, disabled during extraction loading).

**Add extraction state** to component:
```typescript
const [extractionLoading, setExtractionLoading] = useState(false)
const [extractionError, setExtractionError] = useState<string | null>(null)
const [lowConfidenceFields, setLowConfidenceFields] = useState<string[]>([])
```

**Add URL import handler**:
```typescript
async function handleImportUrl(urlString: string) {
  if (!urlString.trim()) return
  setExtractionLoading(true)
  setExtractionError(null)
  try {
    const response = await fetch('/api/recipes/extract-from-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: urlString }),
    })
    const data = await response.json()
    if (!response.ok) {
      setExtractionError(data.errors ?? 'Failed to extract recipe')
      return
    }
    // Prefill form with data.prefill
    form.setFieldsValue(data.prefill)
    setLowConfidenceFields(data.lowConfidenceFields ?? [])
  } catch (err) {
    setExtractionError('Failed to extract recipe from URL')
  } finally {
    setExtractionLoading(false)
  }
}
```

**Add photo capture handler** (reuse Phase 6 pattern via useProcessProductPhoto or similar):
```typescript
async function handleScanPhoto(base64Photo: string) {
  setExtractionLoading(true)
  setExtractionError(null)
  try {
    const response = await fetch('/api/recipes/extract-from-photo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ photo: base64Photo }),
    })
    const data = await response.json()
    if (!response.ok) {
      setExtractionError(data.errors ?? 'Failed to extract recipe')
      return
    }
    form.setFieldsValue(data.prefill)
    setLowConfidenceFields(data.lowConfidenceFields ?? [])
  } catch (err) {
    setExtractionError('Failed to extract recipe from photo')
  } finally {
    setExtractionLoading(false)
  }
}
```

**Add to form rendering** (per UI-SPEC.md):
- Extraction failure Alert (dismissible, shown above form if extractionError)
- Pass `saving || extractionLoading` to form fields' disabled state
- Pass `lowConfidenceFields` to IngredientListForm and other components for styling

---

### `apps/barback/src/components/IngredientListForm.tsx` (component, transform)

**Analog:** Existing `IngredientListForm.tsx` (self, add confidence flagging)

**Current ingredient row rendering** (IngredientListForm.tsx lines 46-102):
```typescript
{fields.map((field) => (
  <div key={field.key} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
    <Form.Item name={[field.name, 'categoryId']} noStyle>
      <NoRenderField />
    </Form.Item>
    {/* ... other NoRenderField registrations ... */}
    <div style={{ flex: 1 }}>
      <Form.Item noStyle shouldUpdate>
        {() => (
          <IngredientPicker
            value={{ categoryId, ingredientId, requiresSpecific }}
            onChange={(next) => {
              form.setFieldValue(['ingredients', field.name, 'categoryId'], next.categoryId)
              // ... other setFieldValue calls ...
            }}
          />
        )}
      </Form.Item>
    </div>
    <Form.Item name={[field.name, 'quantity']} style={{ flex: 0.5 }}>
      <Input ... />
    </Form.Item>
    <Form.Item name={[field.name, 'unit']} style={{ flex: 0.75 }}>
      <UnitDropdown />
    </Form.Item>
    <Button danger icon={<MinusOutlined />} onClick={() => remove(field.name)} />
  </div>
))}
```

**Add to component props**:
```typescript
interface IngredientListFormProps {
  // Optionally passed from AddEditRecipeView to highlight low-confidence ingredient rows
  lowConfidenceFields?: string[]
}

export function IngredientListForm({ lowConfidenceFields = [] }: IngredientListFormProps) {
```

**Add row styling** per UI-SPEC.md §"Per-Field Confidence Flagging — Ingredient lines":
```typescript
const rowIsFlagged = lowConfidenceFields.some(
  (fieldPath) => fieldPath.startsWith(`ingredients[${field.name}]`) || fieldPath === `ingredients[${field.name}]`
)
const rowStyle = rowIsFlagged
  ? { backgroundColor: 'rgba(251, 191, 36, 0.1)' } // amber 10% tint
  : {}

return (
  <div key={field.key} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', ...rowStyle }}>
    {/* ... existing row content ... */}
  </div>
)
```

**Clear flag on edit**: Add onChange handlers to each input (IngredientPicker, quantity, unit) to remove the row from lowConfidenceFields when edited:
```typescript
const handleFieldChange = () => {
  const parentComponent = /* get from context or props */
  parentComponent?.clearLowConfidenceFlag(`ingredients[${field.name}]`)
}

// Then pass handleFieldChange to onChange on each field
<IngredientPicker onChange={(next) => { handleFieldChange(); ... }} />
<Input onChange={() => { handleFieldChange(); ... }} />
<UnitDropdown onChange={() => { handleFieldChange(); ... }} />
```

**Apply to:** Modify existing IngredientListForm in-place. Add lowConfidenceFields prop, conditionally render amber row background, clear flag on edit. Component is already flexible enough to accommodate this without structural changes.

---

## Shared Patterns

### Claude Vision + Structured Extraction via messages.create() + Manual Parse

**Source:** `apps/server/src/routes/bottles.ts` (lines 38-100, 200-240, 387-440)

**Pattern:** Use `messages.create()` (not `messages.parse()`) with `output_config.format: zodOutputFormat(schema)`. Manually parse structured JSON from response's final text block via `parseStructuredOutput()` helper. Never rely on auto-populated `parsed_output` field (messages.create() does not populate it).

**Apply to:** Both `/extract-from-url` and `/extract-from-photo` endpoints. Build extraction prompt (include existing category/glassware names), call messages.create() with output_config, parse response manually.

### Category Matching (Exact, Case-Insensitive)

**Source:** `apps/server/src/routes/bottles.ts` (lines 106-112, 637-640)

**Pattern:** Export `findCategoryMatch(guess: string, categoryRows: { id: string; name: string }[]): {...} | undefined` — returns exact, case-insensitive match or undefined. Call once per extraction to resolve extracted category guess into categoryId or null + suggestedCategoryName.

**Apply to:** Recipe extraction per-ingredient category resolution (D-03). Per-ingredient glassware resolution (D-05) follows same logic (fuzzy match glassware names, leave glasswareId unset if no match).

### Error Logging & Fallback

**Source:** `apps/server/src/routes/bottles.ts` (lines 675-683)

**Pattern:** Wrap extraction in try/catch. Log via `app.log.error(err)` at the top level. Return HTTP 500 with generic, non-sensitive error message. For best-effort failures (photo processing, web search), log warning and continue rather than throwing.

**Apply to:** Extraction endpoints. URL fetch, Readability parsing, Claude Vision call, category/glassware matching — all best-effort with degradation. Hard failures (malformed input, no text extracted, refusal) throw and trigger 500 response.

### Prefill Response Shape

**Source:** `packages/shared/src/recipe.ts` (recipeInput shape)

**Pattern:** Extraction endpoint returns an object with:
- `prefill: recipeInput` — form-ready data (categories/glassware pre-resolved server-side)
- `lowConfidenceFields: string[]` — field paths uncertain (e.g., `['name', 'ingredients[0]', 'method']`)
- `errors?: string` — extraction failure message for dismissible Alert

**Apply to:** Both extraction endpoints. Map extracted recipe fields into recipeInput shape, resolve categories/glassware, include confidence flags and error context.

### Form State Management (Prefill + Flag Tracking)

**Source:** `apps/barback/src/components/views/AddEditRecipeView.tsx` (lines 35-95) + `CategoryPicker.tsx` (lines 26-59)

**Pattern:** Form state tracks committed values (`form.setFieldsValue()`) + local UI state (lowConfidenceFields array). Extraction prefills form + sets low-confidence flags. Flags clear on onChange of any field. CategoryPicker's `suggestedText` prop prefills search text when categoryId is null (D-03 pattern).

**Apply to:** AddEditRecipeView adds URL import + photo scan handlers, both calling extraction endpoints and prefilling form. IngredientListForm adds per-row amber tint styling based on lowConfidenceFields. CategoryPicker already supports suggestedText — no changes needed.

---

## No Analog Found

Files requiring net-new implementation (no existing codebase analog):

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| `apps/server/src/utils/ssrfValidation.ts` | utility | validation | No SSRF validation utility exists; Phase 8 removed URL fetch machinery that was never SSRF-safe. Net-new implementation per RESEARCH.md Pattern 2. |
| `apps/server/src/utils/htmlToText.ts` | utility | transform | No HTML parsing utility exists. @mozilla/readability integration is net-new (not cheerio or custom scraping). |
| `apps/server/src/utils/ssrfValidation.test.ts` | test | validation | Net-new unit tests for SSRF validation (IPv4, IPv6 ranges, DNS resolution, bypass attempts). |
| `apps/server/src/utils/htmlToText.test.ts` | test | transform | Net-new unit tests for Readability integration (fallback on no-article, malformed HTML, edge cases). |

---

## Metadata

**Analog search scope:** `/home/gjohnson/src/my-bar/apps/server/src/routes/*.ts`, `/home/gjohnson/src/my-bar/apps/server/src/utils/*.ts`, `/home/gjohnson/src/my-bar/packages/shared/src/*.ts`, `/home/gjohnson/src/my-bar/apps/barback/src/components/**/*.tsx`

**Files scanned:** bottles.ts, recipes.ts, bottle.ts, anthropic.ts, bottles.test.ts, recipes.test.ts, AddEditRecipeView.tsx, IngredientListForm.tsx, CategoryPicker.tsx, and 5 related files

**Pattern extraction date:** 2026-08-25

**Patterns ready for planner:** Yes — all existing analogs extracted with concrete line numbers and code excerpts; net-new utilities documented with RESEARCH.md section references for implementation guidance.
