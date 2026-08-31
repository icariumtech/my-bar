# Phase 8: AI Bottle Web Lookup & Verification - Pattern Map

**Mapped:** 2026-08-23
**Files analyzed:** 9 (1 new utility, 1 new test, 1 new migration, 6 modifications)
**Analogs found:** 8 / 9

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `apps/server/src/routes/bottles.ts` | controller | request-response | `apps/server/src/routes/bottles.ts` (Phase 6) | exact |
| `apps/server/src/utils/imageProcessing.ts` | utility | file-I/O / stream | `apps/barback/src/utils/imageConversion.ts` | role-match |
| `apps/server/src/db/schema.ts` | config | data model | `apps/server/src/db/schema.ts` (existing) | exact |
| `packages/shared/src/bottle.ts` | config | data model | `packages/shared/src/bottle.ts` (Phase 6) | exact |
| `apps/barback/src/components/views/AddEditIngredientView.tsx` | component | request-response | `apps/barback/src/components/views/AddEditIngredientView.tsx` (Phase 6) | exact |
| `apps/server/src/routes/bottles.test.ts` | test | testing | `apps/server/src/routes/bottles.test.ts` (Phase 6) | exact |
| `apps/server/src/utils/imageProcessing.test.ts` | test | testing | `apps/barback/src/utils/imageConversion.test.ts` | role-match |
| `apps/barback/src/components/views/AddEditIngredientView.test.tsx` | test | testing | `apps/barback/src/components/views/AddEditIngredientView.test.tsx` | role-match |
| `apps/server/drizzle/0001_*.sql` | migration | schema change | No existing migrations | first migration |

## Pattern Assignments

### `apps/server/src/routes/bottles.ts` (controller, request-response)

**Analog:** `apps/server/src/routes/bottles.ts` (Phase 6 — extending the same file)

**File structure & imports** (lines 1-14):
```typescript
import type { FastifyPluginAsync, FastifyPluginOptions } from 'fastify'
import type { ZodTypeProvider } from '@fastify/type-provider-zod'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { bottleRecognitionExtraction, recognizeBottleInput, recognizeBottleOutput } from '@my-bar/shared'
import { db as defaultDb } from '../db/client.js'
import { categories } from '../db/schema.js'
import { getAnthropicClient } from '../anthropic.js'
```

**Anthropic client interface pattern** (lines 19-26):
```typescript
export interface AnthropicVisionClient {
  messages: {
    parse(params: unknown): Promise<{ stop_reason: string | null; parsed_output: any | null }>
  }
}
```

**Phase 8 update:** Extend `AnthropicVisionClient` interface to support `messages.create()` with tools:
```typescript
export interface AnthropicVisionClient {
  messages: {
    parse(params: unknown): Promise<{ stop_reason: string | null; parsed_output: any | null }>
    create(params: unknown): Promise<{ content: Array<{ type: string; [key: string]: unknown }> }>
  }
}
```

**Route plugin registration pattern** (lines 172-273):
```typescript
export const bottlesRoutes: FastifyPluginAsync<BottlesRoutesOptions> = async (app, opts) => {
  const db = opts.db ?? defaultDb

  app.withTypeProvider<ZodTypeProvider>().post(
    '/recognize',
    {
      bodyLimit: 5_242_880,
      schema: { body: recognizeBottleInput, response: { 200: recognizeBottleOutput } },
    },
    async (request, reply) => {
      const anthropicClient = opts.anthropicClient ?? getAnthropicClient()
      try {
        // Handler logic
        return reply.status(200).send(result)
      } catch (err) {
        app.log.error(err)
        return reply.status(500).send({ error: 'Generic message' })
      }
    },
  )
}
```

**Error handling pattern** (lines 264-269):
```typescript
catch (err) {
  // T-06-03: never include the underlying SDK error message/stack
  app.log.error(err)
  return reply.status(500).send({ error: 'Vision recognition failed' })
}
```

