---
phase: quick
plan: 260823-flt
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/barback/src/utils/imageConversion.ts
  - apps/barback/src/utils/imageConversion.test.ts
  - apps/server/src/routes/bottles.ts
autonomous: true
requirements: [BOTTLE-05]

estimate:
  tokens: 32500
  raw_tokens: 25000
  tasks: 2
  confidence: low

must_haves:
  truths:
    - A freshly-captured, full-resolution camera photo (commonly 4-10MB+ at full sensor resolution) is resized and recompressed client-side to fit within MAX_PHOTO_DIMENSION_PX=1800 (longest side) at JPEG quality 0.8 before upload, regardless of whether EXIF rotation correction is also needed, so it reliably fits under bottles.ts's 5MB bodyLimit instead of being silently rejected with a 413 before ever reaching Claude Vision.
    - An already-small or pre-compressed photo (e.g. gallery-picked) is never upscaled — computeResizedDimensions only ever scales an image DOWN when its longest side exceeds the bound, never up.
    - Rotation correctness is preserved — a photo needing EXIF rotation (orientation 3/6/8) is still rotated correctly, now composed with resizing in the same canvas pass rather than a separate gated path.
    - If the resize/recompress canvas step itself fails for any reason (missing 2D context, canvas.toBlob returning null, image load failure, blob-to-base64 re-encode failure), the flow degrades gracefully — logs via console.error and resolves with the best-available base64 — rather than rejecting and aborting the recognize request before it's ever sent, preserving the never-crash-the-flow contract established by quick task 260822-gru.
  artifacts:
    - apps/barback/src/utils/imageConversion.ts (MAX_PHOTO_DIMENSION_PX constant, exported computeResizedDimensions pure function, resizeAndRotateBase64Jpeg (renamed from rotateBase64Jpeg) always resizing+re-encoding regardless of rotation degrees, convertAndRotatePhoto unconditionally calling it)
    - apps/barback/src/utils/imageConversion.test.ts (computeResizedDimensions unit tests; large-photo-downscaled, small-photo-not-upscaled, and resize+rotate-combined integration tests; three pre-existing tests updated to match the unified pipeline's real behavior)
    - apps/server/src/routes/bottles.ts (T-06-01 comment updated to document the client-side compression guarantee — bodyLimit is now defense-in-depth, not the primary rejection path)
  key_links:
    - "convertAndRotatePhoto -> resizeAndRotateBase64Jpeg(base64, degrees) — called unconditionally (no `if (degrees === 0) return base64` bypass), so every photo (HEIC-converted or already-JPEG, rotation-needed or not) goes through the same bounded resize+recompress step"
    - "resizeAndRotateBase64Jpeg's img.onload -> computeResizedDimensions(img.naturalWidth, img.naturalHeight, MAX_PHOTO_DIMENSION_PX) -> canvas.width/height and ctx.drawImage's scaled target args, so the actual re-encoded output is bounded to the max dimension regardless of the photo's original sensor resolution"
    - "IngredientsTab.tsx's handleUsePhoto -> convertAndRotatePhoto(photoFile) -> recognizeBottle.mutateAsync(base64) (unchanged call site) — now reliably receives a base64 payload bounded well under bottles.ts's 5MB bodyLimit, so POST /api/bottles/recognize is no longer silently 413-rejected for freshly-captured camera photos"
---

<objective>
Fix the likely root cause of frequent Scan Bottle recognition failures specific to freshly-captured camera photos (vs. gallery-picked photos, which "always work"): `convertAndRotatePhoto` only re-encodes/compresses a photo via canvas when EXIF rotation is actually needed — when no rotation is needed, the ORIGINAL uncompressed base64 is returned untouched and sent as-is, with zero downsizing. Freshly-captured camera photos are commonly 4-10MB+ at full sensor resolution, easily exceeding the ~3.75MB effective limit imposed by `bottles.ts`'s 5MB `bodyLimit` (base64 encoding adds ~33% overhead), so they get rejected with a 413 before ever reaching Claude Vision — surfacing as the generic "couldn't recognize this bottle" failure. Gallery-picked photos are usually already compressed via a prior save/share/download, so they usually stay under the limit.

Purpose: Make every photo — HEIC-converted or already-JPEG, rotation-needed or not — go through the same bounded resize+recompress canvas pass before upload, so no photo can bypass compression and arrive at the server oversized. Preserve the existing "never crash the flow" philosophy already established in this file (quick task 260822-gru's rotation-fallback fix): if the new resize/compress step itself fails, fall back gracefully instead of rejecting.

Output: `apps/barback/src/utils/imageConversion.ts`'s photo pipeline unconditionally bounds every photo to a max 1800px longest side at JPEG quality 0.8 (reusing the existing quality value from this file's HEIC conversion and rotation re-encode calls) before it is ever sent to `POST /api/bottles/recognize`, with test coverage proving both the downscale and no-upscale cases, and `bottles.ts`'s T-06-01 comment updated to reflect the new client-side guarantee.
</objective>

<execution_context>
@$HOME/.claude/gsd-core/workflows/execute-plan.md
@$HOME/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@apps/barback/src/utils/imageConversion.ts
@apps/barback/src/utils/imageConversion.test.ts
@apps/server/src/routes/bottles.ts

Root cause chain (confirmed by reading all three files): `apps/server/src/routes/bottles.ts`'s `POST /recognize` sets `bodyLimit: 5_242_880` (5MB) on the whole JSON request body (line 181), with a T-06-01 comment explaining this rejects an oversized base64 body with 413 before Zod validation or any Claude Vision call runs. Base64 encoding adds ~33% overhead, so the raw photo must stay under ~3.75MB. In `apps/barback/src/utils/imageConversion.ts`'s `convertAndRotatePhoto` (lines 103-128), the photo is read into base64 via `blobToBase64`, then EXIF orientation is read; if `degrees === 0` (no rotation needed — the common case for gallery-picked photos, and also common for camera photos already shot in the phone's "natural" orientation), the function returns the raw, unresized, unrecompressed `base64` directly (line 124) — `rotateBase64Jpeg` (the only step in this file that resizes/recompresses via canvas, quality 0.8, lines 43-92) is never called in that branch. Only when `degrees !== 0` does the photo get re-encoded via canvas at all, and even then, `rotateBase64Jpeg` currently draws the image at its raw natural dimensions (no downsizing) — it only rotates, never resizes.

Existing test file (`imageConversion.test.ts`) mocks `HTMLCanvasElement.prototype.getContext`/`toBlob` and stubs a global `Image` class whose `onload` fires synchronously when `src` is set (jsdom has no real canvas/Image decoder), with a default `MockImage` of `naturalWidth = 100, naturalHeight = 200`. Two of its existing tests (`'resolves a JPEG file with orientation 1 without entering the canvas rotation path'` and `'treats a missing/unreadable EXIF payload as orientation 1 rather than rejecting'`) currently assert `getContextSpy` was NEVER called for the no-rotation-needed case — this assertion is the literal test-level encoding of the bug being fixed here, and must be updated to reflect that canvas now always runs (for resize/recompress), not skipped when no rotation is needed.
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: Unconditional resize+recompress — computeResizedDimensions and unified canvas pass</name>
  <files>apps/barback/src/utils/imageConversion.ts, apps/barback/src/utils/imageConversion.test.ts</files>
  <behavior>
    - computeResizedDimensions(4000, 3000, 1800) returns {width: 1800, height: 1350} — downscales, preserving aspect ratio, clamping the longest side to the bound.
    - computeResizedDimensions(100, 200, 1800) returns {width: 100, height: 200} unchanged — never upscales an already-small image.
    - computeResizedDimensions(1800, 900, 1800) returns {width: 1800, height: 900} unchanged — a longest side exactly equal to the bound is left as-is (not clamped further).
    - convertAndRotatePhoto, given a large (4000x3000) photo with orientation 1 (no rotation needed), still enters the canvas path and produces output scaled to fit within the 1800px bound (verified via the resized target width/height reaching ctx.drawImage / canvas.width/height, not the raw 4000/3000).
    - convertAndRotatePhoto, given a small (100x200) photo with orientation 1, enters the canvas path (unified pass) but the target width/height passed to drawImage/canvas remain 100x200, unchanged — not upscaled.
    - convertAndRotatePhoto, given a large (4000x3000) photo needing rotation (orientation 6, degrees 90), resizes AND rotates in the same canvas pass: ctx.rotate is still called with Math.PI / 2, and the canvas/drawImage target dimensions reflect the scaled-then-swapped values (1350 and 1800, swapped for the 90-degree rotation) — not the raw natural dimensions.
  </behavior>
  <action>
    In apps/barback/src/utils/imageConversion.ts: add a module-level constant `MAX_PHOTO_DIMENSION_PX = 1800` near `ROTATION_DEGREES_BY_ORIENTATION` (top of file), with a comment explaining this is the longest-side bound (quick task 260823-flt) chosen to keep a bottle label legible to Claude Vision while keeping the base64 payload safely under bottles.ts's 5MB bodyLimit — freshly-captured camera photos (4-10MB+ at full sensor resolution) were previously uploaded uncompressed whenever no EXIF rotation was needed, exceeding the ~3.75MB effective base64 limit and getting silently rejected with a 413 before ever reaching Claude Vision.

    Add a new exported pure function `computeResizedDimensions(width: number, height: number, maxDimension: number): { width: number; height: number }`, placed next to `rotationDegreesForOrientation` (both are pure, directly-unit-testable sizing/orientation helpers). Implementation: compute `scale = Math.min(1, maxDimension / Math.max(width, height))` — capping scale at 1 guarantees an already-small image is never upscaled, only clamped down when its longest side exceeds maxDimension — then return `{ width: Math.round(width * scale), height: Math.round(height * scale) }`.

    Rename `rotateBase64Jpeg(base64, degrees)` to `resizeAndRotateBase64Jpeg(base64, degrees)` and broaden its contract so it ALWAYS resizes and re-encodes through canvas, regardless of whether degrees is 0 — rotation becomes one part of a single unconditional canvas pass, not a gate on whether canvas runs at all. Inside `img.onload`, call `computeResizedDimensions(img.naturalWidth, img.naturalHeight, MAX_PHOTO_DIMENSION_PX)` to get the resized target width/height BEFORE applying the existing `swapDimensions` (90/270) check; set `canvas.width`/`canvas.height` from the swapped TARGET (resized) dimensions instead of the raw natural dimensions. Keep the existing `ctx.translate`/`ctx.rotate` calls unconditional (a 0-degree rotate is a harmless identity transform, so no separate branch is needed for the no-rotation case). Change the `ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2)` call to the 5-argument scaling form `ctx.drawImage(img, -targetWidth / 2, -targetHeight / 2, targetWidth, targetHeight)` so the source image is scaled into the resized target box within the same rotated/translated canvas transform. Keep every existing fallback branch (missing `ctx`, null `toBlob` result, `blobToBase64` rejection, `img.onerror`) exactly as-is in behavior — only update their `console.error` message strings from `rotateBase64Jpeg: ...` to `resizeAndRotateBase64Jpeg: ...`, and keep the "resolve with the original, pre-canvas, un-resized base64" fallback unchanged, preserving the never-crash-the-flow contract this file already established in quick task 260822-gru.

    Update the JSDoc comment above the renamed function to describe both responsibilities (bounding photo dimensions AND correcting rotation) instead of only rotation.

    In `convertAndRotatePhoto`, delete the `if (degrees === 0) { return base64 }` early-return branch entirely and replace the final lines with an unconditional `return resizeAndRotateBase64Jpeg(base64, degrees)` — every photo now goes through the resize/recompress pass regardless of whether EXIF rotation is needed. Update this function's JSDoc to note it also bounds photo dimensions before returning, not only rotation.

    In apps/barback/src/utils/imageConversion.test.ts: add a new `describe('computeResizedDimensions', ...)` block (import the function alongside the existing `convertAndRotatePhoto`/`rotationDegreesForOrientation` import) with `it.each` cases covering: a large image (4000x3000, bound 1800) scaling down to 1800x1350 preserving aspect ratio; a small image (100x200, bound 1800) returned unchanged (proves no upscale); and a boundary case where the longest side exactly equals the bound (e.g. 1800x900) returned unchanged.

    In the `convertAndRotatePhoto` describe block, make the shared `MockImage` class's `naturalWidth`/`naturalHeight` overridable per test (e.g. a second mock class with large dimensions, or constructor-settable fields) so individual tests can simulate both a large freshly-captured photo and the existing small photo. Add a new test — "resizes a large photo down to fit the max dimension bound even when no rotation is needed": stub Image with large (4000x3000) dimensions, orientation 1 (degrees 0), call convertAndRotatePhoto, and assert the resize happened by reading the scaled target width/height off either `ctx.drawImage`'s captured call arguments (4th/5th args) or the canvas instance's `.width`/`.height` (obtainable via `getContextSpy.mock.instances[0]` cast to `HTMLCanvasElement`) — assert the values are 1800 and 1350, not the raw 4000/3000. Add a companion test — "does not upscale an already-small photo": using the existing 100x200 default MockImage, orientation 1, assert the same drawImage/canvas dimensions remain 100 and 200 unchanged. Add a third test — "resizes AND rotates a large photo in the same canvas pass when both are needed": large (4000x3000) MockImage, orientation 6 (degrees 90), asserting `ctx.rotate` is still called with `Math.PI / 2` AND the canvas/drawImage dimensions reflect the scaled-then-swapped target (1350 and 1800, swapped for the 90-degree rotation).
  </action>
  <verify>
    <automated>cd /home/gjohnson/src/my-bar && pnpm --filter barback test -- imageConversion</automated>
  </verify>
  <done>computeResizedDimensions unit tests pass (downscale, no-upscale, boundary cases). The three new convertAndRotatePhoto integration tests pass, proving large photos are scaled to fit MAX_PHOTO_DIMENSION_PX=1800, small photos are left unchanged, and rotation+resize compose correctly in the same canvas pass.</done>
</task>

<task type="auto">
  <name>Task 2: Reconcile pre-existing tests with the unified pipeline, document the new guarantee in bottles.ts</name>
  <files>apps/barback/src/utils/imageConversion.test.ts, apps/server/src/routes/bottles.ts</files>
  <action>
    In apps/barback/src/utils/imageConversion.test.ts, three pre-existing tests assert behavior that Task 1's unified resize+rotate pipeline deliberately changes — update each to match the new, correct behavior:

    1. "resolves a JPEG file with orientation 1 without entering the canvas rotation path" (currently asserts `getContextSpy` was NOT called): rename it to something like "resizes and re-encodes a JPEG file with orientation 1 through the canvas path even though no rotation is needed" and flip its assertion to `expect(getContextSpy).toHaveBeenCalled()` (canvas is now always entered, since resize/recompress runs unconditionally) plus `expect(ctx.rotate).toHaveBeenCalledWith(0)` (rotate is called unconditionally with a harmless 0-degree identity transform when no rotation is needed). Keep the existing `expect(result.startsWith('data:')).toBe(false)` assertion.

    2. "treats a missing/unreadable EXIF payload as orientation 1 rather than rejecting" (currently asserts `getContextSpy` was NOT called): remove that assertion (or flip it to `.toHaveBeenCalled()`) for the same reason — a missing/unreadable EXIF payload defaults to orientation 1 (degrees 0), but canvas still runs for the unconditional resize pass. Keep the existing `resolves.toEqual(expect.any(String))` assertion.

    3. "degrades to the unrotated base64 (never rejects) when canvas rotation fails via Image.onerror": its current pattern (call `convertAndRotatePhoto` once successfully first to capture an "unrotated" baseline, then assert the failing second call resolves to that same value) is no longer valid — the FIRST (successful) call now also passes through canvas re-encoding and returns the mocked `toBlobSpy` blob's base64 (not the raw input base64), while the SECOND (failing) call's fallback resolves with the raw PRE-canvas base64 (since `img.onerror` fires before any canvas work happens in `resizeAndRotateBase64Jpeg`) — these two values are no longer equal under the new pipeline. Remove the baseline-capture call entirely. Since `jpegFile()` wraps the literal string `'jpeg-bytes'` with `type: 'image/jpeg'`, and `blobToBase64` base64-encodes the raw bytes with no transformation before any canvas step runs, the deterministic expected fallback value is `btoa('jpeg-bytes')` — assert `expect(result).toBe(btoa('jpeg-bytes'))` directly instead of comparing against a prior call's result. Keep the existing `expect(consoleErrorSpy).toHaveBeenCalled()` assertion and the `FailingImage`/`consoleErrorSpy` setup unchanged.

    Leave "converts a HEIC file via heic2any before reading EXIF orientation" and "rotates a JPEG file with orientation 6 via canvas transform" unchanged — they are unaffected by this change (the former doesn't inspect canvas-entry, the latter already expects canvas to run).

    In apps/server/src/routes/bottles.ts, extend the existing T-06-01 comment (the one immediately above `bodyLimit: 5_242_880`, currently: "T-06-01: bodyLimit rejects an oversized base64 body with 413 before Zod validation or any Claude Vision call ever runs. The recognizeBottleInput .max(8_000_000) bound is defense-in-depth.") with one added sentence noting that as of quick task 260823-flt, apps/barback/src/utils/imageConversion.ts's convertAndRotatePhoto always resizes/recompresses photos client-side (bounded to MAX_PHOTO_DIMENSION_PX, JPEG quality 0.8) before upload, so this bodyLimit 413 is now a defense-in-depth backstop rather than the primary rejection path for oversized freshly-captured camera photos. Do not change the bodyLimit value itself, the schema, or any other code in this file.
  </action>
  <verify>
    <automated>cd /home/gjohnson/src/my-bar && pnpm --filter barback test</automated>
  </verify>
  <done>Full `pnpm --filter barback test` suite passes with 0 failures. All three previously-incompatible tests now correctly assert the unified pipeline's real behavior. bottles.ts's T-06-01 comment accurately reflects the new client-side compression guarantee.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| Device camera/gallery -> browser canvas -> POST /api/bottles/recognize | Client-side image-processing change only — changes when/how `resizeAndRotateBase64Jpeg` resizes+recompresses a photo before upload. No new network surface, no new endpoint, no change to what the server accepts or validates. |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-quick-260823-flt-01 | Information Disclosure | console.error diagnostic logging in resizeAndRotateBase64Jpeg | low | accept | Log payload remains limited to a static failure description plus rotation degrees (same fields as the pre-existing rotateBase64Jpeg logging) — no photo bytes, EXIF data, or user-identifying data are logged; console output stays client-side (browser devtools) only. |
| T-quick-260823-flt-02 | Tampering | Client-enforced resize/quality bound (MAX_PHOTO_DIMENSION_PX, JPEG quality 0.8) | low | accept | This is a client-side convenience bound only, not a security control — the server's existing `bodyLimit` (5MB) and `recognizeBottleInput`'s Zod `.max(8_000_000)` schema bound already enforce the real limit as defense-in-depth (per T-06-01), so a client that bypasses this resize step entirely (e.g. a hand-crafted request) is already covered by unchanged server-side validation. |

No new threats introduced beyond Phase 6's existing photo-upload threat model — this plan only changes when/how the client resizes and re-encodes a photo before the same, already-threat-modeled POST /api/bottles/recognize request.
</threat_model>

<verification>
1. Automated: `pnpm --filter barback test -- imageConversion` — computeResizedDimensions unit tests and the three new resize/no-upscale/resize+rotate integration tests pass.
2. Automated: `pnpm --filter barback test` — full suite green, confirming the three reconciled pre-existing tests pass and no regression elsewhere in the barback app.
3. Manual (if a device is available): take a fresh, full-resolution camera photo of a bottle (not a gallery pick) via Scan Bottle — it should reach Claude Vision and return a recognition result (or a genuine low-confidence/refusal outcome) instead of the generic "couldn't recognize this bottle" failure that a silent 413 previously produced.
</verification>

<success_criteria>
- Every photo passed to `convertAndRotatePhoto` — HEIC-converted or already-JPEG, rotation-needed or not — is resized to fit within MAX_PHOTO_DIMENSION_PX=1800 (longest side) and re-encoded as JPEG at quality 0.8 before the function resolves, with no bypass branch remaining.
- An already-small photo is never upscaled — `computeResizedDimensions` only ever scales down.
- Rotation correctness (orientation 3/6/8) is unchanged, now composed with resizing in the same canvas pass.
- A failure at any point in the unified resize+rotate canvas pass still resolves (never rejects) with the best-available base64, logged via `console.error` — the never-crash-the-flow contract holds end-to-end.
- `bottles.ts`'s T-06-01 comment accurately documents that its `bodyLimit` is now a defense-in-depth backstop, not the primary path, for oversized camera photos.
</success_criteria>

<output>
Create `.planning/quick/260823-flt-fix-likely-root-cause-of-camera-photo-re/260823-flt-SUMMARY.md` when done
</output>
