---
phase: quick
plan: 260822-gru
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/barback/src/utils/imageConversion.ts
  - apps/barback/src/utils/imageConversion.test.ts
autonomous: true
requirements: [BOTTLE-05]

must_haves:
  truths:
    - After picking/taking a photo for Scan Bottle, the loading/busy indicator (recognizeBottle.isPending) always renders before either a successful recognition result or the "couldn't recognize this bottle" fallback — the recognize request is always sent, even when canvas-based photo rotation fails
    - A canvas rotation failure (Image.onerror, missing 2D context, or canvas.toBlob returning null) degrades to sending the unrotated photo to Claude Vision instead of aborting the scan flow before any request is made
    - The rotation failure is logged via console.error with enough context (which failure branch, rotation degrees) to diagnose in the future — it is never swallowed silently
  artifacts:
    - apps/barback/src/utils/imageConversion.ts (rotateBase64Jpeg's Promise resolves with the original unrotated base64 string on every internal failure branch instead of rejecting; convertAndRotatePhoto's documented never-throws contract now holds end-to-end, not just for the EXIF-read step)
    - apps/barback/src/utils/imageConversion.test.ts (new test: a canvas rotation failure via mocked Image.onerror resolves with a usable (unrotated) base64 string rather than rejecting; existing successful-rotation and no-EXIF-data tests continue to pass unchanged)
  key_links:
    - "rotateBase64Jpeg's img.onerror / missing-ctx / toBlob-null-callback branches -> resolve(base64) instead of reject(...) -> convertAndRotatePhoto's `await rotateBase64Jpeg(...)` never throws -> IngredientsTab.tsx's handleUsePhoto reaches recognizeBottle.mutateAsync() on every attempt, so recognizeBottle.isPending always flips true and the loading spinner always renders (the exact bug being fixed)"
---

<objective>
Fix a live-reported bug: after picking/taking a photo for Scan Bottle, the app sometimes jumps straight to "couldn't recognize this bottle" WITHOUT ever showing the loading spinner — because the request to Claude Vision was never sent at all.

Purpose: `rotateBase64Jpeg` in `apps/barback/src/utils/imageConversion.ts` is the one step in the photo pipeline that can still reject the whole `convertAndRotatePhoto` promise (canvas `Image.onerror`, a missing 2D context, or `canvas.toBlob` returning null) — its sibling EXIF-read step already degrades gracefully instead of throwing, but rotation does not. That unhandled rejection is caught in `IngredientsTab.tsx`'s `handleUsePhoto` *before* `recognizeBottle.mutateAsync()` is ever called, so `recognizeBottle.isPending` never becomes true and the spinner never renders, while the UI still lands on the generic "couldn't recognize this bottle" failure screen — matching the bug report exactly.
Output: `rotateBase64Jpeg` degrades to the unrotated base64 on any internal failure (logging via `console.error` for diagnostics) instead of rejecting, so `convertAndRotatePhoto` always resolves and the recognize request is always attempted, even on a rare rotation failure.
</objective>

<execution_context>
@$HOME/.claude/gsd-core/workflows/execute-plan.md
@$HOME/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@apps/barback/src/utils/imageConversion.ts
@apps/barback/src/utils/imageConversion.test.ts

Root cause chain (confirmed by reading both files): `rotateBase64Jpeg` (imageConversion.ts) has three internal points that currently call `reject(new Error(...))`: `img.onerror`, a missing `canvas.getContext('2d')`, and `canvas.toBlob`'s callback receiving a null blob. Any of these rejects the promise `convertAndRotatePhoto` returns from its final `return rotateBase64Jpeg(base64, degrees)` line. In `apps/barback/src/components/IngredientsTab.tsx`, `handleUsePhoto` wraps `await convertAndRotatePhoto(photoFile)` and `await recognizeBottle.mutateAsync(base64)` in the same try/catch — a rejection from the first `await` is caught before the second line ever runs, so `recognizeBottle.isPending` never flips true (no spinner) and `setRecognitionResult({ success: false })` fires directly, rendering "Couldn't recognize this bottle. Please enter details manually." with no request ever having been sent. IngredientsTab.tsx itself needs no change — this is a `imageConversion.ts`-only fix per the same "never crash the flow, degrade to unrotated" philosophy already documented and applied to the EXIF-read step's try/catch a few lines below `rotateBase64Jpeg`.