**Phase 8 new function: messages.create() with tools** (from RESEARCH.md Pattern 1):
```typescript
export async function extractBottleViaVisionAndWeb(
  client: AnthropicVisionClient,
  photoBase64: string,
  existingCategoryNames: string[],
): Promise<{ extracted: BottleRecognitionExtraction; webSearchPerformed: boolean; productPhotoBuffer?: Buffer }> {
  const response = await client.messages.create({
    model: 'claude-sonnet-5',
    max_tokens: 2048,
    output_config: { effort: 'low', format: zodOutputFormat(bottleRecognitionExtraction) },
    tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 2 }],
    messages: [{ role: 'user', content: [{ type: 'image', source: {...} }, { type: 'text', text: prompt }] }],
  })
  // Parse response.content for tool blocks and reconcile
  return { extracted, webSearchPerformed, productPhotoBuffer }
}
```

**Category matching utility** (lines 44-50 — existing, reuse):
```typescript
export function findCategoryMatch(
  guess: string,
  categoryRows: { id: string; name: string }[],
): { id: string; name: string } | undefined {
  const normalized = guess.trim().toLowerCase()
  return categoryRows.find((c) => c.name.toLowerCase() === normalized)
}
```

---

### `apps/server/src/utils/imageProcessing.ts` (utility, file-I/O)

**Analog:** `apps/barback/src/utils/imageConversion.ts`

**File structure & imports** (from RESEARCH.md Pattern 2):
```typescript
import sharp from 'sharp'

export async function fetchAndProcessProductPhoto(photoUrl: string): Promise<Buffer> {
  // Fetch the image
  const response = await fetch(photoUrl)
  if (!response.ok) {
    throw new Error(`Photo fetch failed: ${response.statusCode}`)
  }
  const imageBuffer = await response.arrayBuffer()

  // Apply blur + recompress via sharp (D-05)
  const processed = await sharp(Buffer.from(imageBuffer))
    .blur(10)  // Gaussian blur radius
    .jpeg({ quality: 80, progressive: true })
    .toBuffer()

  return processed
}
```

**Graceful degradation pattern** (mirrors imageConversion.ts lines 70-129):
- Function throws on error (caller decides whether to degrade)
- Never degrades internally or catches exceptions
- Calling code in bottles.ts wraps the call in try/catch and continues without photo on failure (D-03)

---

### `apps/server/src/db/schema.ts` (config, data model)

**Analog:** `apps/server/src/db/schema.ts` (existing)

**Table structure pattern** (lines 14-22):
```typescript
export const ingredients = sqliteTable('ingredients', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  categoryId: text('category_id').notNull().references(() => categories.id),
  note: text('note'),
  inStock: integer('in_stock', { mode: 'boolean' }).notNull().default(true),
})
```

**Phase 8 additions** (D-08 field split + D-06 photo BLOB):
```typescript
export const ingredients = sqliteTable('ingredients', {
  // ... existing fields ...
  
  // Phase 8 NEW: split from combined `note` field (D-08)
  abv: text('abv'),  // e.g. "45%", optional
  volume: text('volume'),  // e.g. "750ml", optional
  tastingNotes: text('tasting_notes'),  // e.g. "spicy, oak", optional
  notes: text('notes'),  // Personal annotation, optional
  
  // Phase 8 NEW: product photo storage (D-06)
  productPhoto: text('product_photo'),  // BLOB as hex or base64
})
```

**Column type patterns** (existing):
- `text()` — strings (note, name, category names)
- `integer('field', { mode: 'boolean' })` — boolean (inStock)
- `.notNull()` — required constraint
- `.default(true)` — default value
- `.references(() => table.id)` — foreign key constraint
- `.optional()` — not in schema (all BLOB/text fields are nullable by default)

---

### `packages/shared/src/bottle.ts` (config, data model)

**Analog:** `packages/shared/src/bottle.ts` (Phase 6 — extending the same file)

