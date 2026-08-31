---
phase: quick
plan: 260821-wia
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/barback/src/components/SearchFilterBar.tsx
  - apps/barback/src/components/SearchFilterBar.test.tsx
  - apps/barback/src/components/IngredientsTab.tsx
  - apps/barback/src/components/IngredientsTab.test.tsx
autonomous: true
requirements: [BOTTLE-01]

must_haves:
  truths:
    - Tapping "Scan Bottle" always shows a small choice ("Take Photo" / "Choose from Library") first — it never jumps straight to the camera app (the reported regression) and never jumps straight to the gallery either
    - Choosing "Take Photo" opens a picker hinted toward the camera (capture="environment"); choosing "Choose from Library" opens a picker with no capture hint at all — Android can no longer collapse the two into a camera-only flow (D-02)
    - After a photo is selected via either path, the existing full-screen ScanBottleView preview ("Use this photo"/"Retake") flow is unchanged (D-03), including Retake reopening whichever picker (camera or library) the owner used to select the photo currently being retaken
  artifacts:
    - apps/barback/src/components/SearchFilterBar.tsx (Scan Bottle button wrapped in an antd Popover choice UI; `onTakePhoto`/`onChooseFromLibrary` props replace the old single `onScanBottle` prop)
    - apps/barback/src/components/IngredientsTab.tsx (two always-mounted hidden file inputs — `cameraInputRef` with `capture="environment"`, `libraryInputRef` with no `capture` attribute — both wired to the existing `handlePhotoSelected`; a `lastInputRef` tracks which one last fired, for Retake)
    - apps/barback/src/components/SearchFilterBar.test.tsx (choice UI renders on tap; each choice calls its own prop)
    - apps/barback/src/components/IngredientsTab.test.tsx (choosing Take Photo/Choose from Library clicks the correct hidden input; both paths still reach scan-preview and a successful recognition)
  key_links:
    - "SearchFilterBar's Popover choice (Take Photo / Choose from Library buttons) -> IngredientsTab's onTakePhoto/onChooseFromLibrary handlers -> cameraInputRef.current?.click() / libraryInputRef.current?.click() — the single riskiest wiring point; a prop-name or click-target mismatch would silently break one or both paths"
    - "handlePhotoSelected's lastInputRef.current = e.currentTarget assignment -> handleRetake's lastInputRef.current?.click() — must stay in sync or Retake reopens the wrong (or no) picker"
---

<objective>
Fix the live-reported Scan Bottle regression: the single hidden `<input type="file" accept="image/*" capture="environment">` in IngredientsTab.tsx makes Android skip straight to the camera app and never offer the gallery/library picker at all. Replace it with two hidden inputs (one `capture="environment"`, one without) behind a small tap-triggered choice UI ("Take Photo" / "Choose from Library"), per the owner's live-reviewed decision.

Purpose: D-02 requires both camera capture and library picking to be reliably available from "Scan Bottle" on every mobile browser — there is no single `<input>` configuration that guarantees both, so the choice must be made explicit in the UI instead of implicit in the input's attributes.
Output: SearchFilterBar renders an antd Popover choice UI on the existing "Scan Bottle" button; IngredientsTab owns two hidden inputs and routes each choice to the correct one; the existing photo-selected -> ScanBottleView preview -> AddEditIngredientView flow (D-03) is unchanged and works identically from either input.
</objective>

<execution_context>
@$HOME/.claude/gsd-core/workflows/execute-plan.md
@$HOME/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@apps/barback/src/components/SearchFilterBar.tsx
@apps/barback/src/components/SearchFilterBar.test.tsx
@apps/barback/src/components/IngredientsTab.tsx
@apps/barback/src/components/IngredientsTab.test.tsx
@.planning/phases/06-ai-bottle-photo-recognition/06-CONTEXT.md
@.planning/phases/06-ai-bottle-photo-recognition/06-UI-SPEC.md

D-02 (06-CONTEXT.md): "Photo input accepts both camera capture and photo-library picking ... no camera-only restriction." D-03: "After taking/picking a photo, the owner sees a full-screen preview with 'Use this photo' / 'Retake' before it's sent to Claude Vision."