Existing test file mocks `HTMLCanvasElement.prototype.getContext`/`toBlob` and stubs a global `Image` class whose `onload` fires synchronously when `src` is set (jsdom has no real canvas/Image decoder) — this is the pattern to extend for the new failure-path test, by stubbing a variant `Image` class that calls `onerror` instead of `onload`.
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: rotateBase64Jpeg degrades to unrotated base64 on any internal failure</name>
  <files>apps/barback/src/utils/imageConversion.ts, apps/barback/src/utils/imageConversion.test.ts</files>
  <behavior>
    - When `Image.onerror` fires while loading the base64 for rotation, `rotateBase64Jpeg`'s promise resolves with the original unrotated base64 string (the exact input it was called with) instead of rejecting, and logs the failure via `console.error` with enough context to diagnose later (at minimum: which branch failed, the requested rotation degrees).
    - `convertAndRotatePhoto`, run end-to-end against a photo needing rotation, resolves with a usable base64 string (never rejects) when the underlying canvas rotation fails for this reason.
    - Existing test "resolves a JPEG file with orientation 1 without entering the canvas rotation path" continues to pass unchanged.
    - Existing test "rotates a JPEG file with orientation 6 via canvas transform" continues to pass unchanged (successful rotation still returns the rotated, canvas-encoded result).
    - Existing test "treats a missing/unreadable EXIF payload as orientation 1 rather than rejecting" continues to pass unchanged.
  </behavior>
  <action>
    In `apps/barback/src/utils/imageConversion.ts`'s `rotateBase64Jpeg`, change the `Promise` executor's signature from `(resolve, reject)` to `(resolve)` only — every internal failure branch resolves instead of rejecting, so `reject` is no longer referenced. Convert each of the three existing `reject(new Error(...))` call sites into a `console.error(...)` call (name the function and the specific failure — e.g. missing 2D context, null `toBlob` output, `Image.onerror` — and include `degrees` in the log payload for diagnosis) immediately followed by `resolve(base64)` (the original unrotated input, not any partially-transformed value) and a `return`.

    For the `img.onerror` handler specifically: replace `() => reject(new Error('Failed to load image for rotation'))` with a handler that calls `console.error` with a message identifying `rotateBase64Jpeg`/image-load-for-rotation-failed plus the `degrees` value, then `resolve(base64)`.

    For the missing-`ctx` branch inside `img.onload`: replace the `reject(new Error('Canvas 2D context unavailable'))` + `return` with a `console.error` call plus `degrees`, then `resolve(base64)` + `return` (keep the early-return so the rest of the drawing/rotation code never runs against a null context).

    For the `canvas.toBlob` callback's null-blob branch: replace `reject(new Error('Canvas failed to encode rotated image'))` + `return` with a `console.error` call plus `degrees`, then `resolve(base64)` + `return`.

    Leave the final `blobToBase64(rotatedBlob).then(resolve, reject)` call — the success path — as the one remaining spot referencing a second promise-chaining argument; since `reject` is no longer in scope after removing it from the executor parameters, replace that trailing `reject` argument with an inline error handler that also logs via `console.error` (context: `blobToBase64` failed while re-encoding the rotated image, plus `degrees`) and calls `resolve(base64)` as the same graceful fallback, keeping the "never rejects" contract airtight for every internal failure path, not only the three originally named in the bug report.

    Do not change `blobToBase64`, `convertAndRotatePhoto`, `rotationDegreesForOrientation`, or the EXIF try/catch — this fix is scoped entirely to `rotateBase64Jpeg`'s internal failure handling.

    In `apps/barback/src/utils/imageConversion.test.ts`, add a new test inside the `describe('convertAndRotatePhoto', ...)` block: obtain the unrotated baseline by awaiting `convertAndRotatePhoto(jpegFile())` with `mockedPiexifLoad` returning `orientationExif(1)` (degrees 0, no rotation attempted — matches the existing first test's pattern). Then stub a second `Image` mock class via `vi.stubGlobal('Image', ...)` whose `src` setter invokes `this.onerror?.()` instead of `this.onload?.()` (mirroring the existing `MockImage` class's shape: `onload`, `onerror`, `naturalWidth`, `naturalHeight` fields), spy on `console.error` with `vi.spyOn(console, 'error').mockImplementation(() => {})` so the expected log doesn't pollute test output, set `mockedPiexifLoad` to return `orientationExif(6)` (forces `rotateBase64Jpeg` to run), then await `convertAndRotatePhoto(jpegFile())` again and assert the result equals the unrotated baseline string and that `console.error` was called. Restore the console spy at the end of the test (or via the existing `afterEach`'s `vi.unstubAllGlobals()` for the Image stub — add a `consoleErrorSpy.mockRestore()` call either inline or in `afterEach` alongside the other resets).
  </action>
  <verify>
    <automated>cd /home/gjohnson/src/my-bar && pnpm --filter barback test -- imageConversion</automated>
  </verify>
  <done>imageConversion.test.ts passes in full: the new canvas-rotation-failure test resolves with the unrotated base64 string (not a rejection) and logs via console.error; the three pre-existing tests (no-rotation-needed, successful orientation-6 rotation, missing/unreadable EXIF) pass unchanged.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| N/A | Client-side error-handling fix only — changes what `rotateBase64Jpeg` does when canvas rotation fails (resolve with unrotated base64 instead of reject). No change to what's uploaded, the `/api/bottles/recognize` request/response contract, or any server-side validation. |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-quick-260822-gru-01 | Information Disclosure | console.error diagnostic logging in rotateBase64Jpeg | low | accept | Log payload is limited to rotation degrees and a static failure description — no photo bytes, EXIF data, or user-identifying data are logged; console output stays client-side (browser devtools) and is never transmitted. |

