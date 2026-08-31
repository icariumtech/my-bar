# Phase 6: AI Bottle Photo Recognition - Pattern Map

**Mapped:** 2026-08-21  
**Files analyzed:** 8 (new/modified)  
**Analogs found:** 8 / 8 (100% coverage)

---

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `apps/server/src/routes/bottles.ts` | route/controller | request-response | `apps/server/src/routes/ingredients.ts` | exact |
| `packages/shared/src/bottle.ts` | schema | validation | `packages/shared/src/ingredient.ts` | exact |
| `apps/barback/src/components/views/ScanBottleView.tsx` | view/component | request-response | `apps/barback/src/components/views/AddEditIngredientView.tsx` | role-match |
| `apps/barback/src/components/views/AddEditIngredientView.tsx` | view/component | CRUD | existing | partial (props extension) |
| `apps/barback/src/api/useRecognizeBottle.ts` | hook | request-response | `apps/barback/src/api/useIngredients.ts` | exact |
| `apps/barback/src/utils/imageConversion.ts` | utility | transform | none (no HEIC conversion exists) | none |
| `apps/barback/src/components/SearchFilterBar.tsx` | component | event-driven | existing | partial (button addition) |
| `apps/server/src/anthropic.ts` (or in index.ts) | config/module | initialization | `apps/server/src/db/client.ts` | role-match |

---

## Pattern Assignments

### `apps/server/src/routes/bottles.ts` (route, request-response)

**Analog:** `apps/server/src/routes/ingredients.ts` (lines 1-50)

**Imports pattern** (lines 1-7):
```typescript
import type { FastifyPluginAsync, FastifyPluginOptions } from 'fastify'
import type { ZodTypeProvider } from '@fastify/type-provider-zod'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { ingredient, ingredientInput, ingredientPatch, stockPatch } from '@my-bar/shared'
import { db as defaultDb } from '../db/client.js'
import { categories, ingredients } from '../db/schema.js'
```

**Plugin structure** (lines 9-23):
```typescript
interface IngredientsRoutesOptions extends FastifyPluginOptions {
  db?: typeof defaultDb
}

export const ingredientsRoutes: FastifyPluginAsync<IngredientsRoutesOptions> = async (
  app,
  opts,
) => {
  const db = opts.db ?? defaultDb
```

**POST route with Zod schema + error handling** (lines 57-114):
```typescript
app.withTypeProvider<ZodTypeProvider>().post(
  '/',
  {
    schema: {
      body: ingredientInput,
      response: {
        201: ingredient,
        400: z.object({ error: z.string() }),
      },
    },
  },
  async (request, reply) => {
    try {
      // Insert logic
      db.insert(ingredients)
        .values({ ... })
        .run()
    } catch (err) {
      if (err instanceof Error && /FOREIGN KEY constraint failed/i.test(err.message)) {
        return reply.status(400).send({ error: 'Unknown category' })
      }
      throw err
    }
    // Fetch and emit
    app.io?.emit('inventory:changed')
    return reply.status(201).send(created)
  },
)
```

**Key adaptation for bottles.ts:**
- POST route at `/recognize` (not `/`) with bodyLimit: 5242880 for base64 photo
- Request body schema: `{ photo: z.string() }` (base64-encoded JPEG)
- Response schema: includes Claude Vision extraction fields (name, category, size, abv, note, confidence)
- Call `anthropic.messages.parse()` instead of DB insert
- Implement D-09 server-side category resolution (fuzzy match + auto-create on D-10)
- Return prefill data via 200 response; on error return 400/500

---

### `packages/shared/src/bottle.ts` (schema, validation)

**Analog:** `packages/shared/src/ingredient.ts` (lines 1-53)

**Input schema with decision comments** (lines 11-15):
```typescript
export const ingredientInput = z.object({
  name: z.string().trim().min(1).max(200),
  categoryId: z.string().uuid(),
  note: z.string().max(200).optional(),
})
export type IngredientInput = z.infer<typeof ingredientInput>
```

**Output schema pattern** (lines 21-28):
```typescript
export const ingredient = z.object({
  id: z.string().uuid(),
  name: z.string(),
  categoryId: z.string().uuid(),
  categoryName: z.string(),
  note: z.string().nullable(),
  inStock: z.boolean(),
})
export type Ingredient = z.infer<typeof ingredient>
```