**Existing Zod schemas** (lines 8-45):
```typescript
export const bottleRecognitionExtraction = z.object({
  name: z.string(),
  category: z.string(),
  volume: z.string().optional(),
  abv: z.string().optional(),
  notes: z.string().optional(),
  confidence: z.number().min(0).max(1),
})

export const recognizeBottleInput = z.object({
  photo: z.string().min(1).max(8_000_000),
})

export const recognizeBottleOutput = z.object({
  name: z.string(),
  categoryId: z.string().uuid().nullable(),
  suggestedCategoryName: z.string(),
  note: z.string().optional(),
  confidence: z.number().min(0).max(1),
})
```

**Phase 8 updates to recognizeBottleOutput** (D-08 field split + web verification):
```typescript
export const recognizeBottleOutput = z.object({
  name: z.string(),
  categoryId: z.string().uuid().nullable(),
  suggestedCategoryName: z.string(),
  // Phase 8: replace single `note` with 4 split fields (D-08)
  abv: z.string().optional(),
  volume: z.string().optional(),
  tastingNotes: z.string().optional(),
  notes: z.string().optional(),
  confidence: z.number().min(0).max(1),
  // Phase 8: web verification metadata (D-10)
  webSearchPerformed: z.boolean().optional(),
  webSearchError: z.string().optional(),
  webResults: z.array(z.object({ url: z.string(), title: z.string() })).optional(),
  productPhoto: z.string().optional(),  // Base64-encoded BLOB
})
```

**Shared constant pattern** (lines 47-51):
```typescript
export const LOW_CONFIDENCE_THRESHOLD = 0.6
```

---

### `apps/barback/src/components/views/AddEditIngredientView.tsx` (component, request-response)

**Analog:** `apps/barback/src/components/views/AddEditIngredientView.tsx` (Phase 6 — extending the same file)

**Props interface pattern** (lines 8-35):
```typescript
export interface AddEditIngredientViewProps {
  ingredient?: Ingredient
  onBack: () => void
  prefilled?: Partial<IngredientInput>
  confidenceWarning?: boolean
  recognitionError?: string
  suggestedCategoryName?: string
  // Phase 8 NEW: add these props for web lookup result
  // webLookupResult?: RecognizeBottleOutput
  // webSearchPerformed?: boolean
}
```

**Form validation rules pattern** (lines 37-42):
```typescript
const nameRules = [
  { required: true, message: 'Name is required' },
  { max: 200, message: 'Name must be 200 characters or fewer' },
]
const categoryRules = [{ required: true, message: 'Category is required' }]
const noteRules = [{ max: 200, message: 'Note must be 200 characters or fewer' }]
```

**Form useForm hook pattern** (line 57):
```typescript
const [form] = Form.useForm<IngredientInput>()
```

**Alert pattern** (lines 117-134):
```typescript
{recognitionError && (
  <Alert
    type="error"
    title="Couldn't recognize this bottle. Please enter details manually."
    showIcon
    closable
    style={{ marginBottom: 16 }}
  />
)}
{confidenceWarning && (
  <Alert type="warning" title="Low confidence — please double-check these fields" showIcon closable style={{ marginBottom: 16 }} />
)}
```

**Form.Item pattern for fields** (lines 144-154):
```typescript
<Form.Item name="name" label="Name" rules={nameRules}>
  <Input placeholder="Bombay Sapphire Gin" maxLength={200} />
</Form.Item>

<Form.Item name="categoryId" label="Category" rules={categoryRules}>
  <CategoryPicker suggestedText={suggestedCategoryName} />
</Form.Item>

<Form.Item name="note" label="Note" rules={noteRules}>
  <Input placeholder="750ml" maxLength={200} />
</Form.Item>
```

**Phase 8 updates** (D-08 field split + D-01 reconciliation + D-10 badge):

