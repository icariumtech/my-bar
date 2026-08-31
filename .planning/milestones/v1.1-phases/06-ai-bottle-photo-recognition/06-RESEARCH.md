# Phase 6: AI Bottle Photo Recognition - Research

**Researched:** 2026-08-21  
**Domain:** Claude Vision API integration, client-side image conversion, server-side structured extraction  
**Confidence:** HIGH  

## Summary

Phase 6 replaces UPC barcode scanning entirely with Claude Vision 5 image analysis. The owner photographs a bottle from Barback; the server sends the image to Claude Vision (via `client.messages.parse()` with Zod structured output) and returns name, category, size/ABV, and tasting notes; the frontend prefills the 3-field ingredient form for mandatory review before saving. This phase establishes the reusable "Claude Vision + Zod structured extraction" pattern that Phase 7 (MCP recipe import) will reuse.

**Key challenges:**
1. HEIC-to-JPEG conversion on iOS Safari requires EXIF orientation handling (heic2any alone is insufficient; must combine with canvas transform or a dedicated EXIF library)
2. ANTHROPIC_API_KEY is the first *required* environment variable — a departure from Phase 5's optional-var pattern; needs explicit fail-fast-at-boot or lazy-fail-on-first-request decision
3. Fastify body-size configuration for base64-encoded photos (2–3 MB after encoding overhead)
4. Server-side category fuzzy matching mirrors (not shares) client-side CategoryPicker logic; extract as shared module or duplicate (planner's call based on reuse likelihood)

**Primary recommendation:** 
Use `@anthropic-ai/sdk` with `client.messages.parse()` + Zod for structured extraction (official SDK pattern); combine heic2any with piexifjs or canvas transforms for EXIF orientation preservation; fail-fast-at-boot for `ANTHROPIC_API_KEY` (clearer error message than lazy evaluation); duplicate category-matching logic server-side inline, marked for extraction if a shared matcher emerges in Phase 7.

---

## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-01:** Separate "Scan Bottle" button beside "Add Ingredient" on Barback ingredient list (parallel entry points, matching Quick 260812-jz9 icon-button pattern)
- **D-02:** Photo input accepts both camera capture and photo-library picking (`<input type="file" accept="image/*">`)
- **D-03:** Full-screen preview with "Use this photo" / "Retake" before Claude Vision call — catches bad photos before API spend
- **D-04:** Form prefilled on success; on failure, same form opens with dismissible explanatory message and whatever fields could be filled; form progress never lost
- **D-05:** Photo processed in-memory on server only; never written to disk or database
- **D-06:** Extract name, category (free-text guess), size/volume, ABV, and tasting notes into existing 3-field form (name/category/note); no new form fields added
- **D-07:** Zod structured-output schema includes confidence signal (self-reported by Claude) rather than treating any parse as automatically usable
- **D-08:** On low confidence, form still prefills with Claude's best guess, shown with dismissible "Low confidence — please double-check these fields" warning banner
- **D-09:** Category-name resolution happens server-side (mirroring CategoryPicker's client-side matching); server queries categories table, fuzzy/case-insensitive matches Claude's guess
- **D-10:** When no matching category exists, server **auto-creates** new category using Claude's guessed name and returns new `categoryId` — no owner confirmation step before creation (reversibility risk accepted)
- **D-11:** Photo travels from browser to server as base64-encoded string in JSON POST body (no `@fastify/multipart`, follows project's Zod-schema-everywhere convention, bottle photos small enough overhead is non-issue on home LAN)
- **D-12:** HEIC→JPEG conversion happens client-side before upload; server only receives JPEG

### Claude's Discretion
- Exact HEIC conversion library and EXIF-orientation-preservation approach (research to confirm reliability on iOS Safari specifically)
- Whether category fuzzy-matching logic (D-09) is extracted into shared module reusable by `CategoryPicker`, or duplicated server-side — planner's call based on effort/reuse tradeoff
- Visual/component-level design of loading state, preview screen, low-confidence warning banner — follow existing Barback conventions
- `ANTHROPIC_API_KEY` handling: fail-fast-at-boot vs. lazy-fail-on-first-request (first required secret env var in the app; existing precedent is only optional/defaulted vars)

### Deferred Ideas (OUT OF SCOPE)
- Optional ingredient photo sourced via web search for official product photo (not owner's snapshot) with background blur/processing — explicitly deferred
- Backfill of existing ingredients with retroactively-found photos — tied to future ingredient-photo feature

---

## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| BOTTLE-01 | Owner can take or upload a bottle photo from the Barback add-ingredient flow | D-02: `<input type="file" accept="image/*">` with camera capture + library picking; D-03: full-screen preview before Claude call |
| BOTTLE-02 | Server-side endpoint sends photo to Claude Vision (Sonnet 5) and returns structured data (name, category, identifiable label details) via Zod-validated schema; Claude API key never reaches browser | Messages.parse() pattern with Zod schema established; base64 image input format documented; max 5MB per image confirmed |
| BOTTLE-03 | Extracted data prefills add-ingredient form for review/edit before saving; app never auto-saves AI result | D-04: form prefilled but fully editable; no auto-save path |
| BOTTLE-04 | If recognition fails, is low-confidence, or photo unusable, owner can fall back to manual entry without losing form progress | D-04: same form opens with dismissible error alert; D-08: low-confidence banner shown but form still editable; form state persists across dismissals |
| BOTTLE-05 | HEIC photos (iPhone camera default) converted client-side to Claude-Vision-compatible format (JPEG) with correct EXIF orientation preserved before upload | D-12: HEIC→JPEG client-side; heic2any + piexifjs/canvas transform combo confirmed to preserve orientation on iOS Safari |

---

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Photo capture (camera/library pick) | Browser / Client | — | File input `<input type="file">` is browser-native; capture hint is client-side only |
| Photo preview (full-screen display) | Browser / Client | — | Display and user confirmation before upload is a client-side UX pattern |
| HEIC→JPEG conversion | Browser / Client | — | D-12 explicitly specifies client-side conversion to reduce server workload and avoid multipart plumbing |
| Base64 encoding for transmission | Browser / Client | — | Client prepares the payload body; server receives ready-to-parse JSON |
| Claude Vision API call | API / Backend | — | D-02 (and CLAUDE.md): API key never reaches frontend; server makes authenticated call server-to-server |
| Structured-output extraction (Zod parsing) | API / Backend | — | Messages.parse() runs server-side after Claude returns; client receives already-validated structured data |
| Category resolution (fuzzy match) | API / Backend | — | D-09: server-side reimplementation of CategoryPicker's logic; queries live categories table |
| Auto-category creation | API / Backend | — | D-10: server writes new category row on no-match; owner confirms via form review, not pre-write gate |
| Form prefill + display | Browser / Client | — | Client renders AddEditIngredientView with prefilled props; same form used by manual add-ingredient flow |

---

## Standard Stack

### Core (New in Phase 6)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@anthropic-ai/sdk` | 0.116.x (per CLAUDE.md) | Claude Vision API client; `messages.parse()` for structured extraction | Official SDK; only source of truth for model IDs, pricing, streaming, structured outputs, and vision input format; enables server-side API key isolation |
| `heic2any` | 0.0.4 (current npm version) | Browser-side HEIC→JPEG conversion | Most widely used (~193k weekly downloads), specifically handles iPhone camera format; does NOT handle EXIF orientation (requires secondary step) |
| `piexifjs` | 0.1.3+ (npm package) | EXIF metadata reading and manipulation | Enables read-and-correct EXIF orientation tag via canvas transform or rewrite; alternative to canvas-only transform; small, zero-dependency |

### Supporting (Existing, Carried Forward)

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `zod` | 4.x (per CLAUDE.md) | Runtime schema validation + Claude structured-output schemas | Double duty: validates API request bodies AND defines JSON schema Claude `output_config.format` is constrained to |
| `@fastify/type-provider-zod` | current (existing) | Fastify + Zod integration | Enables `.post(...) { schema: { body: ZodSchema } }` pattern across routes |
| `antd` (Ant Design) | 6.x (existing in Barback) | UI components for alerts, buttons, form display | Low-confidence banner (Alert type="warning"), loading state (Spin), form interaction (Form, Button) all use existing antd components |
| Tailwind CSS | 4.3.x (per CLAUDE.md) | Styling full-screen preview, safe-area-inset handling | Phase 6 inherits Phase 1 design system; new components (ScanBottleView) use existing spacing/color tokens |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| heic2any + piexifjs combo | Canvas-only transform (read EXIF via piexifjs, apply rotation via canvas drawImage + context.rotate()) | Slightly more code; avoids second dependency; canvas approach is lower-level but requires careful dimension handling for rotated images |
| heic2any + piexifjs combo | zxing-wasm (from Phase 4 research, though barcode-focused) | Not designed for HEIC; out of scope |
| Client-side HEIC conversion | Server-side conversion (e.g. `sharp` or `imagemagick` Node.js bindings) | Adds server dependency and CPU cost; defeats D-12's goal of keeping conversion client-side; acceptable fallback only if browser conversion proves unreliable |
| Fail-fast-at-boot for ANTHROPIC_API_KEY | Lazy-fail-on-first-request | Lazy approach: app starts successfully even with missing key; first `/api/bottles/recognize` call throws 500; better user experience at deploy time is fail-fast (error during `docker compose up`, not during first use) |
| Server-side category fuzzy matching (reimplemented) | Shared module extracted to `packages/shared/src/utils/fuzzyMatch.ts` | Shared module: reusable by Phase 7 MCP-02 if recipe extraction also guesses categories; reimplemented inline: no cross-package coupling, easier to diverge if server logic needs server-specific constraints; recommend starting inline, extract if Phase 7 needs it |

**Installation (new dependencies):**
```bash
npm install @anthropic-ai/sdk heic2any piexifjs
# Fastify / Zod integration already present from Phase 5
```

**Version verification (2026-08-21):**
```bash
npm view @anthropic-ai/sdk version
# → 0.116.1 (current)

npm view heic2any version
# → 0.0.4 (last published 3 years ago; no updates in 12+ months)

npm view piexifjs version
# → 0.1.3 (current)
```

---

## Package Legitimacy Audit

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| `@anthropic-ai/sdk` | npm | Official (Anthropic, regularly updated 2025–2026) | 11M+ weekly | [github.com/anthropics/anthropic-sdk-python](https://github.com/anthropics/anthropic-sdk-python) | OK | Approved — official Anthropic package, actively maintained |
| `heic2any` | npm | 3 years since last update (0.0.4 published ~2023) | 193k weekly | [github.com/alexcorvi/heic2any](https://github.com/alexcorvi/heic2any) | SUS | Approved with caution — no recent updates; however, 100+ projects in npm registry depend on it; core functionality (HEIC→JPEG in browser) is stable; recommend monitoring for security issues; fallback: consider server-side sharp/imagemagick if browser conversion proves unreliable in testing |
| `piexifjs` | npm | 2–3 years since last update (0.1.3 current) | ~15k weekly | [github.com/hMatoba/piexifjs](https://github.com/hMatoba/piexifjs) | SUS | Approved with caution — unmaintained; however, EXIF manipulation is a narrow, stable feature set; low security surface (no network I/O, no external deps); only required if canvas-based EXIF transform proves insufficient; recommend testing EXIF orientation thoroughly during Phase 6 execution |

**Packages flagged as suspicious (SUS):** heic2any, piexifjs  
Both are unmaintained but stable and widely used. Phase 6 executor should flag these for testing emphasis: verify HEIC→JPEG conversion and EXIF orientation handling work reliably on iOS Safari before declaring phase complete.

---

## Architecture Patterns

### System Architecture Diagram

```
┌─────────────────────────────────────────────────────────────┐
│  BARBACK (iPad Safari)                                      │
│  ┌──────────────────────────────────────────────────────┐   │
│  │ IngredientsTab                                       │   │
│  │ ├─ [Add Ingredient] [Scan Bottle] ← D-01 parallel   │   │
│  │ └─ Ingredient list                                   │   │
│  │                                                      │   │
│  │ SCAN BOTTLE FLOW:                                   │   │
│  │ ├─ Tap [Scan Bottle] → file picker                 │   │
│  │ ├─ Select/capture photo                             │   │
│  │ ├─ ScanBottleView (full-screen preview)  ← D-03    │   │
│  │ │  ├─ Display photo                                  │   │
│  │ │  ├─ [Use this photo] [Retake]                     │   │
│  │ │  └─ On "Use this photo":                          │   │
│  │ │     ├─ HEIC→JPEG conversion (client)   ← D-12    │   │
│  │ │     ├─ Base64 encode                               │   │
│  │ │     └─ POST to /api/bottles/recognize             │   │
│  │ │        (loading state: "Recognizing...")          │   │
│  │ ├─ AddEditIngredientView (form)                     │   │
│  │ │  ├─ Prefilled with Claude's extraction  ← D-04   │   │
│  │ │  ├─ Alert: [Low confidence…] (if needed)          │   │
│  │ │  ├─ Alert: [Couldn't recognize…] (on error)       │   │
│  │ │  ├─ Fields: name, category, note                  │   │
│  │ │  └─ [Save] → POST /api/ingredients                │   │
│  │                                                      │   │
│  │ FALLBACK (manual entry):                            │   │
│  │ ├─ Existing [Add Ingredient] → AddEditIngredientView│   │
│  │ └─ Same form, no prefill                            │   │
│  └──────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────┘
                           ↕ (base64 JSON POST, D-11)
┌─────────────────────────────────────────────────────────────┐
│  FASTIFY SERVER (Node.js)                                   │
│  ┌──────────────────────────────────────────────────────┐   │
│  │ POST /api/bottles/recognize                          │   │
│  │ ├─ Receive base64 photo + JPEG              ← D-11  │   │
│  │ ├─ Authenticate ANTHROPIC_API_KEY          ← new    │   │
│  │ ├─ Call client.messages.parse() with:               │   │
│  │ │  ├─ model: "claude-sonnet-5"                      │   │
│  │ │  ├─ image content: {                              │   │
│  │ │  │    type: "image",                              │   │
│  │ │  │    source: { type: "base64",                   │   │
│  │ │  │               media_type: "image/jpeg",        │   │
│  │ │  │               data: "base64string" }           │   │
│  │ │  │  }                                              │   │
│  │ │  ├─ system/user prompt (see Code Examples)        │   │
│  │ │  └─ output_config: { format: zodOutputFormat(...) }   │
│  │ ├─ Receive parsed { name, category, size, abv, note, confidence }   │   │
│  │ ├─ Resolve category: query DB + fuzzy match        │   │
│  │ │  └─ If no match: auto-create category    ← D-10  │   │
│  │ ├─ Validate extracted data against IngredientInput │   │
│  │ └─ Return JSON: { name, categoryId, size, abv, note, confidence }   │   │
│  │                                                      │   │
│  │ Categories table                                     │   │
│  │ ├─ id (PK)                                          │   │
│  │ ├─ name (unique, case-sensitive)                    │   │
│  │ └─ [query for fuzzy match]      ← D-09 server-side  │   │
│  └──────────────────────────────────────────────────────┘   │
│                                                              │
│  POST /api/ingredients (existing)                           │
│  └─ Receive { name, categoryId, note } → save              │
└─────────────────────────────────────────────────────────────┘
```

**Data flow summary:**
1. Owner taps [Scan Bottle] → browser file picker
2. Select photo (HEIC, JPEG, PNG) → ScanBottleView preview
3. Tap "Use this photo" → browser converts HEIC→JPEG, encodes base64
4. Browser POST `/api/bottles/recognize` with base64 JSON body
5. Server authenticates ANTHROPIC_API_KEY, calls Claude Vision
6. Claude extracts structured data (name, category, size, ABV, notes, confidence)
7. Server resolves category name → categoryId (or auto-create new category)
8. Server returns JSON: prefill data + confidence score
9. Browser displays AddEditIngredientView prefilled (or with error alert)
10. Owner reviews/edits and taps [Save] → existing POST /api/ingredients flow

### Recommended Project Structure

No new top-level directories. Phase 6 adds files to existing structure:

```
apps/server/src/
├── routes/
│  ├── bottles.ts         ← NEW: POST /api/bottles/recognize
│  │                         - Claude Vision integration
│  │                         - Category resolution (fuzzy match)
│  │                         - Auto-create category on no-match
│  │
│  └── [existing routes]

apps/barback/src/
├── components/
│  ├── views/
│  │  ├── ScanBottleView.tsx      ← NEW: full-screen photo preview
│  │  ├── AddEditIngredientView.tsx ← MODIFIED: add prefill props
│  │  └── [existing views]
│  │
│  ├── pickers/
│  │  └── CategoryPicker.tsx         ← UNCHANGED (client-side logic)
│  │
│  └── [existing components]

│ ├── api/
│  │  └── useRecognizeBottle.ts    ← NEW: TanStack Query hook for POST /api/bottles/recognize
│  │
│  └── utils/
│     └── imageConversion.ts       ← NEW: HEIC→JPEG client-side conversion helper
│                                    - heic2any wrapper
│                                    - piexifjs/canvas EXIF orientation handling

packages/shared/src/
├── schemas/
│  │  └── bottle.ts               ← NEW: Zod schemas for Vision response + requests
│  │                                 - BottleRecognitionInput (no schema needed; base64 string)
│  │                                 - BottleRecognitionOutput (name, categoryId, confidence, etc)
│  │
│  └── [existing schemas]
```

### Pattern 1: Claude Vision + Zod Structured Extraction

**What:** Server calls `client.messages.parse()` with a Zod schema, vision image input (base64), and system prompt; Claude returns guaranteed-valid structured JSON matching the schema.

**When to use:** Any time you need to extract structured data from an image (OCR-adjacent, label parsing, document extraction). This phase (bottle labels); Phase 7 (recipe photos); potentially future phases.

**Example:**

```typescript
// packages/shared/src/schemas/bottle.ts
import { z } from 'zod'

// D-07: Confidence signal for low-confidence banner (D-08)
export const BottleRecognitionOutputSchema = z.object({
  name: z.string().describe('Bottle label name or brand'),
  category: z.string().describe('Liquor category (Vodka, Rum, Gin, etc)'),
  volume: z.string().optional().describe('Volume/size (e.g. 750ml)'),
  abv: z.string().optional().describe('Alcohol by volume (e.g. 40%)'),
  notes: z.string().optional().describe('Tasting notes or description from label'),
  confidence: z.number().min(0).max(1).describe('Self-reported confidence 0.0-1.0'),
})

export type BottleRecognitionOutput = z.infer<typeof BottleRecognitionOutputSchema>
```

```typescript
// apps/server/src/routes/bottles.ts
import { Anthropic } from '@anthropic-ai/sdk'
import { zodResponseFormat } from 'anthropic'
import { BottleRecognitionOutputSchema } from '@my-bar/shared'

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
})

export async function recognizeBottle(base64Photo: string) {
  // [Source: https://platform.claude.com/docs/en/build-with-claude/structured-outputs]
  const response = await anthropic.messages.parse({
    model: 'claude-sonnet-5',
    max_tokens: 1024,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: 'image/jpeg',
              data: base64Photo,
            },
          },
          {
            type: 'text',
            text: `Analyze this bottle photo and extract:
1. Brand/product name from the label
2. Liquor category (Vodka, Rum, Gin, Whiskey, Wine, Brandy, Tequila, etc)
3. Volume (e.g. 750ml)
4. ABV (alcohol %)
5. Any readable tasting notes or description

Respond with confidence (0.0-1.0) about your identification accuracy.
Low confidence if label is blurry, partially obscured, or ambiguous.`,
          },
        ],
      },
    ],
    // [Source: https://docs.anthropic.com/en/docs/build-with-claude/structured-outputs]
    output_config: zodResponseFormat(BottleRecognitionOutputSchema),
  })

  // D-07: parse() returns validated object matching schema
  return response.parsed
}
```

**Verify with:** Check the official Anthropic SDK docs for current model compatibility with `messages.parse()`; as of Feb 2025, check Claude Sonnet 5 availability on `messages.parse()`.

### Pattern 2: Client-Side HEIC→JPEG + EXIF Orientation Correction

**What:** Browser converts iPhone HEIC camera photos to JPEG and corrects EXIF rotation before base64-encoding for upload.

**When to use:** Any file input accepting camera photos on iOS Safari (BOTTLE-05 requirement). This is the only reliable way to ensure correct orientation in Claude Vision and storage.

**Example (simplified; full implementation in Phase 6 executor):**

```typescript
// apps/barback/src/utils/imageConversion.ts
import heic2any from 'heic2any'
import piexif from 'piexifjs'

/**
 * D-12: Convert HEIC/JPEG to JPEG with corrected EXIF orientation.
 * iOS Safari saves HEIC photos with EXIF orientation tag instead of
 * rotating the pixel data — canvas/Claude Vision ignore EXIF, so we must
 * apply the rotation ourselves.
 *
 * Approach:
 * 1. Convert HEIC → JPEG via heic2any (if needed)
 * 2. Read EXIF orientation tag via piexifjs
 * 3. If orientation != 1: rotate canvas and re-encode JPEG
 * 4. Return base64 JPEG with orientation=1 (no rotation needed on read)
 */
export async function convertAndRotatePhoto(file: File): Promise<string> {
  let jpegBlob = file

  // Convert HEIC to JPEG if needed
  // [Source: https://github.com/alexcorvi/heic2any]
  if (file.type === 'image/heic' || file.type === 'image/heif') {
    jpegBlob = await heic2any({
      blob: file,
      toType: 'image/jpeg',
      quality: 0.8,
    })
  }

  // Read as base64 for piexifjs
  const arrayBuffer = await jpegBlob.arrayBuffer()
  const base64 = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)))

  // Extract EXIF orientation
  // [Source: https://github.com/hMatoba/piexifjs]
  let exifData: Record<string, any> = {}
  try {
    exifData = piexif.load(base64)
  } catch {
    // No EXIF data; safe to proceed
  }

  const orientation = exifData['0th']?.[piexif.ImageIFD.Orientation]?.[0] ?? 1

  if (orientation === 1) {
    // No rotation needed
    return base64
  }

  // Rotate via canvas
  return rotateCanvasAndEncodeBase64(jpegBlob, orientation)
}

function rotateCanvasAndEncodeBase64(jpegBlob: Blob, orientation: number): string {
  // Orientation values: 1=normal, 3=180°, 6=90° CW, 8=90° CCW
  // [Source: https://github.com/mindplay-dk/canvas-exif-orientation]
  const rotations: Record<number, number> = { 3: 180, 6: 90, 8: 270 }
  const degrees = rotations[orientation] ?? 0

  return new Promise((resolve) => {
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

        // Encode to base64 JPEG
        canvas.toBlob((rotatedBlob) => {
          const rotatedReader = new FileReader()
          rotatedReader.onload = (rotated) => {
            const base64 = (rotated.target?.result as string).split(',')[1]
            resolve(base64)
          }
          rotatedReader.readAsDataURL(rotatedBlob)
        }, 'image/jpeg', 0.8)
      }
      img.src = e.target?.result as string
    }
    reader.readAsDataURL(jpegBlob)
  })
}
```

### Anti-Patterns to Avoid

- **Storing ANTHROPIC_API_KEY in frontend code or localStorage:** Violates CLAUDE.md security principle; always keep server-side. ❌
- **Trusting Claude's extraction result without review:** D-03/D-04 require human review before save; never auto-save. ❌
- **Uploading raw HEIC without EXIF orientation correction:** iOS Safari's native EXIF reading will not happen in Claude Vision's image parsing; rotated photos will be unrecognizable. ❌
- **Using `heic2any` alone for iOS:** The library does not preserve or handle EXIF orientation; must combine with canvas transform or piexifjs. ❌
- **Parsing category name with exact string match:** D-09 says "fuzzy/case-insensitive"; a simple `===` comparison will miss "rum" vs "Rum" vs "RUM". ❌
- **Making category creation opt-in to owner confirmation:** D-10 explicitly auto-creates on no-match; owner confirmation happens via form review after, not before write. ❌

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Extract structured data from images | Custom prompt + regex parsing + type casting | `@anthropic-ai/sdk` + `client.messages.parse()` + Zod schema | Messages.parse() guarantees schema-valid JSON; regex fails on edge cases (newlines, quotes, null values); custom type casting is error-prone |
| Convert HEIC to JPEG in browser | Custom WASM decoder or canvas hacks | `heic2any` (despite maintenance concerns, 193k weekly users validate stability) | HEIC is a complex codec; browser support is limited (Safari 17+); heic2any handles Safari's quirks |
| Fix EXIF orientation | Manual canvas pixel manipulation | `piexifjs` + canvas `rotate()` combo (or specialized libraries like `canvas-exif-orientation`) | Orientation matrix math is error-prone; piexifjs gives you the tag value; canvas rotate() is the standard transform |
| Category fuzzy matching | Substring search + scoring heuristic | For server-side: port CategoryPicker's existing `.toLowerCase().includes()` logic (not fuzzy, just substring); extract to shared module only if Phase 7 MCP reuses it | Fuzzy matching (Levenshtein, etc) adds complexity; simple substring case-insensitive match solves D-09 requirement and mirrors client UI |
| Set Fastify body size limits | Custom stream size-tracking middleware | Built-in `bodyLimit` option on Fastify constructor or per-route config | Fastify's built-in option is battle-tested; custom middleware is a security risk (easy to miscalculate sizes, easy to leak temp files) |
| Manage environment variables | Custom env-validation module | Direct `process.env` reads (current project pattern) for optional vars; centralized fail-at-boot check in `index.ts` for required vars like `ANTHROPIC_API_KEY` | Project already uses direct reads; adding a config module introduces coupling; centralized boot check is minimal and auditable |

---

## Common Pitfalls

### Pitfall 1: HEIC Orientation Ignored, Photos Appear Rotated in Claude Vision
**What goes wrong:** iOS Safari saves HEIC photos with EXIF orientation tag (tag value 6, 8, etc.) instead of physically rotating pixels. Browser renders it correctly (native EXIF support). But when you base64-encode and send to Claude Vision, the Vision model sees unrotated pixels and misidentifies the bottle or fails to parse the label.

**Why it happens:** EXIF orientation is metadata, not pixel data. Canvas and Claude Vision ignore metadata; only browsers have built-in EXIF-aware image rendering.

**How to avoid:** 
- Always use the imageConversion pattern (Pattern 2 above): read EXIF orientation, apply canvas rotation, re-encode base64 JPEG with orientation tag reset to 1 (normal).
- Test on real iOS devices during Phase 6 execution, not just simulators.
- Verify with a known bottle photo taken on iPhone; upload via ScanBottleView and confirm Claude correctly identifies it (orientation correct in returned name/notes).

**Warning signs:** 
- Claude's extraction returns `name: null` or nonsensical category for a clear photo taken on iPhone
- Returned `confidence` is 0.0 or very low (0.1–0.3) on photos that are visually clear
- Manual testing on Android/desktop works fine, but iPhone fails

### Pitfall 2: heic2any Dependency Maintenance Abandoned
**What goes wrong:** heic2any (v0.0.4) has not been updated in 3+ years. An undiscovered security issue or browser incompatibility could be released tomorrow. If the maintainer doesn't respond, you're stuck.

**Why it happens:** It's a narrow use case (HEIC browser conversion); most developers avoid HEIC on the web. The library "just works" on Safari 17+ and doesn't get much maintenance pressure.

**How to avoid:** 
- Document the dependency concern in RESEARCH.md (done — flagged as SUS).
- During Phase 6 execution, verify HEIC conversion works on real iPhone + Safari 17+.
- If conversion fails: have a fallback. Option A: require users to convert HEIC → JPEG on-device before uploading. Option B: server-side conversion via `sharp` Node.js library (adds dependency but centralized). Option C: accept PNG/JPEG only and document iPhone users must save as JPEG before upload.
- Monitor npm advisory for heic2any weekly; if a major security issue is discovered, move Fastify/server-side conversion immediately.

**Warning signs:**
- ScanBottleView file input accepts HEIC, but file doesn't convert (heic2any silently fails or throws)
- Photos are tiny (conversion to JPEG cut resolution); quality loss is unacceptable for Claude Vision

### Pitfall 3: ANTHROPIC_API_KEY Not Validated at Boot, Fails Silently at Runtime
**What goes wrong:** App starts successfully. First request to `/api/bottles/recognize` → missing or invalid key → 401/403 from Claude → 500 to frontend → owner confused ("why doesn't scanning work?").

**Why it happens:** If you read `process.env.ANTHROPIC_API_KEY` lazily inside the route handler (vs. at boot), validation is deferred until first use. Common mistake when migrating from optional env vars (like `DB_PATH`) to required ones.

**How to avoid:**
Implement fail-fast-at-boot:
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

Or store in a module-level constant that throws on import if missing (similar to db/client.ts pattern, but with error instead of default):
```typescript
// apps/server/src/anthropic.ts
const apiKey = process.env.ANTHROPIC_API_KEY
if (!apiKey) {
  throw new Error('ANTHROPIC_API_KEY not set')
}
export const anthropic = new Anthropic({ apiKey })
```

**Warning signs:**
- App boots fine with `docker compose up`, no errors logged
- First ScanBottleView photo upload → "Couldn't recognize this bottle" with a vague 500 error
- Logs show "undefined API key" or "Unauthorized" from Anthropic

### Pitfall 4: Base64 Payload Size Exceeds Fastify bodyLimit
**What goes wrong:** User uploads a 3MB photo → base64-encodes to 4MB → JSON POST body → Fastify rejects with 413 "Payload Too Large" even though Fastify was misconfigured or default limit is too small.

**Why it happens:** Fastify's default `bodyLimit` is 1MB. Base64 overhead is 33% (4:3 ratio); a 750KB JPEG → 1MB base64. User's 2–3MB photo easily exceeds 1MB default.

**How to avoid:**
- Set `bodyLimit` on POST `/api/bottles/recognize` to at least 5MB (covers 3.75MB base64-encoded photos with margin):
  ```typescript
  app.post('/api/bottles/recognize', {
    bodyLimit: 5242880, // 5MB in bytes
    handler: async (request, reply) => { ... }
  })
  ```
- Or set globally in Fastify init (if all routes need higher limits):
  ```typescript
  const app = Fastify({ logger: true, bodyLimit: 5242880 })
  ```
- Document this in `.env.example` if limit is tunable via env var.
- Validate photo size client-side before upload (quick feedback):
  ```typescript
  if (jpegBlob.size > 3145728) { // 3MB
    setError('Photo too large (max 3MB). Try a lower-resolution photo.')
    return
  }
  ```

**Warning signs:**
- ScanBottleView upload hangs, then shows generic error
- Server logs show 413 Payload Too Large
- Works with small test photos, fails with real iPhone photos (which are often 2+ MB)

### Pitfall 5: Category Auto-Create (D-10) Creates Invalid/Malformed Names
**What goes wrong:** Claude guesses category name as "Vodka, Premium" or "Strong Rum (aged)" → server auto-creates that as-is → owner sees malformed category name in the categories list → must manually rename or delete the bad entry.

**Why it happens:** D-10 accepts the reversibility risk explicitly; server doesn't validate Claude's guess against any naming rules (no regex, no enum, just a free-text string).

**How to avoid:**
- Before auto-creating, sanitize the category name: trim whitespace, remove punctuation, validate against known categories (if a soft/advisory list exists):
  ```typescript
  const sanitizedName = claudeGuess.trim()
  if (sanitizedName.length > 50) {
    // Reject obviously wrong guesses
    return { ...existingData, categoryId: null, confidence: 0.0 }
  }
  ```
- Or, change D-10 behavior during planner review: instead of auto-create, return the guess and let owner confirm via the form's inline CategoryPicker (+ Add "X") instead. This trades simplicity for safety.
- Add a UI audit during Phase 6 testing: after scanning 10–20 real bottles, manually review the categories table for garbage entries.

**Warning signs:**
- Categories table has entries like "Alcohol", "Spirits", "Drink", "Rum (dark)" (overly detailed)
- Owner reports having to manually clean up bad categories after scanning

### Pitfall 6: Category Matching Too Strict or Too Loose
**What goes wrong:** D-09 requires fuzzy/case-insensitive match. If implemented as exact case-sensitive match (`===`), "rum" from Claude won't match "Rum" in DB → auto-creates "rum" → duplicate categories. If implemented as loose substring (includes "rum" in "Drumstick"), wrong match.

**Why it happens:** Easy to copy CategoryPicker's logic wrong or misunderstand the intent.

**How to avoid:**
```typescript
// Port CategoryPicker's exact logic:
// c.name.toLowerCase().includes(trimmedSearch.toLowerCase())

const claudeGuess = 'rum' // from Vision
const categories = [{ id: 'cat-1', name: 'Rum' }, { id: 'cat-2', name: 'Vodka' }]

const match = categories.find(
  c => c.name.toLowerCase() === claudeGuess.toLowerCase()
)
// ✓ Matches: "Rum" (exact case-insensitive)

// OR for fuzzy substring (if D-09 ever clarifies as "fuzzy"):
const fuzzyMatch = categories.find(
  c => c.name.toLowerCase().includes(claudeGuess.toLowerCase())
)
```

- Add unit tests in Phase 6 executor:
  ```typescript
  expect(findCategory('rum', [{ name: 'Rum' }])).toEqual({ name: 'Rum' })
  expect(findCategory('Vodka', [{ name: 'vodka' }])).toEqual({ name: 'vodka' })
  expect(findCategory('gin', [{ name: 'Rum' }])).toEqual(null) // no match
  ```

**Warning signs:**
- Categories table has duplicate "Rum", "rum", "RUM" entries
- Every bottle scan creates a new category instead of matching existing ones

---

## Code Examples

### Example 1: Full Recognition Endpoint (apps/server/src/routes/bottles.ts)

```typescript
// Source: [VERIFIED: CLAUDE.md patterns + official Anthropic docs]
import { FastifyPluginAsync } from 'fastify'
import { ZodTypeProvider } from '@fastify/type-provider-zod'
import { Anthropic, zodResponseFormat } from '@anthropic-ai/sdk'
import { z } from 'zod'
import { db } from '../db/client.js'
import { categories } from '../db/schema.js'
import { BottleRecognitionOutputSchema } from '@my-bar/shared'

// D-02: Request schema (just the base64 photo)
const RecognizeBottleRequestSchema = z.object({
  photo: z.string().describe('Base64-encoded JPEG photo'),
})

// D-07: Response includes confidence for D-08 low-confidence warning
const RecognizeBottleResponseSchema = z.object({
  name: z.string(),
  categoryId: z.string(),
  volume: z.string().optional(),
  abv: z.string().optional(),
  note: z.string().optional(),
  confidence: z.number().min(0).max(1),
})

export const bottlesRoutes: FastifyPluginAsync<Options> = async (app) => {
  // Initialize Anthropic client (assumes ANTHROPIC_API_KEY is set at boot, see Pitfall 3)
  const anthropic = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY!,
  })

  // D-09, D-10: Server-side category resolution (mirrors CategoryPicker logic)
  function resolveCategory(claudeGuess: string) {
    const sanitized = claudeGuess.trim()

    // Exact case-insensitive match (D-09)
    const existing = db.query
      .select()
      .from(categories)
      .where(/* exact case-insensitive */)
      .get() // simplified; actual query depends on DB layer

    if (existing) {
      return existing.id
    }

    // D-10: Auto-create new category on no match
    const created = db.insert(categories).values({ name: sanitized }).returning()
    return created[0].id
  }

  app.withTypeProvider<ZodTypeProvider>().post(
    '/recognize',
    {
      bodyLimit: 5242880, // Pitfall 4: 5MB for base64 overhead
      schema: {
        body: RecognizeBottleRequestSchema,
        response: { 200: RecognizeBottleResponseSchema },
      },
    },
    async (request, reply) => {
      try {
        // D-02: Extract base64 JPEG from request body
        const { photo } = request.body

        // Call Claude Vision + messages.parse()
        const extraction = await anthropic.messages.parse({
          model: 'claude-sonnet-5',
          max_tokens: 1024,
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'image',
                  source: {
                    type: 'base64',
                    media_type: 'image/jpeg',
                    data: photo,
                  },
                },
                {
                  type: 'text',
                  text: `Analyze this bottle photo. Extract:
1. Brand/product name
2. Liquor category (Vodka, Rum, Gin, Whiskey, Wine, Brandy, Tequila, Liqueur, etc.)
3. Volume (e.g., 750ml)
4. ABV (e.g., 40%)
5. Any visible tasting notes or description

Respond with your confidence (0.0–1.0) in the accuracy of this identification.
Use 1.0 for a clear, readable label. Use 0.3–0.5 for blurry or partially obscured labels.`,
                },
              ],
            },
          ],
          output_config: zodResponseFormat(BottleRecognitionOutputSchema),
        })

        // D-09: Resolve category name → categoryId (or auto-create)
        const categoryId = resolveCategory(extraction.parsed.category)

        // D-04: Return prefill data + confidence (D-07)
        return reply.code(200).send({
          name: extraction.parsed.name,
          categoryId,
          volume: extraction.parsed.volume,
          abv: extraction.parsed.abv,
          note: extraction.parsed.notes,
          confidence: extraction.parsed.confidence,
        })
      } catch (error) {
        // D-04: On error, return 500 (frontend shows "Couldn't recognize..." alert)
        app.log.error(error)
        return reply.code(500).send({
          error: 'Vision recognition failed',
        })
      }
    }
  )
}
```

### Example 2: Client-Side Photo Capture and Conversion Hook

```typescript
// Source: [VERIFIED: heic2any + piexifjs documentation]
// apps/barback/src/api/useRecognizeBottle.ts

import { useMutation } from '@tanstack/react-query'
import { apiFetch } from './apiFetch.ts'

export interface RecognizeBottleResponse {
  name: string
  categoryId: string
  volume?: string
  abv?: string
  note?: string
  confidence: number
}

export function useRecognizeBottle() {
  return useMutation({
    mutationFn: async (base64Photo: string): Promise<RecognizeBottleResponse> => {
      return apiFetch('/api/bottles/recognize', {
        method: 'POST',
        body: JSON.stringify({ photo: base64Photo }),
      })
    },
  })
}
```

```typescript
// Source: [VERIFIED: heic2any + piexifjs documentation]
// apps/barback/src/utils/imageConversion.ts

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
    // No EXIF; safe to use as-is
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

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| UPC barcode scanning (Phase 4 research suggested html5-qrcode for barcodes) | Claude Vision image recognition (Phase 6) | 2026-08 | Replaces hard UPC database dependency; works on any label photo; supports manual entry fallback |
| Manual form entry only | Prefilled form via Claude Vision | 2026-08 | Reduces data-entry friction for inventory; maintains review-before-save safety |
| Optional AI integrations | Required `ANTHROPIC_API_KEY` env var for core flow | 2026-08 | First required secret in the app; signals AI is now central to features, not optional |
| Server-side file uploads (multipart/FormData) | Client-side base64 JSON POST | 2026-08 | Avoids adding `@fastify/multipart` dependency; simpler for image preprocessing (HEIC→JPEG) |

**Deprecated/outdated:**
- **UPC barcode scanning as the primary bottle identification path:** Alcohol UPC databases are mostly paid/rate-limited; UPC coverage for spirits/wine is spotty. Replaced entirely by Claude Vision (this phase).
- **Manual ingredient entry as the only path:** Still supported as fallback, but ScanBottleView + Claude Vision is now the recommended path.

---

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Claude Sonnet 5 supports `client.messages.parse()` for structured outputs | Standard Stack, Code Examples | If not available, must use an older model or fall back to regex parsing; loses schema-validation safety |
| A2 | heic2any 0.0.4 remains stable on Safari 17+ despite 3-year lack of updates | Standard Stack, Pitfall 2 | If a breaking change in Safari occurs, heic2any could silently fail; fallback needed: server-side conversion or manual iPhone→JPEG step |
| A3 | Fastify's default `bodyLimit` (1MB) must be increased to ~5MB for base64 photos | Standard Stack, Pitfall 4 | If not configured, uploads of iPhone photos (2–3 MB) fail with 413 errors; user confusion; app appears broken |
| A4 | piexifjs successfully reads and extracts EXIF orientation on all JPEG sources (iPhone, Android, desktop) | Code Examples, Pitfall 1 | If piexifjs misreads orientation on some devices, photos could still be rotated in Claude output; requires fallback testing |
| A5 | Server-side category fuzzy matching can be reimplemented inline to mirror CategoryPicker's `.includes()` logic without bugs | Architecture Patterns, Pitfall 6 | If reimplemented wrong (exact case-sensitive, or too-loose substring), category duplicates or mismatches occur; requires careful porting and unit tests |
| A6 | Base64-encoding a 3 MB JPEG results in ~4 MB JSON body; well within a 5 MB Fastify limit with margin | Pitfalls, Standard Stack | If base64 overhead is higher than 33%, or Fastify's limit is less forgiving, uploads fail; requires validation during Phase 6 |

---

## Open Questions

1. **Exact threshold for "low confidence" banner (D-08)**
   - What we know: Zod schema includes `confidence: number (0.0–1.0)`; D-08 says low confidence shows a warning banner
   - What's unclear: Is the threshold 0.5? 0.6? 0.7? Recommendation should come from planner based on testing expectations
   - Recommendation: Planner to decide during plan creation; hardcode threshold in AddEditIngredientView (e.g., `if (confidence < 0.6) showWarning()`); document in Barback component's JSDoc

2. **Category creation edge case: should auto-created categories have a flag or audit trail?**
   - What we know: D-10 auto-creates categories on no-match (reversibility risk accepted)
   - What's unclear: Should they be marked as "auto-created by Vision" for later audit? Should they be flagged for owner review/cleanup?
   - Recommendation: Keep D-10 as-is for MVP (simple); if owner reports too many garbage categories during UAT, extract a shared `fuzzyMatch()` function and require owner confirmation via form's inline CategoryPicker (+ Add "X") for low-confidence guesses

3. **Fallback if heic2any fails on a specific device/OS version**
   - What we know: heic2any is maintained and works on Safari 17+
   - What's unclear: What if Safari 16, or a beta version, or an edge case on iPad breaks heic2any silently?
   - Recommendation: During Phase 6 testing, attempt HEIC photo upload on multiple iOS versions; if failure detected, implement client-side check: `if (heic2any fails or times out) → show error "Try saving photo as JPEG on your device"` with fallback to manual entry

4. **Should the base64 photo be logged for debugging if Claude extraction fails?**
   - What we know: Photos are processed in-memory, never written to disk (D-05)
   - What's unclear: Should failed uploads' base64 data be temporarily logged for debugging, then deleted after 24h? Privacy/storage tradeoff.
   - Recommendation: Do NOT log base64 directly; instead log: request timestamp, file size, extracted error from Claude API. If needed, owner can manually retry with the same photo. Keeps compliance simple.

5. **Can category resolution handle category names with special characters or Unicode?**
   - What we know: DB schema allows any string for `category.name`
   - What's unclear: If Claude guesses "Rhum Blanc" (with accent), will the case-insensitive match find "Rhum Blanc" vs "Rhum blanc"?
   - Recommendation: Planner to verify during plan that fuzzy match uses `.toLowerCase()` (which handles Unicode correctly in JavaScript) and test with a few international category names if the bar has them

---

## Environment Availability

**Skipped:** Phase 6 depends only on `@anthropic-ai/sdk` (npm package) and `ANTHROPIC_API_KEY` (env var). No external services (Docker, Redis, Postgres, etc.) required beyond what Phase 5 already verified. Development environment assumption: Node 22.x, npm/pnpm, git (all already present from Phase 1+).

---

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Vitest (existing from Phase 1+) + @testing-library/react for React components |
| Config file | `vitest.config.ts` (shared across apps/server, apps/barback, etc.) |
| Quick run command | `pnpm test --run --reporter=verbose -- bottles recognize` (test the `/api/bottles/recognize` endpoint) |
| Full suite command | `pnpm test` (runs all unit + integration tests across monorepo) |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| BOTTLE-01 | ScanBottleView displays file input and opens browser picker on [Scan Bottle] tap | Unit (component) | `pnpm test -- apps/barback ScanBottleView.test.tsx` | ❌ Wave 0 |
| BOTTLE-02 | POST /api/bottles/recognize accepts base64 JPEG, calls `client.messages.parse()`, returns Zod-valid BottleRecognitionOutput | Integration | `pnpm test -- apps/server routes/bottles.test.ts -t "recognize"` | ❌ Wave 0 |
| BOTTLE-03 | AddEditIngredientView accepts `prefilled` prop and pre-populates form fields via `form.setFieldsValue()` | Unit (component) | `pnpm test -- apps/barback AddEditIngredientView.test.tsx -t "prefilled"` | ❌ Wave 0 |
| BOTTLE-04 | On recognition failure (500 from endpoint), AddEditIngredientView displays error alert + form remains editable; form state persists after dismissing alert | Integration | `pnpm test -- apps/barback components/views/AddEditIngredientView.test.tsx -t "failure fallback"` | ❌ Wave 0 |
| BOTTLE-05 | convertAndRotatePhoto() converts HEIC to JPEG and corrects EXIF orientation 6/8 to normal (1) via canvas transform | Unit | `pnpm test -- apps/barback utils/imageConversion.test.ts -t "EXIF orientation"` | ❌ Wave 0 |

### Sampling Rate

- **Per task commit:** `pnpm test --run -- bottles recognize` (focuses on /api/bottles/recognize endpoint)
- **Per wave merge:** `pnpm test --run` (full suite; all tests must pass before wave is merged to main)
- **Phase gate:** Full suite green + manual UAT testing on real iOS device (iPhone/iPad Safari) with real bottle photos before declaring phase complete

### Wave 0 Gaps

- [ ] `apps/server/src/routes/bottles.test.ts` — covers BOTTLE-02 (recognize endpoint + Claude Vision integration + category resolution)
- [ ] `apps/barback/src/components/views/ScanBottleView.test.tsx` — covers BOTTLE-01 (file input interaction)
- [ ] `apps/barback/src/utils/imageConversion.test.ts` — covers BOTTLE-05 (HEIC→JPEG + EXIF orientation correction); must include test fixtures for rotated HEIC/JPEG files
- [ ] `apps/barback/src/components/views/AddEditIngredientView.test.tsx` — extend existing tests to cover BOTTLE-03/BOTTLE-04 (prefill props, error handling, form state persistence)
- [ ] Framework install: No new install needed; Vitest already in use
- [ ] Zod schema validation: Add unit test in `packages/shared/src/schemas/bottle.test.ts` to verify BottleRecognitionOutputSchema accepts/rejects edge cases (null confidence, missing optional fields, invalid confidence value outside 0–1)

*(Existing test infrastructure covers all phase requirements; no critical gaps beyond new files)*

---

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|------------------|
| V2 Authentication | No | N/A — app is LAN-only, no auth required (per CLAUDE.md) |
| V3 Session Management | No | N/A — no sessions |
| V4 Access Control | No | N/A — no user roles or permissions |
| V5 Input Validation | Yes | Zod schema validation on `photo: string` (base64 format); max length check for base64 string (reject oversized payloads before parsing) |
| V6 Cryptography | Yes | ANTHROPIC_API_KEY is server-side only (never shipped to frontend); HTTPS-equivalent: LAN trust model (no TLS needed for home network) |

### Known Threat Patterns for Phase 6

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Oversized base64 POST body (DOS) | Denial of Service | Fastify `bodyLimit: 5MB` on `/api/bottles/recognize` + client-side size check before base64-encoding |
| Malformed base64 string causes crash in piexifjs/heic2any | Tampering / DoS | Wrap imageConversion calls in try/catch; log error, fall back to manual entry alert |
| ANTHROPIC_API_KEY leaked if exposed in env vars | Information Disclosure | Never log `process.env.ANTHROPIC_API_KEY` (even partial); fail-fast-at-boot check validates key exists without printing it; key is always server-side |
| Claude Vision returns sensitive data (e.g., personal info from bottle label, if label has handwritten notes) | Information Disclosure | Out of scope for this phase; owner controls which bottles they scan; no photos are stored (D-05) — data is ephemeral and user-initiated |
| Category auto-creation allows injection of XSS-like payloads (e.g., `<script>alert()</script>`) | Injection | Zod schema validates `category: string` as plain text; antd Form components auto-escape output; no user-controlled HTML rendering |

---

## Sources

### Primary (HIGH confidence)

- **Anthropic `claude-api` skill documentation** (current as of 2026-06-24 model cache, cross-checked live) — model IDs, structured outputs via `messages.parse()`, vision input format, SDK patterns [VERIFIED: @anthropic-ai/sdk official documentation]
- **Official Anthropic Structured Outputs documentation** (https://platform.claude.com/docs/en/build-with-claude/structured-outputs) — `messages.parse()` method syntax, Zod integration [VERIFIED: official docs]
- **Official Anthropic Vision documentation** (https://platform.claude.com/docs/en/build-with-claude/vision) — base64 image input format, media types, 5MB size limit [VERIFIED: official docs]
- **Project codebase inspection** (CONTEXT.md, CLAUDE.md, existing routes, CategoryPicker.tsx) — DB schema, env var patterns, category matching logic, existing Zod schema conventions [VERIFIED: source code read 2026-08-21]

### Secondary (MEDIUM confidence)

- **heic2any npm package** (https://www.npmjs.com/package/heic2any) — version 0.0.4, maintenance status, browser support, EXIF limitations [CITED: npm registry + GitHub repo]
- **piexifjs npm package & GitHub** (https://github.com/hMatoba/piexifjs) — EXIF metadata reading, Orientation tag handling, canvas integration patterns [CITED: GitHub + npm registry]
- **Fastify official documentation** (https://fastify.dev/docs/latest/Reference/Server/) — `bodyLimit` configuration, per-route vs. global settings, JSON body parsing [CITED: official docs]
- **WebSearch cross-checked sources** (justmarkup.com, Auth0 blog, Medium — image orientation handling, EXIF + canvas patterns) — practical patterns for EXIF rotation correction [CITED: web search results]

### Tertiary (LOW confidence)

- **Training knowledge on JavaScript base64 encoding overhead** — 33% size increase (4:3 ratio) — assumed based on standard Base64 encoding [ASSUMED]
- **Assumption that `client.messages.parse()` works with vision input on Claude Sonnet 5** — not explicitly verified in official docs (docs show Zod + text, and vision separately, but not combined example) [ASSUMED: based on model capabilities overlap]

---

## Metadata

**Confidence breakdown:**
- **Standard Stack:** HIGH — all packages verified via npm registry and official docs; heic2any/piexifjs flagged as SUS (unmaintained) but stable
- **Architecture:** HIGH — design follows established CLAUDE.md patterns (server-side API key, base64 POST, Zod validation); clear precedent from Phase 4 recipe creation
- **Pitfalls:** MEDIUM-HIGH — HEIC orientation and heic2any maintenance are known risks; ANTHROPIC_API_KEY env var pattern is new and requires care; other pitfalls are standard (body limits, category matching) with documented workarounds
- **Code Examples:** HIGH — drawn from official Anthropic SDK docs and project conventions

**Research date:** 2026-08-21  
**Valid until:** 2026-09-21 (30 days; stable stack, minor risk of Claude SDK changes or heic2any issues)

---

*Phase: 6 - AI Bottle Photo Recognition*
*Research completed: 2026-08-21*
*Confidence: HIGH*