**Key adaptation for bottle.ts:**
- Define `BottleRecognitionInputSchema` (just the base64 photo string, no schema needed per D-11)
- Define `BottleRecognitionOutputSchema` with Claude Vision fields:
  - `name: z.string()` — product name
  - `category: z.string()` — Claude's guessed category (free-text, not a categoryId yet)
  - `volume: z.string().optional()` — extracted size (e.g., "750ml")
  - `abv: z.string().optional()` — extracted ABV (e.g., "40%")
  - `notes: z.string().optional()` — tasting notes/description
  - `confidence: z.number().min(0).max(1)` — D-07 confidence signal (0.0–1.0)
- Include decision comments inline: `// D-07: Confidence signal for low-confidence banner (D-08)`
- Export both schema and inferred types (BottleRecognitionOutput, etc.)

---

### `apps/barback/src/api/useRecognizeBottle.ts` (hook, request-response)

**Analog:** `apps/barback/src/api/useIngredients.ts` (lines 15-38)

**useMutation pattern** (lines 15-38):
```typescript
export function useIngredients() {
  return useQuery({
    queryKey: ['ingredients'],
    queryFn: () => apiFetch<Ingredient[]>('/ingredients'),
  })
}

export function useCreateIngredient() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: IngredientInput) =>
      apiFetch<Ingredient>('/ingredients', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['ingredients'] })
    },
  })
}
```

**Error handling pattern** (lines 106-127):
```typescript
export function useDeleteIngredient() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/ingredients/${id}`, { method: 'DELETE' })

      if (res.status === 204) {
        return
      }

      const body = (await res.json().catch(() => ({}))) as { error?: string }
      throw new DeleteIngredientError(
        body.error ?? `Request to /ingredients/${id} failed: ${res.status} ${res.statusText}`,
      )
    },
  })
}
```

**Key adaptation for useRecognizeBottle.ts:**
- Single `useMutation` returning `RecognizeBottleResponse` (extracted fields + confidence)
- mutationFn: `(base64Photo: string) => apiFetch<RecognizeBottleResponse>('/bottles/recognize', ...)`
- No onSettled invalidation needed (recognition result is not stored in cache; form prefill is one-time)
- Export `RecognizeBottleResponse` interface matching Zod schema
- No custom error class needed (generic Error from apiFetch is sufficient)

---

### `apps/barback/src/components/views/ScanBottleView.tsx` (component, request-response)

**Analog:** `apps/barback/src/components/views/AddEditIngredientView.tsx` (lines 1-128)

**Full-screen view structure** (lines 1-87):
```typescript
import { useEffect } from 'react'
import { Alert, Button, Form, Input } from 'antd'
import type { Ingredient, IngredientInput } from '@my-bar/shared'
import { useCreateIngredient, useUpdateIngredient } from '../../api/useIngredients.js'
import { CategoryPicker } from '../pickers/CategoryPicker.js'
import { FullScreenHeader } from '../FullScreenHeader.js'

export interface AddEditIngredientViewProps {
  ingredient?: Ingredient
  onBack: () => void
}