Replace single `note` field with 4 fields:
```typescript
<Form.Item name="abv" label="ABV" rules={[{ max: 50 }]}>
  <Input placeholder="45%" maxLength={50} />
</Form.Item>

<Form.Item name="volume" label="Volume/Size" rules={[{ max: 50 }]}>
  <Input placeholder="750ml" maxLength={50} />
</Form.Item>

<Form.Item name="tastingNotes" label="Tasting Notes" rules={[{ max: 200 }]}>
  <Input placeholder="spicy, oak" maxLength={200} />
</Form.Item>

<Form.Item name="notes" label="Notes" rules={[{ max: 200 }]}>
  <Input placeholder="found at..." maxLength={200} />
</Form.Item>
```

**Add ReconciliationField component** (wrapping Alert for D-01 side-by-side display):
```typescript
interface ReconciliationFieldProps {
  fieldName: 'name' | 'category' | 'abv' | 'volume' | 'tastingNotes'
  labelValue: string | null
  webValue: string | null
  onChoose: (value: 'label' | 'web') => void
}

function ReconciliationField({ fieldName, labelValue, webValue, onChoose }: ReconciliationFieldProps) {
  const disagree = labelValue && webValue && labelValue !== webValue
  if (!disagree) return <Input value={labelValue ?? webValue ?? ''} />
  
  return (
    <Alert type="warning" title={`Different ${fieldName} values found`} showIcon>
      <div style={{ display: 'flex', gap: 8 }}>
        <Button onClick={() => onChoose('label')}>Label: {labelValue}</Button>
        <Button onClick={() => onChoose('web')}>Web: {webValue}</Button>
      </div>
    </Alert>
  )
}
```

**Add source badge** (D-10):
```typescript
const verificationBadge = webSearchPerformed ? (
  <Badge status="success" text={webSearchError ? 'Couldn\'t verify online' : 'Verified online'} />
) : null

// Render before the form
{verificationBadge}
```

---

### `apps/server/src/routes/bottles.test.ts` (test, testing)

**Analog:** `apps/server/src/routes/bottles.test.ts` (Phase 6 — extending the same file)

**Test setup pattern** (lines 10-27):
```typescript
describe('POST /api/bottles/recognize', () => {
  let testDb: ReturnType<typeof createTestDb>

  beforeEach(() => {
    testDb = createTestDb()
  })

  afterEach(() => {
    testDb.cleanup()
  })

  function buildTestApp(anthropicClient: AnthropicVisionClient) {
    const app = Fastify()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    app.register(bottlesRoutes, { prefix: '/api/bottles', db: testDb.db, anthropicClient })
    return app
  }
})
```

**Test case pattern** (lines 35-69):
```typescript
it('resolves an existing category case-insensitively and returns the extracted fields', async () => {
  const rumId = seedCategory('Rum')
  const parse = vi.fn().mockResolvedValue({
    stop_reason: 'end_turn',
    parsed_output: { name: 'Bacardi', category: 'rum', volume: '750ml', confidence: 0.92 },
  })
  const app = buildTestApp({ messages: { parse } })

  const res = await app.inject({
    method: 'POST',
    url: '/api/bottles/recognize',
    payload: { photo: 'ZmFrZS1iYXNlNjQ=' },
  })

  expect(res.statusCode).toBe(200)
  const body = res.json()
  expect(body).toMatchObject({ name: 'Bacardi', categoryId: rumId })
})
```

**Error handling test pattern** (lines 83-97):
```typescript
it('returns a generic 500 (never the underlying error text) when the Claude call rejects', async () => {
  const parse = vi.fn().mockRejectedValue(new Error('secret upstream failure detail'))
  const app = buildTestApp({ messages: { parse } })

  const res = await app.inject({ method: 'POST', url: '/api/bottles/recognize', payload: { photo: 'ZmFrZS1iYXNlNjQ=' } })

  expect(res.statusCode).toBe(500)
  const body = res.json()
  expect(body).toEqual({ error: 'Vision recognition failed' })
  expect(JSON.stringify(body)).not.toContain('secret upstream failure detail')
})
```

