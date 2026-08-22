---
phase: quick
plan: 260822-hf4
subsystem: barback-inventory
tags: [zod, react, antd, fastify, category-resolution, ai-vision]

# Dependency graph
requires:
  - phase: 06-ai-bottle-photo-recognition
    provides: POST /api/bottles/recognize (Claude Vision extraction), CategoryPicker component, AddEditIngredientView/IngredientsTab scan-bottle flow
provides:
  - "RecognizeBottleOutput.categoryId is now nullable; suggestedCategoryName is always present"
  - "POST /recognize never auto-creates a category row for an unmatched Claude guess"
  - "CategoryPicker's new suggestedText prop for pre-typed, uncommitted AutoComplete search text"
affects: [ai-bottle-photo-recognition, barback-ingredients]

# Actuals (#2632)
actuals:
  tokens: 6900
  tasks: 5
  commits: 5

tech-stack:
  added: []
  patterns:
    - "Uncommitted prefill pattern: a picker component seeds its local display state from a suggestion prop via a lazy useState initializer, guarded so the value-sync effect never clobbers that prefill before the owner acts"

key-files:
  created: []
  modified:
    - packages/shared/src/bottle.ts
    - apps/server/src/routes/bottles.ts
    - apps/server/src/routes/bottles.test.ts
    - apps/barback/src/components/pickers/CategoryPicker.tsx
    - apps/barback/src/components/pickers/CategoryPicker.test.tsx
    - apps/barback/src/components/views/AddEditIngredientView.tsx
    - apps/barback/src/components/views/AddEditIngredientView.test.tsx
    - apps/barback/src/components/IngredientsTab.tsx
    - apps/barback/src/components/IngredientsTab.test.tsx

key-decisions:
  - "D-10 revised: POST /recognize no longer calls resolveCategoryId's auto-create path; it calls findCategoryMatch directly against the already-fetched existingCategories array and returns categoryId: null + a sanitized suggestedCategoryName when unmatched. resolveCategoryId remains exported/tested (race-safe auto-create logic preserved for a possible future flow) but has zero call sites in bottles.ts now."
  - "CategoryPicker's suggestedText prefill uses a lazy useState initializer plus a guard on the value-sync effect (only fires when value !== undefined) — without the guard, the effect's unconditional setSearchText(selectedName ?? '') would run once right after mount and immediately overwrite the suggestedText seed."
  - "IngredientsTab's prefilled.categoryId key is now conditionally spread in — Partial<IngredientInput>'s categoryId is string | undefined (not nullable), so RecognizeBottleOutput's new categoryId: string | null must never be assigned through as a literal null; the key is omitted entirely when unmatched."

patterns-established:
  - "Owner-confirmation-via-existing-affordance: instead of building a new confirmation dialog for an AI-guessed value, seed the value into an already-existing editable/creatable picker's uncommitted display state so the picker's existing selection/creation logic (no new code path) becomes the confirmation gate."

requirements-completed: [BOTTLE-02, BOTTLE-03]