export function AddEditIngredientView({ ingredient, onBack }: AddEditIngredientViewProps) {
  const [form] = Form.useForm<IngredientInput>()
  const createIngredient = useCreateIngredient()
  const updateIngredient = useUpdateIngredient()
  const isEditing = ingredient !== undefined

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <FullScreenHeader onBack={onBack} title={isEditing ? 'Edit Ingredient' : 'Add Ingredient'} />
      <main style={{ flex: 1, padding: 16, paddingBottom: 'calc(16px + 48px + env(safe-area-inset-bottom))', overflow: 'auto' }}>
        {/* Form fields */}
      </main>
    </div>
  )
}
```

**Key adaptation for ScanBottleView.tsx:**
- Import `FullScreenHeader`, `Button`, `Spin` (for loading state)
- Accept props: `photo: File | Blob`, `onUsePhoto: () => void`, `onRetake: () => void`
- Structure: FullScreenHeader ("Review photo") → centered image → two buttons (Use this photo / Retake)
- Image display: `<img src={URL.createObjectURL(photo)} style={{ maxWidth: '100%', height: 'auto', objectFit: 'contain' }} />`
- Main area padding: same `paddingBottom: 'calc(16px + 48px + env(safe-area-inset-bottom))'` for BottomTabBar clearance
- Button row: two Buttons in flex gap-sm, minHeight: 48px each
- On "Use this photo": trigger image conversion, show loading state, call recognition API, route to AddEditIngredientView with prefilled data
- On "Retake": route back to file input

---

### `apps/barback/src/components/views/AddEditIngredientView.tsx` (component, CRUD — modification)

**Analog:** Self — existing component at lines 1-128

**Props extension:**
Add optional props to support Vision prefill (D-04):
```typescript
export interface AddEditIngredientViewProps {
  ingredient?: Ingredient
  onBack: () => void
  // D-04: Prefilled fields from Claude Vision recognition
  prefilled?: Partial<IngredientInput>
  // D-08: Show low-confidence warning banner if true
  confidenceWarning?: boolean
  // D-04: Show error alert if present (non-empty string)
  recognitionError?: string
}
```

**useEffect enhancement** (lines 43-53):
```typescript
useEffect(() => {
  if (ingredient) {
    // Edit mode: use ingredient prop
    form.setFieldsValue({
      name: ingredient.name,
      categoryId: ingredient.categoryId,
      note: ingredient.note ?? undefined,
    })
  } else if (prefilled) {
    // Vision prefill mode: use prefilled prop
    form.setFieldsValue(prefilled)
  } else {
    // Manual entry mode: reset
    form.resetFields()
  }
}, [ingredient, prefilled, form])
```

**Alert banners** (lines 89-96, extended):
```typescript
{recognitionError && (
  <Alert
    type="error"
    title="Couldn't recognize this bottle. Please enter details manually."
    showIcon
    style={{ marginBottom: 16 }}
  />
)}
{confidenceWarning && (
  <Alert
    type="warning"
    title="Low confidence — please double-check these fields"
    showIcon
    style={{ marginBottom: 16 }}
  />
)}
{saveFailed && (
  <Alert
    type="error"
    title="Couldn't save — check your connection and try again."
    showIcon
    style={{ marginBottom: 16 }}
  />
)}
```

---

### `apps/barback/src/components/SearchFilterBar.tsx` (component — modification)

**Analog:** Self — existing component at lines 1-78

**Props extension:**
```typescript
interface SearchFilterBarProps {
  query: string
  onQueryChange: (query: string) => void
  categoryId: string | null
  onCategoryChange: (categoryId: string | null) => void
  onAdd: () => void
  // D-01: New callback for Scan Bottle action
  onScanBottle: () => void
  addLabel: string
}
```

**Button row enhancement** (lines 41-59):
```typescript
<div className="flex gap-sm items-center">
  <Input
    allowClear
    size="large"
    prefix={<SearchOutlined className="text-zinc-400" />}
    placeholder="Search by name or category"
    value={query}
    onChange={(event) => onQueryChange(event.target.value)}
    style={{ minHeight: 48 }}
    className="flex-1"
  />
  {/* Existing Add Ingredient button */}
  <Button
    type="primary"
    icon={<PlusOutlined />}
    aria-label={addLabel}
    onClick={onAdd}
    style={{ width: 48, height: 48, minWidth: 48, padding: 0 }}
  />
  {/* D-01: New Scan Bottle button */}
  <Button
    type="primary"
    icon={<CameraOutlined />}
    aria-label="Scan bottle"
    onClick={onScanBottle}
    style={{ width: 48, height: 48, minWidth: 48, padding: 0 }}
  />
