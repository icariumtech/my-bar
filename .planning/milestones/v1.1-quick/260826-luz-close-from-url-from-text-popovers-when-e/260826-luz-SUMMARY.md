---
phase: quick
plan: 260826-luz
subsystem: ui
tags: [react, antd, popover, recipe-extraction]

requires:
  - phase: quick-260826-go7
    provides: busy indicator (Spin + label) and Cancel button shown while a recipe extraction is in flight
  - phase: quick-260826-kzq
    provides: From Text popover, From URL/Scan Photo/From Text renaming, danger Cancel styling
provides:
  - From URL and From Text popovers now close the instant Fetch/Extract is clicked (before the extraction request resolves), instead of only on success
affects: [barback-recipe-extraction, ui]

actuals:
  tokens: 2175
  tasks: 1
  commits: 2

tech-stack:
  added: []
  patterns:
    - "Popover-hosted async submit: close the popover immediately after the empty-value guard passes, before capturing an attemptId/starting the mutation, rather than gating the close on mutation success"

key-files:
  created: []
  modified:
    - apps/barback/src/components/views/AddEditRecipeView.tsx
    - apps/barback/src/components/views/AddEditRecipeView.test.tsx

key-decisions:
  - "Moved setUrlPopoverOpen(false)/setTextPopoverOpen(false) from each handler's success branch to immediately after the existing `if (!trimmed) return` guard, reusing the exact existing useState pairs — no new state introduced, and the failure-path behavior (popover already closed, no alert-dismissal) is unchanged."

patterns-established: []

requirements-completed: [RECIPE-AI-02, RECIPE-AI-05]

coverage:
  - id: D1
    description: "Clicking Fetch (From URL) or Extract (From Text) with a non-empty value closes that popover immediately, before the extraction request resolves, revealing the busy row / Cancel button beneath it"
    requirement: "RECIPE-AI-02"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditRecipeView.test.tsx#closes the From URL popover immediately when Fetch is clicked, before the extraction resolves"
        status: pass
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditRecipeView.test.tsx#closes the From Text popover immediately when Extract is clicked, before the extraction resolves"
        status: pass
    human_judgment: false
  - id: D2
    description: "Clicking Fetch/Extract with an empty/whitespace-only value leaves the popover open and starts no extraction (unchanged no-op guard)"
    requirement: "RECIPE-AI-05"
    verification:
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditRecipeView.test.tsx#the Fetch button is a no-op when the URL input is empty/whitespace-only"
        status: pass
      - kind: unit
        ref: "apps/barback/src/components/views/AddEditRecipeView.test.tsx#the Extract button is a no-op when the text input is empty/whitespace-only"
        status: pass
    human_judgment: false
  - id: D3
    description: "Live iPad/Safari check that tapping Fetch/Extract visibly reveals the Spin + 'Extracting recipe…' + Cancel row with Cancel fully tappable"
    verification: []
    human_judgment: true
    rationale: "Requires physical/visual confirmation on the target Safari-based hardware — deferred per plan's verification section as a non-blocking manual check."

duration: 15min
completed: 2026-08-26
status: complete
---

# Quick Task 260826-luz: Close From URL/From Text popovers on submit Summary

**`handleFetchUrl`/`handleExtractText` now close their own popover immediately after the empty-value guard passes, before `mutateAsync` starts, so the 260826-go7 busy row and Cancel button are visible/reachable during extraction instead of hidden underneath a still-open popover.**

## Performance

- **Duration:** 15min
- **Started:** 2026-08-26T20:49:00Z
- **Completed:** 2026-08-26T20:54:01Z
- **Tasks:** 1
- **Files modified:** 2

## Accomplishments
- Moved `setUrlPopoverOpen(false)` in `handleFetchUrl` and `setTextPopoverOpen(false)` in `handleExtractText` from each success branch to immediately after the pre-existing `if (!trimmed) return` guard, so each popover closes the instant a real extraction attempt starts.
- Added 2 regression tests (deferred-fetch pattern) proving each popover closes while its extraction request is still pending, not merely after it resolves.
- Extended the 2 existing no-op tests (empty/whitespace-only Fetch/Extract) to also assert the popover stays open, confirming the new close-on-submit path doesn't fire on the no-op guard.

## Task Commits

Each task was committed atomically:

1. **Task 1: Close From URL / From Text popovers on submit, before the extraction request resolves** - `410ae5b` (fix)

**Plan metadata:** `b5e289c` (docs: plan)

## Files Created/Modified
- `apps/barback/src/components/views/AddEditRecipeView.tsx` - `handleFetchUrl`/`handleExtractText` each close their own popover immediately after the empty-value guard, before capturing `attemptId`/calling `mutateAsync`, instead of only in the success branch
- `apps/barback/src/components/views/AddEditRecipeView.test.tsx` - 2 new regression tests (popover closes while extraction is pending, for both From URL and From Text) plus 2 extended no-op tests (popover stays open on empty-value click)

## Decisions Made
- Reused the exact existing `urlPopoverOpen`/`textPopoverOpen` `useState` pairs — no new state introduced, matching the plan's explicit constraint.
- Left the `catch`/failure branch untouched: a failed extraction still leaves the popover closed (it was already closed when the attempt started), with no new alert-dismissal behavior — this matches the plan's explicit scope boundary.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- The worktree's `packages/shared` package had no built `dist/` output, causing `@my-bar/shared` import resolution failures across 4 test files (including AddEditRecipeView.test.tsx) on the first test run. This was a pre-existing environment state, not caused by this task's changes — ran `pnpm --filter @my-bar/shared build` (out of scope for this plan's files, no code change, not committed) to unblock local verification. All 33 AddEditRecipeView tests and the full 231-test barback suite passed afterward.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- No blockers. The manual iPad/Safari visual verification (Cancel button fully tappable during a live extraction) is deferred per the plan's verification section as a non-blocking follow-up check, not a gap in this task's automated coverage.

---
*Phase: quick*
*Completed: 2026-08-26*