coverage:
  - id: D1
    description: "Recognizing a bottle whose Claude-guessed category has no exact match creates zero category rows server-side; the response returns categoryId: null and a sanitized suggestedCategoryName instead"
    requirement: BOTTLE-02
    verification:
      - kind: unit
        ref: "apps/server/src/routes/bottles.test.ts#does not create a category when no existing category matches — returns categoryId: null and the sanitized suggestedCategoryName instead"
        status: pass
      - kind: unit
        ref: "apps/server/src/routes/bottles.test.ts#returns suggestedCategoryName \"Uncategorized\" and categoryId: null when the Claude guess is whitespace-only, creating nothing"
        status: pass
      - kind: unit
        ref: "apps/server/src/routes/bottles.test.ts#slices an over-long Claude category guess to 60 characters in suggestedCategoryName, creating nothing"
        status: pass
    human_judgment: false
  - id: D2
    description: "A matched category (D-09) still auto-fills categoryId with zero friction, byte-for-byte unchanged from today"
    requirement: BOTTLE-02
    verification:
      - kind: unit
        ref: "apps/server/src/routes/bottles.test.ts#resolves an existing category case-insensitively and returns the extracted fields"
        status: pass
      - kind: unit
        ref: "apps/server/src/routes/bottles.test.ts#matches an existing category via Unicode-aware case-insensitive equality (encoding edge case)"
        status: pass
      - kind: automated_ui
        ref: "apps/barback/src/components/IngredientsTab.test.tsx#selecting a photo and tapping \"Use this photo\" on a successful recognition lands on the prefilled AddEditIngredientView (BOTTLE-01/02/03)"
        status: pass
    human_judgment: false
  - id: D3
    description: "An unmatched suggestion pre-types CategoryPicker's search text (uncommitted); Save is blocked by existing 'Category is required' validation until the owner explicitly acts"
    requirement: BOTTLE-03
    verification:
      - kind: automated_ui
        ref: "apps/barback/src/components/pickers/CategoryPicker.test.tsx#when value is undefined and suggestedText is provided, pre-populates the search text with the suggestion and offers '+ Add' for it"
        status: pass
      - kind: automated_ui
        ref: "apps/barback/src/components/pickers/CategoryPicker.test.tsx#ignores suggestedText once a value is already committed"
        status: pass
      - kind: automated_ui
        ref: "apps/barback/src/components/views/AddEditIngredientView.test.tsx#when prefilled.categoryId is absent and suggestedCategoryName is provided, pre-populates the Category field without committing any category, and blocks Save until the owner acts"
        status: pass
    human_judgment: false
  - id: D4
    description: "All three of CategoryPicker's existing owner actions (approve-as-is, edit-then-create, pick-different-existing) work end-to-end from an unmatched-suggestion starting state, through code that was never modified"
    requirement: BOTTLE-03
    verification:
      - kind: automated_ui
        ref: "apps/barback/src/components/views/AddEditIngredientView.test.tsx#the owner can approve the pre-typed suggestion via the existing '+ Add' action, then save (approve-as-is)"
        status: pass
      - kind: automated_ui
        ref: "apps/barback/src/components/views/AddEditIngredientView.test.tsx#the owner can edit the pre-typed suggestion into a different new name before creating it (edit-then-create)"
        status: pass
      - kind: automated_ui
        ref: "apps/barback/src/components/views/AddEditIngredientView.test.tsx#the owner can clear the pre-typed suggestion and pick a different existing category instead (pick existing)"
        status: pass
    human_judgment: false

duration: 8min
completed: 2026-08-22
status: complete
---

# Quick Task 260822-hf4: Owner-confirmed category creation in Scan Bottle flow Summary

**Scan Bottle's `/recognize` endpoint no longer silently auto-creates a category for an unmatched Claude guess — it returns `categoryId: null` + `suggestedCategoryName`, and CategoryPicker's new `suggestedText` prop pre-types that suggestion as uncommitted, editable search text the owner must explicitly approve, edit, or replace.**

## Performance

- **Duration:** ~8 min
- **Started:** 2026-08-22T12:45:14-05:00
- **Completed:** 2026-08-22T12:52:31-05:00
- **Tasks:** 5
- **Files modified:** 9

## Accomplishments
- `recognizeBottleOutput.categoryId` is now `z.string().uuid().nullable()`; added always-present `suggestedCategoryName: z.string()`
- `POST /api/bottles/recognize` never inserts a `categories` row for an unmatched guess anymore — reuses the already-fetched `existingCategories` select and calls `findCategoryMatch` directly instead of `resolveCategoryId`'s auto-create path
- `CategoryPicker` gained a `suggestedText` prop that pre-populates its uncommitted AutoComplete search text only when no `value` is committed, via a lazy `useState` initializer plus a guarded sync effect
- `AddEditIngredientView`/`IngredientsTab` wire `suggestedCategoryName` end-to-end, and `IngredientsTab`'s `prefilled` object now omits the `categoryId` key entirely (never assigns a literal `null`) when the recognized bottle's category has no match
- All three of `CategoryPicker`'s existing owner actions (approve-as-is via "+ Add", edit-then-create, pick-a-different-existing-category) proven end-to-end from an unmatched-suggestion starting state, through code that was never modified

## Task Commits

Each task was committed atomically:

1. **Task 1: Shared schema — nullable categoryId + suggestedCategoryName** - `f0a5bef` (feat)
2. **Task 2: Server route — stop auto-creating, return suggestedCategoryName** - `177a566` (feat)
3. **Task 3: CategoryPicker — suggestedText prop for uncommitted prefill** - `4e6cefc` (feat)
4. **Task 4: AddEditIngredientView — wire suggestedCategoryName, prove all three owner actions** - `31c6501` (feat)
5. **Task 5: IngredientsTab — derive suggestedCategoryName, nullable-safe prefilled.categoryId** - `6a4100d` (feat)

_No TDD tasks in this plan — single feat commit per task._