**Phase 8 new tests** (from RESEARCH.md Validation Architecture):
- Test D-02: `messages.create()` with tools parameter (not `parse()`)
- Test D-03: graceful degradation on empty web results and error codes
- Test D-01: response includes both label and web values for differing fields
- Test D-08: response includes separate `abv`, `volume`, `tastingNotes`, `notes` fields
- Test D-06: response includes `productPhoto` as base64 Buffer

Example test fixture:
```typescript
it('uses messages.create() with web_search tool and returns both label and web values', async () => {
  const create = vi.fn().mockResolvedValue({
    stop_reason: 'end_turn',
    content: [
      { type: 'server_tool_use', name: 'web_search', input: { query: 'Woodford Reserve' } },
      { type: 'web_search_tool_result', content: [{ url: 'https://example.com', title: 'Woodford Reserve' }] },
      { type: 'text', text: JSON.stringify({...}) }  // Claude's extracted output
    ],
    parsed_output: { name: 'Woodford', category: 'Bourbon', volume: '750ml', abv: '45.2%', confidence: 0.95 }
  })
  const app = buildTestApp({ messages: { create } })
  
  const res = await app.inject({ method: 'POST', url: '/api/bottles/recognize', payload: { photo: 'ZmFrZS1iYXNlNjQ=' } })
  
  expect(res.statusCode).toBe(200)
  const body = res.json()
  expect(body).toMatchObject({
    webSearchPerformed: true,
    productPhoto: expect.any(String),  // base64
  })
})
```

---

### `apps/server/src/utils/imageProcessing.test.ts` (test, testing)

**Analog:** `apps/barback/src/utils/imageConversion.test.ts`

**Test structure pattern**:
```typescript
import { describe, it, expect, vi } from 'vitest'
import { fetchAndProcessProductPhoto } from './imageProcessing'

describe('fetchAndProcessProductPhoto', () => {
  it('fetches image, applies blur, and returns processed buffer', async () => {
    // Mock fetch to return a JPEG buffer
    const mockImageBuffer = Buffer.from([...])  // Minimal JPEG
    
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: () => Promise.resolve(mockImageBuffer),
    })
    
    // Mock sharp
    vi.mock('sharp', () => ({
      default: vi.fn((buf) => ({
        blur: vi.fn().mockReturnThis(),
        jpeg: vi.fn().mockReturnThis(),
        toBuffer: vi.fn().mockResolvedValue(Buffer.from([...])),
      })),
    }))
    
    const result = await fetchAndProcessProductPhoto('https://example.com/image.jpg')
    expect(result).toBeInstanceOf(Buffer)
  })

  it('throws on fetch failure', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, statusCode: 404 })
    
    await expect(fetchAndProcessProductPhoto('https://example.com/image.jpg')).rejects.toThrow()
  })
})
```

---

### `apps/barback/src/components/views/AddEditIngredientView.test.tsx` (test, testing)

**Analog:** Existing component test patterns in barback

**Pattern** (for future Phase 8 tests):
```typescript
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AddEditIngredientView } from './AddEditIngredientView'

describe('AddEditIngredientView reconciliation UI', () => {
  it('shows side-by-side reconciliation when label and web values differ (D-01)', () => {
    const prefilled = { name: 'Woodford', abv: '43%' }
    const webLookup = { abv: '45.2%' }  // Different from label
    
    render(
      <AddEditIngredientView
        prefilled={prefilled}
        webLookupResult={webLookup}
        onBack={() => {}}
      />
    )
    
    expect(screen.getByText(/Different abv values found/i)).toBeInTheDocument()
    expect(screen.getByText(/Label: 43%/)).toBeInTheDocument()
    expect(screen.getByText(/Web: 45.2%/)).toBeInTheDocument()
  })

  it('shows source badge "Verified online" when webSearchPerformed=true and no error (D-10)', () => {
    render(
      <AddEditIngredientView
        webLookupResult={{ webSearchPerformed: true, webSearchError: undefined }}
        onBack={() => {}}
      />
    )
    
    expect(screen.getByText('Verified online')).toBeInTheDocument()
  })

  it('shows source badge "Couldn\'t verify online" when webSearchError is present (D-10)', () => {
    render(
      <AddEditIngredientView
        webLookupResult={{ webSearchPerformed: true, webSearchError: 'too_many_requests' }}
        onBack={() => {}}
      />
    )
    
    expect(screen.getByText(/Couldn't verify online/i)).toBeInTheDocument()
  })
})
```