Regression history: quick fix 260821-qw2 added `capture="environment"` to the one hidden input to fix "no camera option at all." That fixed the camera path but broke the opposite case — on Android, `capture` present on an `<input type="file">` makes the browser skip straight to the camera app, never offering the gallery/library picker. There is no single input configuration that reliably offers both on every mobile browser; the owner reviewed this live and chose a two-input-plus-choice-UI approach instead.

No existing Popover/Dropdown pattern exists anywhere in apps/barback/src (grep confirmed). The only overlay precedent is `Modal.confirm` (RecipeRow.tsx, IngredientRow.tsx) for destructive delete confirmations — a semantically different single-action confirm, not a 2-option picker, so it is not the pattern to mirror here. antd `Popover` (already available via the existing `antd` 6.5.4 dependency, no new package) is the closest fitting primitive: it anchors to the existing "Scan Bottle" button, opens on tap, and its `content` is arbitrary JSX so the two choices can use the same `Button` conventions (`block`, `minHeight: 48`, `gap-sm` between them) already established in ScanBottleView.tsx's "Use this photo"/"Retake" footer.

06-UI-SPEC.md's Scan Bottle button entry (icon-only, 48x48, `type="primary"`, `aria-label="Scan bottle"`) stays completely unchanged in this plan — only what tapping it produces changes (a choice popover instead of an immediate `.click()` on one hidden input).
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: SearchFilterBar — Popover choice UI on "Scan Bottle"</name>
  <files>apps/barback/src/components/SearchFilterBar.tsx, apps/barback/src/components/SearchFilterBar.test.tsx</files>
  <behavior>
    - Rendering SearchFilterBar still shows a "Scan bottle" button (48x48, unchanged) — tapping it does NOT call any prop directly anymore.
    - Tapping "Scan bottle" reveals two buttons: "Take Photo" and "Choose from Library".
    - Tapping "Take Photo" calls the `onTakePhoto` prop exactly once and closes the choice UI (only `onTakePhoto` fires, not `onChooseFromLibrary`).
    - Tapping "Choose from Library" calls the `onChooseFromLibrary` prop exactly once and closes the choice UI (only `onChooseFromLibrary` fires, not `onTakePhoto`).
  </behavior>
  <action>
    In SearchFilterBar.tsx: add `Popover` to the existing `import { Button, Input } from 'antd'` line, and add `import { useState } from 'react'` at the top (this component currently has no hooks). In `SearchFilterBarProps`, remove `onScanBottle: () => void` and add `onTakePhoto: () => void` and `onChooseFromLibrary: () => void`, updating the destructured function parameters to match. Add local state `const [scanChoiceOpen, setScanChoiceOpen] = useState(false)`.

    Wrap the existing "Scan bottle" `<Button>` (icon={`<CameraOutlined />`}, aria-label="Scan bottle", the 48x48 style) in an antd `<Popover>` with `trigger="click"`, `open={scanChoiceOpen}`, `onOpenChange={setScanChoiceOpen}`, `placement="bottom"`. Remove the Button's own `onClick` — the Popover trigger now owns opening/closing, the Button becomes a pure trigger child with every other prop (icon, aria-label, style) unchanged.

    Set the Popover's `content` to a `<div className="flex flex-col gap-sm" style={{ minWidth: 200 }}>` containing two `Button` elements matching ScanBottleView's footer button conventions: first `type="primary" block style={{ minHeight: 48 }}` with the text "Take Photo" and `onClick={() => { setScanChoiceOpen(false); onTakePhoto() }}`; second `block style={{ minHeight: 48 }}` (no `type`, i.e. default) with the text "Choose from Library" and `onClick={() => { setScanChoiceOpen(false); onChooseFromLibrary() }}`.

    In SearchFilterBar.test.tsx: replace `renderBar`'s `onScanBottle` parameter with `onTakePhoto`/`onChooseFromLibrary` parameters, passed through to the two new props. Replace the existing "clicking the 'Scan bottle' button calls onScanBottle" test with: (1) a test that clicking "Scan bottle" then reveals "Take Photo" and "Choose from Library" buttons; (2) a test that clicking "Scan bottle" then "Take Photo" calls `onTakePhoto` once and does not call `onChooseFromLibrary`; (3) a test that clicking "Scan bottle" then "Choose from Library" calls `onChooseFromLibrary` once and does not call `onTakePhoto`. Keep the existing "renders a square 'Scan bottle' button next to the add button" test (button identity/size assertion) unchanged.
  </action>
  <verify>
    <automated>cd /home/gjohnson/src/my-bar && pnpm --filter barback test -- SearchFilterBar</automated>
  </verify>
  <done>SearchFilterBar.test.tsx passes: tapping "Scan bottle" reveals both choice buttons; each choice button calls exactly its own prop and not the other.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: IngredientsTab — two hidden inputs, wire choices, fix Retake</name>
  <files>apps/barback/src/components/IngredientsTab.tsx, apps/barback/src/components/IngredientsTab.test.tsx</files>
  <behavior>
    - Tapping "Scan bottle" then "Take Photo" clicks the hidden input that has `capture="environment"` (and does not click the other hidden input).
    - Tapping "Scan bottle" then "Choose from Library" clicks the hidden input that has no `capture` attribute (and does not click the other hidden input).
    - Selecting a photo via the camera-attributed input still routes to ScanBottleView, and "Use this photo" with a successful recognition still lands on the prefilled AddEditIngredientView (unchanged behavior, BOTTLE-01/02/03).
    - Selecting a photo via the library input (no `capture`) also routes to ScanBottleView and reaches the same successful, prefilled AddEditIngredientView outcome (new coverage — proves the library path is fully wired end-to-end, not just present in the DOM).
    - Tapping "Retake" after selecting via the camera input re-clicks the camera input (not the library input); this is the existing D-03 regression guard, now made input-specific.
  </behavior>
  <action>
    In IngredientsTab.tsx: replace `const fileInputRef = useRef<HTMLInputElement>(null)` with three refs: `const cameraInputRef = useRef<HTMLInputElement>(null)`, `const libraryInputRef = useRef<HTMLInputElement>(null)`, and `const lastInputRef = useRef<HTMLInputElement | null>(null)` (remembers which of the two real input elements most recently fired a change event, so Retake reopens the same picker the photo came from).

    Delete `handleScanBottle` entirely — SearchFilterBar no longer needs a single scan-opening callback, it owns its own choice UI now (Task 1). Add two new handlers: `handleTakePhoto()` calling `cameraInputRef.current?.click()`, and `handleChooseFromLibrary()` calling `libraryInputRef.current?.click()`.

    In `handlePhotoSelected(e)`, add `lastInputRef.current = e.currentTarget` as the very first line, before the existing `const file = e.currentTarget.files?.[0]` read. Leave every other line in this function unchanged — both hidden inputs will share this one handler via `onChange={handlePhotoSelected}`, exactly as the single input did before.

    In `handleRetake()`, replace `fileInputRef.current?.click()` with `lastInputRef.current?.click()` — reopens whichever native picker (camera or library) produced the photo currently being retaken.

    Replace the single always-mounted hidden `<input ref={fileInputRef} type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={handlePhotoSelected} />` with two always-mounted hidden inputs, both `accept="image/*"` and `onChange={handlePhotoSelected}`: `<input ref={cameraInputRef} ... capture="environment" .../>` and `<input ref={libraryInputRef} ... />` with NO `capture` attribute at all on the second one — omitting it entirely (not `capture={undefined}` or an empty string) is what fixes the reported bug, since Android's browser only offers the gallery when an input has no capture hint whatsoever. Keep both always mounted (not conditionally rendered) for the same reason the existing comment above the input gives — refs must stay valid across view changes, including Retake's synchronous re-open click. Update that comment to describe two inputs instead of one.

    Update the `<SearchFilterBar>` usage: replace `onScanBottle={handleScanBottle}` with `onTakePhoto={handleTakePhoto}` and `onChooseFromLibrary={handleChooseFromLibrary}`.

    In IngredientsTab.test.tsx: change `selectPhoto()` to `selectPhoto(source: 'camera' | 'library' = 'camera')`, selecting the target input via `document.querySelector(source === 'camera' ? 'input[type="file"][capture]' : 'input[type="file"]:not([capture])')` instead of the old ambiguous `input[type="file"]` (now matches two elements). Every existing call site (`selectPhoto()`, no argument) keeps working unchanged since it defaults to `'camera'`. Add a helper `openScanChoice()` that finds and clicks the "Scan bottle" button via `screen.findByRole('button', { name: 'Scan bottle' })`, for use in the new tests below.

    Replace the existing "the hidden Scan Bottle file input carries a camera-capture hint..." test (D-02) with three new tests: (1) tapping "Scan bottle" then "Take Photo" clicks the `input[type="file"][capture]` element and not the other input — use `vi.spyOn` with `mockImplementation(() => {})` on each input's `.click` method before tapping, matching the existing D-03 Retake test's spy pattern; (2) the same for "Choose from Library" against `input[type="file"]:not([capture])`; (3) a static-attribute check that the camera input has `capture="environment"` + `accept="image/*"` and the library input has `accept="image/*"` with no `capture` attribute at all (`expect(libraryInput).not.toHaveAttribute('capture')`).

    Add one new test: selecting a photo via `selectPhoto('library')` followed by "Use this photo" on a successful recognition also lands on the prefilled AddEditIngredientView (mirrors the existing camera-path success test, proving parity between the two entry points per BOTTLE-01's "take or upload").

    The existing D-03 Retake test already selects via `selectPhoto()` (now explicitly the camera path) before spying and clicking Retake — update its `document.querySelector('input[type="file"]')` lookup to `input[type="file"][capture]` so the spy is unambiguously attached to the camera input that the photo actually came from.
  </action>
  <verify>
    <automated>cd /home/gjohnson/src/my-bar && pnpm --filter barback test</automated>
  </verify>
  <done>Full apps/barback suite passes: choosing "Take Photo" clicks only the capture-attributed input, choosing "Choose from Library" clicks only the non-capture input, and a photo selected via either input still reaches ScanBottleView and (on "Use this photo") a successful prefilled AddEditIngredientView; Retake reopens the same input the photo came from.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| N/A | Client-side UI/wiring change only — which hidden `<input type="file">` a tap routes to, and a Popover choice UI. No change to what's uploaded, how it's converted (imageConversion.ts untouched), the `/api/bottles/recognize` payload, or any server-side validation. |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-quick-260821-wia-01 | Spoofing/Tampering | Popover choice UI (client only) | low | accept | Both hidden inputs feed the same existing `handlePhotoSelected` -> `convertAndRotatePhoto` -> `useRecognizeBottle` pipeline already threat-modeled in Phase 6; a user picking "the wrong" option only changes which native OS picker opens, not any trust boundary or data path. |

No new threats introduced beyond Phase 6's existing photo-upload threat model — this plan only changes which of two client-side file inputs a tap routes to.
</threat_model>

<verification>
1. Automated: `pnpm --filter barback test -- SearchFilterBar` — choice UI renders on tap, each choice calls only its own prop.
2. Automated: `pnpm --filter barback test` — full suite green, including choice-UI-to-correct-input wiring, both photo-selection paths reaching a successful prefilled AddEditIngredientView, and Retake reopening the correct input.
3. Manual (Android Chrome, if available): tapping "Scan Bottle" shows "Take Photo" / "Choose from Library"; "Take Photo" opens the camera; "Choose from Library" opens the gallery/file picker (not the camera).
</verification>

<success_criteria>
- Tapping "Scan Bottle" always shows the "Take Photo" / "Choose from Library" choice UI first — never jumps straight into either native picker.
- The two hidden inputs are unambiguous: one has `capture="environment"`, the other has no `capture` attribute at all.
- Selecting a photo through either input reaches the identical existing ScanBottleView preview -> "Use this photo"/"Retake" -> AddEditIngredientView flow (D-03), including Retake reopening the same input the photo came from.
- No new dependencies added (antd's existing `Popover` export is used); no server-side, schema, or upload-payload changes.
</success_criteria>

<output>
Create `.planning/quick/260821-wia-fix-scan-bottle-photo-entry-so-it-reliab/260821-wia-SUMMARY.md` when done
</output>