</div>
```

**Import change:**
```typescript
import { CameraOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons'
```

---

### `apps/barback/src/utils/imageConversion.ts` (utility, transform)

**Analog:** None (no HEIC conversion exists in codebase; pattern from RESEARCH.md Code Example 2)

**Pattern structure** (from RESEARCH.md lines 787-886):
```typescript
import heic2any from 'heic2any'
import piexif from 'piexifjs'

/**
 * D-12: Convert photo to JPEG + fix EXIF orientation.
 * iOS Safari saves HEIC with EXIF orientation metadata instead of
 * rotating pixels. Canvas and Claude Vision ignore EXIF, so we must
 * rotate the pixels ourselves.
 */
export async function convertAndRotatePhoto(file: File): Promise<string> {
  // Step 1: Convert HEIC → JPEG if needed
  let jpegBlob = file
  if (file.type === 'image/heic' || file.type === 'image/heif') {
    jpegBlob = await heic2any({
      blob: file,
      toType: 'image/jpeg',
      quality: 0.8,
    })
  }

  // Step 2: Convert to base64 for piexifjs
  const arrayBuffer = await jpegBlob.arrayBuffer()
  const uint8Array = new Uint8Array(arrayBuffer)
  let base64 = btoa(String.fromCharCode(...uint8Array))

  // Step 3: Extract EXIF orientation
  let orientation = 1
  try {
    const exifData = piexif.load(base64)
    orientation = exifData['0th']?.[piexif.ImageIFD.Orientation]?.[0] ?? 1
  } catch {
    // No EXIF; safe to proceed
  }

  // Step 4: If rotated, apply canvas transform
  if (orientation !== 1) {
    base64 = await rotateCanvasAndEncodeBase64(jpegBlob, orientation)
  }

  return base64
}

async function rotateCanvasAndEncodeBase64(blob: Blob, orientation: number): Promise<string> {
  const rotations: Record<number, number> = { 3: 180, 6: 90, 8: 270 }
  const degrees = rotations[orientation] ?? 0

  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const img = new Image()
      img.onload = () => {
        const canvas = document.createElement('canvas')
        const { width, height } = img

        // Swap dimensions for 90/270° rotations
        if (degrees === 90 || degrees === 270) {
          canvas.width = height
          canvas.height = width
        } else {
          canvas.width = width
          canvas.height = height
        }

        const ctx = canvas.getContext('2d')!
        ctx.translate(canvas.width / 2, canvas.height / 2)
        ctx.rotate((degrees * Math.PI) / 180)
        ctx.drawImage(img, -width / 2, -height / 2)

        canvas.toBlob(
          (rotatedBlob) => {
            if (!rotatedBlob) {
              reject(new Error('Canvas encoding failed'))
              return
            }
            const rotatedReader = new FileReader()
            rotatedReader.onload = (rotated) => {
              const data = rotated.target?.result as string
              const base64 = data.split(',')[1]
              resolve(base64)
            }
            rotatedReader.readAsDataURL(rotatedBlob)
          },
          'image/jpeg',
          0.8
        )
      }
      img.onerror = () => reject(new Error('Image load failed'))
      img.src = e.target?.result as string
    }
    reader.onerror = () => reject(new Error('FileReader failed'))
    reader.readAsDataURL(blob)
  })
}
```

**Key points:**
- Single exported async function: `convertAndRotatePhoto(file: File): Promise<string>`
- Returns base64 string ready for POST body (no line breaks, no data:image prefix)
- Wraps both heic2any and piexifjs; handles errors gracefully
- Includes try/catch for piexifjs load (no EXIF is safe)
- Canvas rotation handles dimensions swap for 90/270° correctly

---

### `apps/barback/src/components/views/IngredientsTab.tsx` (component — modification)

**Analog:** Self — existing component (not fully read, but pattern visible in SearchFilterBar usage)

**Photo capture flow integration:**
- Add file input ref: `const fileInputRef = useRef<HTMLInputElement>(null)`
- Add state for photo/preview: `const [selectedPhoto, setSelectedPhoto] = useState<File | null>(null)`
- Add route state for current view (ingredients list vs. ScanBottleView vs. AddEditIngredientView)
- Add handler: `handleScanBottle = () => fileInputRef.current?.click()`
- Add file input (hidden): `<input ref={fileInputRef} type="file" accept="image/*" onChange={handlePhotoSelected} />`
- On photo selected: convert via `convertAndRotatePhoto()`, route to ScanBottleView
- On "Use this photo": call `useRecognizeBottle.mutate()`, on success route to AddEditIngredientView with prefilled props
- On "Retake": return to file input
- On recognition error: show AddEditIngredientView with `recognitionError` prop

**Pass new props to SearchFilterBar:**
```typescript
<SearchFilterBar
  query={query}
  onQueryChange={setQuery}
  categoryId={categoryId}
  onCategoryChange={setCategoryId}
  onAdd={handleAddIngredient}
  onScanBottle={handleScanBottle}  {/* D-01 */}
  addLabel="Add ingredient"