---

### `apps/server/drizzle/0001_add_phase_8_fields.sql` (migration, schema change)

**Pattern** (Drizzle auto-generated — no analog):

After updating `schema.ts` with new columns, run `pnpm --filter @my-bar/server run db:generate` to produce:

```sql
-- Drizzle auto-generated migration (0001_add_phase_8_fields.sql)

-- D-08: split phase 6's combined `note` field into 4 separate optional fields
ALTER TABLE ingredients ADD COLUMN abv TEXT;
ALTER TABLE ingredients ADD COLUMN volume TEXT;
ALTER TABLE ingredients ADD COLUMN tasting_notes TEXT;
ALTER TABLE ingredients ADD COLUMN notes TEXT;

-- D-06: add BLOB column for fetched product photos
ALTER TABLE ingredients ADD COLUMN product_photo TEXT;
```

**Notes:**
- Drizzle migrations are auto-generated; this SQL is deterministic based on schema.ts changes
- Do NOT check migrations into git (generated from schema, added to .gitignore by default)
- Run via `pnpm --filter @my-bar/server run db:push` during deployment
- Old `note` column is kept for backward compat (see Pitfall 5 in RESEARCH.md)

---

## Shared Patterns

### Anthropic SDK Integration (messages.create + tools + structured output)

**Applies to:** `apps/server/src/routes/bottles.ts`

**Source:** Phase 6's bottles.ts + RESEARCH.md Pattern 1

```typescript
// Phase 8: combine messages.create (for tools support) with structured output
const response = await client.messages.create({
  model: 'claude-sonnet-5',
  max_tokens: 2048,
  output_config: {
    effort: 'low',
    format: zodOutputFormat(bottleRecognitionExtraction),  // Reuse Phase 6 schema
  },
  tools: [
    {
      type: 'web_search_20250305',
      name: 'web_search',
      max_uses: 2,  // Capped to avoid excessive searches
    },
  ],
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

// Parse tool blocks from response.content
for (const block of response.content) {
  if (block.type === 'server_tool_use' && block.name === 'web_search') {
    webSearchPerformed = true
  } else if (block.type === 'web_search_tool_result') {
    if (Array.isArray(block.content)) {
      webResults = block.content  // Success
    } else if ('error_code' in block.content) {
      webSearchError = block.content.error_code  // Error (degrade gracefully)
    }
  }
}

// Extract structured output (same as Phase 6)
const extracted = response.parsed_output
```

### Error Handling (Generic messages, no SDK details)

**Applies to:** All route handlers

**Source:** bottles.ts lines 264-269 + ingredients.ts pattern

```typescript
catch (err) {
  app.log.error(err)  // Log full error internally
  return reply.status(500).send({ error: 'Vision recognition failed' })  // Generic message to client
}
```

### Database Query Pattern (Drizzle ORM)

**Applies to:** `apps/server/src/routes/bottles.ts`

**Source:** ingredients.ts + bottles.ts

```typescript
// Read multiple tables with joins
const existingCategories = db.select().from(categories).all()

// Write with error handling
db.insert(ingredients)
  .values({ id, name: request.body.name, categoryId: request.body.categoryId })
  .run()

// Update with conditional fields
db.update(ingredients)
  .set({
    ...(patch.name !== undefined && { name: patch.name }),
    ...(patch.volume !== undefined && { volume: patch.volume }),
  })
  .where(eq(ingredients.id, id))
  .run()
```