No new threats introduced beyond Phase 6's existing photo-upload threat model — this plan only changes rotateBase64Jpeg's internal failure behavior from reject to a logged, graceful resolve; the network request it enables (POST to /api/bottles/recognize) is unchanged and already threat-modeled.
</threat_model>

<verification>
1. Automated: `pnpm --filter barback test -- imageConversion` — new canvas-rotation-failure test passes (resolves with unrotated base64, logs via console.error, never rejects), all three pre-existing tests pass unchanged.
2. Automated: `pnpm --filter barback test` — full suite green, confirming no regression in IngredientsTab's scan flow (which consumes convertAndRotatePhoto's contract).
3. Manual (if a device is available): forcing a rotation failure (e.g. via devtools by throwing inside canvas mocking, or simply trusting the unit test coverage) should always show the loading spinner before landing on either a recognition result or the manual-entry fallback — never skip straight to the fallback.
</verification>

<success_criteria>
- `rotateBase64Jpeg`'s promise never rejects for any internal failure (Image.onerror, missing 2D context, canvas.toBlob returning null, or a blobToBase64 re-encode failure) — it always resolves, falling back to the original unrotated base64 string.
- Every fallback branch logs via `console.error` with enough context (failure description + rotation degrees) to diagnose a real occurrence later — none fail silently.
- `convertAndRotatePhoto`'s documented "never throws for image-processing issues" contract now holds end-to-end, including the rotation step, not just the EXIF-read step.
- `handleUsePhoto` in IngredientsTab.tsx (unchanged) always reaches `recognizeBottle.mutateAsync()`, so the loading spinner always renders before any recognition outcome — the reported bug (spinner never shows, immediate "couldn't recognize" without a request ever being sent) can no longer occur via this code path.
</success_criteria>

<output>
Create `.planning/quick/260822-gru-fix-live-bug-sometimes-after-using-a-pho/260822-gru-SUMMARY.md` when done
</output>