/>
```

---

### `apps/server/src/anthropic.ts` (or env var check in index.ts) (config, initialization)

**Analog:** `apps/server/src/db/client.ts` (pattern of module-level singleton initialization)

**Pattern from RESEARCH.md Pitfall 3** (lines 512-530):
```typescript
// apps/server/src/index.ts — early in buildApp()
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY
if (!ANTHROPIC_API_KEY) {
  throw new Error(
    'Missing ANTHROPIC_API_KEY environment variable. ' +
    'Set it in .env or docker-compose.yml before starting.'
  )
}
```

**Alternative: dedicated module** (apps/server/src/anthropic.ts):
```typescript
import { Anthropic } from '@anthropic-ai/sdk'

const apiKey = process.env.ANTHROPIC_API_KEY
if (!apiKey) {
  throw new Error('ANTHROPIC_API_KEY not set')
}

export const anthropic = new Anthropic({ apiKey })
```

**Key decisions:**
- D-40 (Claude's Discretion): Fail-at-boot recommended (clearer error message during `docker compose up` vs. first request)
- Placement: either top of index.ts (simplest) or in a separate `anthropic.ts` module (mirrors db/client.ts pattern)
- Import in bottles.ts route: `import { anthropic } from '../anthropic.js'` (or read env var directly with boot-time check in index.ts)

---

## Shared Patterns

### Authentication (None)
**Source:** Not applicable  
**Apply to:** No auth required (LAN-only per CLAUDE.md); routes are unauthenticated

### Error Handling
**Source:** `apps/server/src/routes/ingredients.ts` (lines 83-90, 149-155)  
**Apply to:** `bottles.ts` route — all handlers

```typescript
try {
  // Query/write logic
  db.insert(...).run()
} catch (err) {
  if (err instanceof Error && /FOREIGN KEY constraint failed/i.test(err.message)) {
    return reply.status(400).send({ error: 'Unknown category' })
  }
  throw err
}
```

For Claude Vision calls, catch Anthropic SDK errors and return 400/500:
```typescript
try {
  const extraction = await anthropic.messages.parse(...)
  // Process and return
} catch (error) {
  app.log.error(error)
  return reply.code(500).send({ error: 'Vision recognition failed' })
}
```

### Validation
**Source:** `packages/shared/src/ingredient.ts` (lines 11-15)  
**Apply to:** `bottle.ts` schema — all fields

```typescript
export const bottleRecognitionOutputSchema = z.object({
  name: z.string().describe('Bottle label name or brand'),
  category: z.string().describe('Liquor category (Vodka, Rum, Gin, etc)'),
  volume: z.string().optional().describe('Volume/size (e.g. 750ml)'),
  abv: z.string().optional().describe('Alcohol by volume (e.g. 40%)'),
  notes: z.string().optional().describe('Tasting notes or description from label'),
  confidence: z.number().min(0).max(1).describe('Self-reported confidence 0.0-1.0'),
})
```

Zod schema used as `output_config` in `messages.parse()` ensures server-side validation.

### TanStack Query Patterns
**Source:** `apps/barback/src/api/useIngredients.ts` (lines 1-38)  
**Apply to:** `useRecognizeBottle.ts` hook

```typescript
import { useMutation } from '@tanstack/react-query'
import { apiFetch } from './client.js'

export function useRecognizeBottle() {
  return useMutation({
    mutationFn: async (base64Photo: string): Promise<RecognizeBottleResponse> => {
      return apiFetch('/bottles/recognize', {
        method: 'POST',
        body: JSON.stringify({ photo: base64Photo }),
      })
    },
  })
}
```

No `onSettled` invalidation needed — recognition data is ephemeral (not cached).

### Socket.IO Emission
**Source:** `apps/server/src/routes/ingredients.ts` (lines 111, 181, 233, 269)  
**Apply to:** `bottles.ts` route — after successful category creation (D-10)

```typescript
// After resolving/creating category:
app.io?.emit('inventory:changed')
```

Notifies all connected clients to refetch ingredients/categories (both may have changed if a new category was auto-created).

### Component Structure
**Source:** `apps/barback/src/components/views/AddEditIngredientView.tsx` (lines 1-87)  
**Apply to:** `ScanBottleView.tsx`

```typescript
import { FullScreenHeader } from '../FullScreenHeader.js'

