import { useMemo, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import type { Ingredient, RecognizeBottleOutput } from '@my-bar/shared'
import { LOW_CONFIDENCE_THRESHOLD } from '@my-bar/shared'
import { IngredientList } from './IngredientList.js'
import { SearchFilterBar } from './SearchFilterBar.js'
import { AddEditIngredientView } from './views/AddEditIngredientView.js'
import { IngredientDetailView } from './views/IngredientDetailView.js'
import { ScanBottleView } from './views/ScanBottleView.js'
import { DuplicateBottleView } from './views/DuplicateBottleView.js'
import { convertAndRotatePhoto } from '../utils/imageConversion.js'
import { findFuzzyIngredientMatch, findIngredientMatch } from '../utils/ingredientMatch.js'
import { useRecognizeBottle } from '../api/useRecognizeBottle.js'
import { useIngredients, useToggleStock } from '../api/useIngredients.js'

type RecognitionResult = { success: true; data: RecognizeBottleOutput } | { success: false }

// D-25/BARBACK-01/D-26: Ingredients tab container — owns its OWN local
// add/edit view state so switching the active bottom tab never resets this
// state. When view === 'add', the full-screen AddEditIngredientView
// replaces this tab's entire content area (list is not rendered
// underneath it) — mirrors the same conditional-full-screen-render
// pattern every other full-screen-view plan in this phase follows.
//
// 260812-e8j: also owns the search/filter state (query, categoryId, lifted
// up from IngredientList) so the title/Add-button row and SearchFilterBar
// can render as one pinned `position: sticky` unit — before this, only the
// search bar attempted to pin and the title row above it always scrolled
// away.
//
// 260812-fpi: removed the per-tab "Ingredients" `<h2>` — BottomTabBar's
// active-tab state already communicates which tab is open, so the heading
// was redundant. Also bumped the sticky wrapper's bottom padding from
// `pb-sm` to `pb-md` for a clearer visual gap above the scrolling list.
//
// 260812-gcp: bumped the sticky wrapper's top padding from `pt-md` to
// `pt-lg` for clearer breathing room above the Add-button row, matching
// 260812-fpi's identical `pb-sm` → `pb-md` fix on the header's bottom edge.
//
// 260812-j0q: the 260812-gcp `pt-lg` bump never actually took visual
// effect. Tailwind v4 wraps all its generated utility classes (including
// `pt-lg`) inside `@layer utilities`, while `.safe-area-inset-top` in
// index.css is an unlayered author rule. Per the CSS cascade-layers spec,
// an unlayered rule always wins over a layered rule for the same property
// regardless of source order — so `.safe-area-inset-top`'s
// `padding-top: env(safe-area-inset-top)` (which resolves to `0px` on any
// non-notched device) silently zeroed out `pt-lg`'s `padding-top: 24px` on
// every device without a safe-area inset. Fixed by moving the padding
// value directly into `.safe-area-inset-top` itself (now
// `calc(env(safe-area-inset-top) + var(--spacing-lg))`, matching
// `.safe-area-inset-bottom`'s existing additive pattern) — `pt-lg` is now
// redundant and has been removed from the className below.
//
// 260812-jz9: removed the separate full-width "Add Ingredient" button row
// — the add affordance now renders inline inside SearchFilterBar itself,
// next to the search input, via the new onAdd/addLabel props.
export function IngredientsTab() {
  const [view, setView] = useState<'list' | 'view' | 'scan-preview' | 'add' | 'duplicate'>('list')
  const [editing, setEditing] = useState<Ingredient>()
  // The ingredient shown by the read-only IngredientDetailView (view ===
  // 'view') — mirrors RecipesTab's identical viewing/editing split.
  const [viewing, setViewing] = useState<Ingredient>()
  const [query, setQuery] = useState('')
  const [categoryId, setCategoryId] = useState<string | null>(null)
  // BOTTLE-01/02/03/04: the currently-picked photo (from the hidden file
  // input) and the outcome of running it through convertAndRotatePhoto +
  // useRecognizeBottle. `recognitionResult` is undefined until a scan
  // attempt actually completes (success or failure) — it never leaks into
  // a manual add/edit session (openAdd/openEdit and the 'add' view's
  // onBack all clear it explicitly, see below).
  const [photoFile, setPhotoFile] = useState<File>()
  const [recognitionResult, setRecognitionResult] = useState<RecognitionResult>()
  // Quick 260822-h04: the already-in-inventory ingredient a recognized
  // bottle name exactly (case-insensitively) matched, if any — set right
  // before routing to 'duplicate' and cleared everywhere else
  // recognitionResult is cleared, so a stale match never leaks into a
  // later manual add/edit or scan session.
  const [matchedIngredient, setMatchedIngredient] = useState<Ingredient>()
  // Quick 260822-qzy: true when matchedIngredient came from
  // findFuzzyIngredientMatch (a near-duplicate name) rather than an exact
  // findIngredientMatch hit — reset alongside matchedIngredient everywhere
  // so a stale fuzzy flag never leaks into a later session.
  const [isFuzzyMatch, setIsFuzzyMatch] = useState(false)
  // 260821-wia: two hidden inputs instead of one — Android's browser
  // collapses a single `<input capture>` into a camera-only flow, so the
  // camera and library pickers must be separate always-mounted inputs
  // routed to explicitly by the SearchFilterBar choice UI (D-02 regression
  // fix). lastInputRef remembers which of the two real inputs most
  // recently fired a change event, so Retake reopens the same picker the
  // current photo came from.
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const libraryInputRef = useRef<HTMLInputElement>(null)
  const lastInputRef = useRef<HTMLInputElement | null>(null)
  const recognizeBottle = useRecognizeBottle()
  const ingredients = useIngredients()
  const toggleStock = useToggleStock()

  function openAdd() {
    setRecognitionResult(undefined)
    setMatchedIngredient(undefined)
    setIsFuzzyMatch(false)
    setPhotoFile(undefined)
    setEditing(undefined)
    setView('add')
  }

  function openView(ingredient: Ingredient) {
    setViewing(ingredient)
    setView('view')
  }

  function openEdit(ingredient: Ingredient) {
    setRecognitionResult(undefined)
    setMatchedIngredient(undefined)
    setIsFuzzyMatch(false)
    setPhotoFile(undefined)
    setEditing(ingredient)
    setView('add')
  }

  function handleTakePhoto() {
    cameraInputRef.current?.click()
  }

  function handleChooseFromLibrary() {
    libraryInputRef.current?.click()
  }

  function handlePhotoSelected(e: ChangeEvent<HTMLInputElement>) {
    lastInputRef.current = e.currentTarget
    const file = e.currentTarget.files?.[0]
    // Reset immediately so re-selecting the identical file (e.g. after a
    // Retake) still fires onChange next time.
    e.currentTarget.value = ''
    if (file) {
      setPhotoFile(file)
      setRecognitionResult(undefined)
      setView('scan-preview')
    }
  }

  async function handleUsePhoto() {
    // T-06-07: guard against re-entry (double-tap) at the state layer, on
    // top of ScanBottleView's own loading-driven disabled rendering.
    if (!photoFile || recognizeBottle.isPending) return
    // Quick 260822-qzy: the try/catch below is narrowed to cover ONLY the
    // recognition call itself (convertAndRotatePhoto + mutateAsync) — a bug
    // in the post-success duplicate-match logic below must never be caught
    // here and mislabeled as a recognition failure. `result` is declared
    // outside the try so TS's control-flow analysis treats it as definitely
    // assigned after the try/catch (the catch block always returns).
    let result: RecognizeBottleOutput
    try {
      const base64 = await convertAndRotatePhoto(photoFile)
      result = await recognizeBottle.mutateAsync(base64)
    } catch (err) {
      console.error('handleUsePhoto: bottle recognition failed, degrading to manual entry', err)
      setRecognitionResult({ success: false })
      setView('add')
      return
    }
    setRecognitionResult({ success: true, data: result })
    // Quick 260822-h04: catch a rescan of a bottle already in inventory
    // before it becomes a duplicate ingredient row — route to the
    // duplicate-confirmation screen instead of the prefilled add form.
    // Deliberately OUTSIDE the try/catch above (Quick 260822-qzy) — a bug
    // here must surface as a real error, never as a false "couldn't
    // recognize this bottle" message.
    const match = findIngredientMatch(result.name, ingredients.data ?? [])
    if (match) {
      setMatchedIngredient(match)
      setIsFuzzyMatch(false)
      setView('duplicate')
      return
    }
    // Quick 260822-qzy: only checked when the exact match above finds
    // nothing — exact match always takes priority over a fuzzy candidate.
    const fuzzyMatch = findFuzzyIngredientMatch(result.name, ingredients.data ?? [])
    if (fuzzyMatch) {
      setMatchedIngredient(fuzzyMatch)
      setIsFuzzyMatch(true)
      setView('duplicate')
      return
    }
    setView('add')
  }

  async function handleMarkInStock() {
    if (!matchedIngredient) return
    try {
      await toggleStock.mutateAsync({ id: matchedIngredient.id, inStock: true })
      setRecognitionResult(undefined)
      setMatchedIngredient(undefined)
      setIsFuzzyMatch(false)
      setView('list')
    } catch {
      // useToggleStock's own onError already surfaces a message.error
      // toast — keep the duplicate-confirmation view open so the owner can
      // retry or fall back to "Add as new anyway".
    }
  }

  function handleRetake() {
    // D-03: discards the current photo and re-opens the file picker
    // without ever opening AddEditIngredientView.
    setPhotoFile(undefined)
    setRecognitionResult(undefined)
    setMatchedIngredient(undefined)
    setIsFuzzyMatch(false)
    setView('list')
    lastInputRef.current?.click()
  }

  function handleScanBack() {
    // Fired only from the preview screen's header, before "Use this
    // photo" was ever tapped — discards the photo and returns to the
    // list; no form is ever opened, no recognition request is ever sent.
    setPhotoFile(undefined)
    setRecognitionResult(undefined)
    setMatchedIngredient(undefined)
    setIsFuzzyMatch(false)
    setView('list')
  }

  // CR-01 fix: memoized on `recognitionResult` so this object's identity
  // stays stable across re-renders that don't change the underlying scan
  // data. IngredientsTab stays mounted across tab switches and re-renders
  // on every `inventory:changed` refetch (any device's stock/ingredient
  // edit), so an unmemoized object literal here previously got a new
  // (value-identical) reference on every such render — which re-fired
  // AddEditIngredientView's `prefilled`-keyed effect and silently
  // overwrote the owner's in-progress form edits back to the original
  // AI-extracted values.
  const prefilled = useMemo(
    () =>
      recognitionResult?.success
        ? {
            name: recognitionResult.data.name,
            // Quick 260822-hf4: RecognizeBottleOutput.categoryId is
            // string | null (D-10 revision — an unmatched guess no longer
            // auto-creates), but Partial<IngredientInput>'s categoryId field is
            // string | undefined (not nullable) — the key must be entirely
            // omitted, never set to a literal null, so the form's categoryId
            // field is left untouched rather than committed to null.
            ...(recognitionResult.data.categoryId
              ? { categoryId: recognitionResult.data.categoryId }
              : {}),
            abv: recognitionResult.data.abv,
            volume: recognitionResult.data.volume,
            tastingNotes: recognitionResult.data.tastingNotes,
          }
        : undefined,
    [recognitionResult],
  )
  // Phase 8 (D-01/D-06/D-10): the raw scan response, passed straight through
  // to AddEditIngredientView so it can derive reconciliation Alerts, the
  // source-honesty badge, and the product photo — never pre-shaped into a
  // diff here.
  const webLookupResult = recognitionResult?.success ? recognitionResult.data : undefined
  const confidenceWarning = recognitionResult?.success
    ? recognitionResult.data.confidence < LOW_CONFIDENCE_THRESHOLD
    : undefined
  const recognitionError =
    recognitionResult && !recognitionResult.success
      ? "Couldn't recognize this bottle. Please enter details manually."
      : undefined
  // Quick 260822-hf4: always derived when a recognition succeeded — passed
  // through to AddEditIngredientView/CategoryPicker as the uncommitted
  // prefill text, whether or not the category matched server-side (D-09's
  // matched-category display name, or D-10's sanitized unmatched guess).
  const suggestedCategoryName = recognitionResult?.success
    ? recognitionResult.data.suggestedCategoryName
    : undefined

  return (
    <>
      {/* Always mounted (regardless of view) so cameraInputRef/
          libraryInputRef stay valid across the whole scan flow, including
          handleRetake's synchronous re-open click right after a view
          change. Two separate inputs (not one input toggling `capture`)
          because Android's browser only offers the gallery picker when an
          input has no capture hint at all — omitting the attribute
          entirely on the library input (not `capture={undefined}` or "")
          is what fixes the reported regression. */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={handlePhotoSelected}
      />
      <input
        ref={libraryInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handlePhotoSelected}
      />
      {view === 'add' && (
        <AddEditIngredientView
          ingredient={editing}
          onBack={() => {
            setRecognitionResult(undefined)
            setMatchedIngredient(undefined)
            setIsFuzzyMatch(false)
            setView('list')
          }}
          prefilled={prefilled}
          confidenceWarning={confidenceWarning}
          recognitionError={recognitionError}
          suggestedCategoryName={suggestedCategoryName}
          webLookupResult={webLookupResult}
        />
      )}
      {view === 'view' && viewing && (
        <IngredientDetailView
          ingredient={viewing}
          onBack={() => setView('list')}
          onEdit={openEdit}
        />
      )}
      {view === 'scan-preview' && photoFile && (
        <ScanBottleView
          photo={photoFile}
          loading={recognizeBottle.isPending}
          onUsePhoto={handleUsePhoto}
          onRetake={handleRetake}
          onBack={handleScanBack}
        />
      )}
      {view === 'duplicate' && matchedIngredient && (
        <DuplicateBottleView
          ingredient={matchedIngredient}
          marking={toggleStock.isPending}
          isFuzzyMatch={isFuzzyMatch}
          onMarkInStock={handleMarkInStock}
          onAddAnyway={() => {
            setMatchedIngredient(undefined)
            setIsFuzzyMatch(false)
            setView('add')
          }}
          onBack={() => {
            setRecognitionResult(undefined)
            setMatchedIngredient(undefined)
            setIsFuzzyMatch(false)
            setView('list')
          }}
        />
      )}
      {view === 'list' && (
        <div className="px-md pb-3xl">
          <div className="sticky top-0 z-10 bg-bar-bg pb-md safe-area-inset-top">
            <SearchFilterBar
              query={query}
              onQueryChange={setQuery}
              categoryId={categoryId}
              onCategoryChange={setCategoryId}
              onAdd={openAdd}
              addLabel="Add Ingredient"
              onTakePhoto={handleTakePhoto}
              onChooseFromLibrary={handleChooseFromLibrary}
            />
          </div>
          <IngredientList onView={openView} query={query} categoryId={categoryId} />
        </div>
      )}
    </>
  )
}