### Form Validation Pattern (Zod + antd Form)

**Applies to:** `apps/barback/src/components/views/AddEditIngredientView.tsx`

**Source:** AddEditIngredientView.tsx + bottles.ts

```typescript
// Shared Zod schema in packages/shared
const noteRules = [{ max: 200, message: 'Note must be 200 characters or fewer' }]

// Client-side antd Form.Item
<Form.Item name="note" label="Note" rules={noteRules}>
  <Input placeholder="750ml" maxLength={200} />
</Form.Item>

// Server-side Zod validation on request boundary
app.withTypeProvider<ZodTypeProvider>().post('/', {
  schema: { body: recognizeBottleInput, response: { 200: recognizeBottleOutput } },
}, handler)
```

### Alert/Warning Pattern (antd)

**Applies to:** `apps/barback/src/components/views/AddEditIngredientView.tsx`

**Source:** AddEditIngredientView.tsx lines 117-134

```typescript
{confidenceWarning && (
  <Alert
    type="warning"
    title="Low confidence — please double-check these fields"
    showIcon
    closable
    style={{ marginBottom: 16 }}
  />
)}
```

### Test Database Isolation (Vitest)

**Applies to:** All test files

**Source:** bottles.test.ts lines 10-27

```typescript
import { beforeEach, afterEach } from 'vitest'
import { createTestDb } from '../db/test-helpers'

describe('Route', () => {
  let testDb

  beforeEach(() => {
    testDb = createTestDb()  // Fresh DB per test
  })

  afterEach(() => {
    testDb.cleanup()  // Cleanup per test
  })

  // Tests use testDb.db instead of the live database
})
```

### Mocking Anthropic SDK (vi.fn)

**Applies to:** bottles.test.ts

**Source:** bottles.test.ts lines 35-48

```typescript
const parse = vi.fn().mockResolvedValue({
  stop_reason: 'end_turn',
  parsed_output: { name: 'Bacardi', category: 'rum', confidence: 0.92 },
})
const app = buildTestApp({ messages: { parse } })

const res = await app.inject({ method: 'POST', url: '/api/bottles/recognize', payload: { photo: '...' } })
```

**Phase 8 update:** Mock `messages.create()` in addition to `parse()`:
```typescript
const create = vi.fn().mockResolvedValue({
  stop_reason: 'end_turn',
  content: [
    { type: 'server_tool_use', name: 'web_search', input: { query: 'Woodford' } },
    { type: 'web_search_tool_result', content: [{...}] },
  ],
  parsed_output: {...},
})
const app = buildTestApp({ messages: { create } })
```

---

## No Analog Found

No files lack a close analog; all are extending or paralleling existing code patterns in the codebase.

---

## Metadata

**Analog search scope:** 
- Backend routes: `apps/server/src/routes/`
- Utilities: `apps/server/src/utils/`, `apps/barback/src/utils/`
- Components: `apps/barback/src/components/views/`
- Database: `apps/server/src/db/`
- Shared types: `packages/shared/src/`
- Tests: `*.test.ts`, `*.test.tsx` files

**Files scanned:** 30+ (routes, components, utilities, schema, tests, migrations reference)

**Pattern extraction date:** 2026-08-23

**Confidence levels:**
- Route handler (bottles.ts): HIGH — exact same file, only extending
- Utility (imageProcessing.ts): HIGH — mirrors Phase 6's imageConversion.ts pattern
- Schema (ingredients table): HIGH — exact same table, just adding columns
- Zod schemas (bottle.ts): HIGH — exact same file, just adding fields
- Component (AddEditIngredientView.tsx): HIGH — exact same component, just adding fields + reconciliation UI
- Tests: HIGH — same Vitest + mocking patterns established in Phase 6
- Migration: HIGH — first migration, but pattern is deterministic SQL from Drizzle CLI

**Ready for planning:** Yes. All analogs identified with concrete line numbers and excerpts. Planner can reference these patterns directly when creating implementation tasks.