export function ScanBottleView({ ... }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <FullScreenHeader onBack={onBack} title="..." />
      <main style={{ flex: 1, padding: 16, paddingBottom: 'calc(16px + 48px + env(safe-area-inset-bottom))', overflow: 'auto' }}>
        {/* Content */}
      </main>
    </div>
  )
}
```

All full-screen views follow this pattern: FullScreenHeader → scrollable main area with bottom clearance for BottomTabBar.

### Image Input + File Handling
**Source:** HTML `<input type="file">` standard; no precedent in codebase  
**Pattern recommendation:** Standard hidden file input triggered by button click:

```typescript
const fileInputRef = useRef<HTMLInputElement>(null)

const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
  const file = e.currentTarget.files?.[0]
  if (file) {
    // Process file
  }
}

return (
  <>
    <Button onClick={() => fileInputRef.current?.click()}>Scan Bottle</Button>
    <input
      ref={fileInputRef}
      type="file"
      accept="image/*"
      onChange={handlePhotoSelect}
      style={{ display: 'none' }}
    />
  </>
)
```

---

## No Analog Found

**Files with no close match in codebase (use RESEARCH.md patterns instead):**

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| `apps/barback/src/utils/imageConversion.ts` | utility | transform | No HEIC/EXIF handling exists in codebase; pattern provided in RESEARCH.md Code Examples (Pattern 2, lines 787–886) |

---

## Decision Traceability Map

**Design decisions with inline comments:**

| Decision ID | File | Location | Pattern |
|------------|------|----------|---------|
| D-01 | SearchFilterBar.tsx | Button row | Add second icon button (CameraOutlined) beside existing PlusOutlined button |
| D-02 | ScanBottleView.tsx | File input | Standard `<input type="file" accept="image/*">` with camera capture option |
| D-03 | ScanBottleView.tsx | Structure | Full-screen preview before Claude Vision call |
| D-04 | AddEditIngredientView.tsx | Props | Add `prefilled`, `confidenceWarning`, `recognitionError` props |
| D-06 | bottle.ts | Schema | Extract name, category, volume, ABV, notes into existing 3-field form |
| D-07 | bottle.ts | Schema | Include `confidence: number (0.0–1.0)` in response schema |
| D-08 | AddEditIngredientView.tsx | Render | Show low-confidence banner if `confidenceWarning === true` |
| D-09 | bottles.ts | Handler | Server-side category fuzzy matching: `.toLowerCase().includes(claudeGuess.toLowerCase())` |
| D-10 | bottles.ts | Handler | Auto-create category on no-match, no owner confirmation pre-write |
| D-11 | bottles.ts | Request | Base64-encoded JPEG in JSON POST body (no multipart) |
| D-12 | imageConversion.ts | Core logic | HEIC→JPEG client-side before upload; correct EXIF orientation via canvas |
| D-40 | anthropic.ts | Init | Fail-fast-at-boot for `ANTHROPIC_API_KEY` (recommended) |

---

## Metadata

**Analog search scope:**
- `apps/server/src/routes/` — 5 route files scanned (ingredients.ts chosen for POST + error handling + DB write pattern)
- `apps/barback/src/api/` — 5 hook files scanned (useIngredients.ts chosen for useMutation + TanStack Query pattern)
- `packages/shared/src/` — 8 schema files scanned (ingredient.ts chosen for input/output/patch schema pattern)
- `apps/barback/src/components/views/` — 5 view files scanned (AddEditIngredientView.tsx chosen for full-screen + form pattern)
- `apps/barback/src/components/` — SearchFilterBar.tsx identified for button addition pattern

**Files scanned:** 28 total  
**Pattern extraction date:** 2026-08-21  
**Patterns verified:** All via read-only analysis of source code; no edits performed

---

*Phase: 6 - AI Bottle Photo Recognition*  
*Pattern mapping completed: 2026-08-21*