## Files Created/Modified
- `packages/shared/src/bottle.ts` - `recognizeBottleOutput.categoryId` nullable, added `suggestedCategoryName`
- `apps/server/src/routes/bottles.ts` - `/recognize` handler no longer auto-creates categories; calls `findCategoryMatch` directly, updated comments (including `resolveCategoryId`'s JSDoc noting it's now unreferenced by this route)
- `apps/server/src/routes/bottles.test.ts` - renamed/updated the three former auto-create tests to assert `categoryId: null` + zero category rows created; matched-category tests assert `suggestedCategoryName` alongside `categoryId`
- `apps/barback/src/components/pickers/CategoryPicker.tsx` - new `suggestedText` prop, lazy initializer + guarded sync effect
- `apps/barback/src/components/pickers/CategoryPicker.test.tsx` - two new tests (suggestedText prefill + "+Add" offer; committed value always wins)
- `apps/barback/src/components/views/AddEditIngredientView.tsx` - new `suggestedCategoryName` prop passed to `CategoryPicker`'s `suggestedText`
- `apps/barback/src/components/views/AddEditIngredientView.test.tsx` - `stubFetch`'s new `POST /api/categories` branch, four new tests covering the blocked-save case and all three owner actions
- `apps/barback/src/components/IngredientsTab.tsx` - `prefilled.categoryId` conditionally included; new `suggestedCategoryName` derived value passed to `AddEditIngredientView`
- `apps/barback/src/components/IngredientsTab.test.tsx` - `FIXTURE_RECOGNIZE_RESPONSE` gained `suggestedCategoryName`; new unmatched fixture + `stubFetch` variant + test

## Decisions Made
- `resolveCategoryId` was left exported and unit-tested (not deleted) even though it now has zero call sites in `bottles.ts` — it's correct, race-safe auto-create logic a future flow could reuse; documented inline as unreferenced by this route (dead-code hazard T-quick-260822hf4-03, accepted as low severity).
- Matched-category `suggestedCategoryName` uses the canonical stored category name (not Claude's raw guess), keeping D-09's display consistent regardless of minor casing/whitespace differences in Claude's output.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Test-only: fixed an async race between category creation and Save-click in two new AddEditIngredientView tests**
- **Found during:** Task 4 verification (`pnpm --filter barback test -- AddEditIngredientView`)
- **Issue:** `CategoryPicker`'s `handleSelect` awaits `createCategory.mutateAsync(...)` before calling `onChange`, so a synchronous `fireEvent.click(Save)` immediately after clicking "+ Add" raced ahead of the async category commit, causing the ingredient POST to never fire (categoryId still unset at submit time). A second test's `fireEvent.click(await screen.findByTitle('Rum'))` also hit the pre-existing ambiguous-title collision (typing the exact full category name makes the AutoComplete's own display-wrapper title collide with the real dropdown option's title) that an existing test's comment in the same file already documents.
- **Fix:** The approve-as-is test now retries the Save click inside a `waitFor` until the ingredient POST call is observed (accommodates the async `mutateAsync` commit). The pick-existing test now types a partial match (`'Ru'`) before selecting, matching the pre-existing "submitting a valid new ingredient" test's own precedent for avoiding the title collision.
- **Files modified:** `apps/barback/src/components/views/AddEditIngredientView.test.tsx` (test code only — no production code changed)
- **Verification:** `pnpm --filter barback test -- AddEditIngredientView` — 11/11 pass
- **Committed in:** `31c6501` (Task 4 commit)

---

**Total deviations:** 1 auto-fixed (test-only timing/selector fix, Rule 1)
**Impact on plan:** No production-code scope creep — both fixes are test-authoring corrections needed to accurately exercise CategoryPicker's existing async creation flow and disambiguate an already-known title-collision pattern in this codebase.

## Issues Encountered
- `apps/server/src/staticBundleFreshness.test.ts` (2 tests) fails in this worktree — unrelated to this plan's files. It compares `apps/bartender/dist` asset mtimes against bartender source files; `apps/bartender/dist` was never built in this worktree, so `newestAssetMtime()` returns 0. Pre-existing/environmental, out of scope per SCOPE BOUNDARY (not touched by any task in this plan). `bottles.test.ts` itself passes 14/14 in isolation, and the full server suite is 132/134 passing (the 2 failures both from this unrelated file).

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- `packages/shared` build, `apps/server` build/tests, and `apps/barback` build/tests all pass (aside from the pre-existing unrelated `staticBundleFreshness` gap noted above).
- No other frontend (`apps/bartender`, `apps/patron`) references `RecognizeBottleOutput`/`bottles/recognize`, so this breaking schema change has no blast radius beyond `apps/barback`.
- `resolveCategoryId`'s auto-create logic remains available (exported, tested, unreferenced) if a future flow needs race-safe category auto-creation again.

## Self-Check: PASSED

All 9 files_modified paths exist on disk; all 5 task commits (`f0a5bef`, `177a566`, `4e6cefc`, `31c6501`, `6a4100d`) found in `git log`.

---
*Phase: quick*
*Completed: 2026-08-22*
