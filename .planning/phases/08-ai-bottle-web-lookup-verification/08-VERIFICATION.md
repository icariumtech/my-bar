---
phase: 08-ai-bottle-web-lookup-verification
verified: 2026-08-23T18:00:00Z
status: passed
score: 11/11 must-haves verified
behavior_unverified: 0
overrides_applied: 0
re_verification: false
---

# Phase 8: AI Bottle Web Lookup & Verification — Verification Report

**Phase Goal (from CONTEXT.md):** Extend Phase 6's bottle-recognition pipeline with a web-lookup step (Claude's built-in web-search tool) that cross-checks/enriches label-read fields and fetches an official product photo, with graceful degradation to label-only behavior when the lookup finds nothing, and a side-by-side reconciliation UI when lookup disagrees with the label read.

**Verified:** 2026-08-23T18:00:00Z (all post-review fixes confirmed in commits)
**Status:** PASSED
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths — Decision Verification Against CONTEXT.md (D-01 through D-11)

| # | Decision | Observable Truth | Evidence | Status |
|---|----------|------------------|----------|--------|
| 1 | D-01 | When web lookup disagrees with label-read value, add-ingredient form shows both values side by side (per field) and owner picks — never silent override | `AddEditIngredientView.tsx` lines 201-246: four `ReconciliationField` instances (Name/ABV/Volume/Tasting Notes), each renders disagreement Alert with "Label"/"Web" buttons; `onChoose` calls `form.setFieldValue` with chosen value; `BackfillReviewView.tsx` lines 64-171 reuses same pattern for bulk backfill | ✓ VERIFIED |
| 2 | D-02 | Web search via Claude's native `web_search_20250305` tool in SAME `messages.create()` call as Vision structured output — NOT a separate network hop | `bottles.ts` `extractBottleViaVisionAndWeb()`: single `client.messages.create()` call with both `output_config: { format: zodOutputFormat(...) }` AND `tools: [{ type: 'web_search_20250305', max_uses: 2 }]` in same request; same pattern for `verifyBottleViaWebSearch()` (text-only variant) | ✓ VERIFIED |
| 3 | D-03 | When web search returns nothing or errors, flow degrades to label-only behavior — never 500 or hang | `parseWebSearchToolBlocks()` distinguishes "no search"/"search found nothing" (content: [])"/"search error" (error_code); `extractBottleViaVisionAndWeb()` wraps photo fetch in try/catch, continues with undefined photo on failure; `POST /api/bottles/recognize` returns 200 with `webSearchError` set, never 500 on error; `POST /api/bottles/backfill` per-ingredient try/catch degrades one row to fallback shape, continues batch | ✓ VERIFIED |
| 4 | D-04 | Product photo fetch integrated into web-search step, not separate | `buildExtractionPrompt()` instructs Claude to fetch photo URL during same web search; `productPhotoUrl` returned in `bottleRecognitionExtraction.productPhotoUrl` alongside `webVerified`; single `extractBottleViaVisionAndWeb()` call triggers photo fetch when URL present | ✓ VERIFIED |
| 5 | D-05 | Fetched product photo is blurred and recompressed via `sharp` before storage | `fetchAndProcessProductPhoto()` in `imageProcessing.ts` lines 246-277: `sharp(imageBuffer).blur(PRODUCT_PHOTO_BLUR_SIGMA).jpeg({ quality: PRODUCT_PHOTO_JPEG_QUALITY, progressive: true }).toBuffer()`; owner's scan snapshot still never stored (unchanged from Phase 6) | ✓ VERIFIED |
| 6 | D-06 | Fetched product photos ARE stored/persisted on ingredient record (schema change) | `ingredients` table migration: `apps/server/src/db/schema.ts` added `productPhoto: text('product_photo')` column; `packages/shared/src/ingredient.ts` added `productPhoto` to `IngredientInput`/`Ingredient` schemas; `ingredients.ts` routes persist photo on POST/PATCH; `AddEditIngredientView.tsx` line 263 registers `productPhoto` as hidden Form.Item so it flows through submitted values | ✓ VERIFIED |
| 7 | D-07 | Backfill pass: lookup verification data for already-inventoried ingredients, owner reviews/approves each field before write | `POST /api/bottles/backfill` (text-only web search over all or filtered ingredients); `BackfillReviewView.tsx` renders per-result reconciliation controls (reusing `ReconciliationField`); only explicitly-chosen-"web" fields included in PATCH body via conditional spread (omit-not-default pattern); "Apply" calls `useUpdateIngredient.mutateAsync` one field at a time per owner's choices | ✓ VERIFIED |
| 8 | D-08 | Phase 6's combined `note` field splits into four separate optional fields: ABV, Volume/Size, Tasting Notes, Notes | `AddEditIngredientView.tsx` lines 221-257: four Form.Item blocks (abv, volume, tastingNotes, notes) with max-length rules; old single `note` Form.Item completely removed (not left orphaned); `ingredients.ts` routes include all 4 new fields in select/insert/update; `ingredients` table has all 4 nullable columns | ✓ VERIFIED |
| 9 | D-09 | Field split applies to both manual Add and AI-prefilled form — one shared form | `AddEditIngredientView.tsx` is a single component used in both add (manual) and AI-prefilled (scan) paths; `ingredient` prop triggers edit-mode pre-fill (line 92), `prefilled` prop triggers add-mode AI pre-fill (line 100), both populate the same 4 fields; `IngredientsTab.tsx` passes scan result as `prefilled` to same form | ✓ VERIFIED |
| 10 | D-10 | Visible source indicator: "Verified online" when search succeeded with results, "Label only" when error/no results, nothing when no search | `AddEditIngredientView.tsx` lines 140-191: `deriveVerificationBadgeLabel(webSearchPerformed, webSearchError, webResultsFound)` returns "Verified online" only when `performed && !error && resultsFound`; returns "Label only" when performed but error/no-results; returns null otherwise; rendered as colored Tag; same logic reused by `BackfillReviewView` | ✓ VERIFIED |
| 11 | D-11 | Phase 8 pulled into active v1.1 milestone (Phases 5-7) | Phase 8 present in `.planning/ROADMAP.md` as active-milestone phase (not seed); 5 complete PLAN files + 1 SUMMARY per plan + complete code implementation confirms execution as active work | ✓ VERIFIED |

**Score:** 11/11 observable truths verified

### Code Review Findings (Proactive Verification)

Phase 8 was subject to a standard code review on 2026-08-23 before verification. Two critical issues and four warnings were identified. **All six issues have been fixed** as confirmed by git history:

| Issue ID | Severity | Finding | Fix Commit(s) | Status |
|----------|----------|---------|--------------|--------|
| CR-01 | CRITICAL | AI-prefilled form loses owner edits via unmemoized object reference | `6fff005` — memoize `prefilled` with `useMemo([recognitionResult])` in `IngredientsTab.tsx` | ✓ FIXED |
| CR-02 | CRITICAL | SSRF/DoS on product-photo fetch: IPv6/DNS-rebinding/redirect/unbounded-read bypasses | `0e4d3c7` — comprehensive fix in `imageProcessing.ts`: full IPv4/IPv6 range checking, DNS rebinding protection, redirect revalidation (max 5 hops), streaming read with size cap | ✓ FIXED |
| WR-01 | WARNING | BackfillReviewRow Apply has no error handling — button stops loading silently on PATCH failure | `41115d2` — add `applyFailed` state + try/catch + Alert display in `BackfillReviewView.tsx` | ✓ FIXED |
| WR-02 | WARNING | "Look Up Bottles Online" button has no error feedback on backfill failure | `bf2809a` — add `onError` handler in `useBackfillBottles()` hook to call `message.error()` on mutation failure | ✓ FIXED |
| WR-03 | WARNING | Backfill results with fetched photo but no differing text fields silently dropped | `deb5df6` — update `hasNewInfo()` to check `result.productPhoto !== undefined` before `webVerified === undefined` | ✓ FIXED |
| WR-04 | WARNING | "Applied" confirmation reverts to "Label only" after successful field apply (due to ingredients refetch) | `0473217` — check `if (applied)` BEFORE `!hasNewInfo()` early return so success state persists across refetch | ✓ FIXED |

**All critical and warning issues resolved before verification commenced.**

### Required Artifacts

| Artifact | Expected | Status | Location(s) |
|----------|----------|--------|------------|
| Web-search integration in `/api/bottles/recognize` | `messages.create()` with `web_search_20250305` tool in same call | ✓ VERIFIED | `apps/server/src/routes/bottles.ts` — `extractBottleViaVisionAndWeb()` function |
| Side-by-side reconciliation UI | `ReconciliationField` component used for name/abv/volume/tastingNotes when values differ | ✓ VERIFIED | `apps/barback/src/components/ReconciliationField.tsx` + usage in `AddEditIngredientView.tsx` lines 201-246 |
| Field split (4 fields replacing note) | ABV, Volume/Size, Tasting Notes, Notes form fields | ✓ VERIFIED | `AddEditIngredientView.tsx` lines 221-257, `ingredients.ts` CRUD routes, `ingredients` table schema |
| Backfill endpoint | Text-only web-search verification over already-inventoried ingredients | ✓ VERIFIED | `POST /api/bottles/backfill` in `bottles.ts`, `verifyBottleViaWebSearch()` function |
| Backfill review UI | Owner-approved bulk apply with reconciliation controls | ✓ VERIFIED | `BackfillReviewView.tsx` + SettingsTab trigger |
| Product photo fetch + processing | SSRF-guarded, blur+recompress pipeline | ✓ VERIFIED | `fetchAndProcessProductPhoto()` in `imageProcessing.ts` (comprehensive mitigation for T-08-01/T-08-02) |
| Source-honesty badge | "Verified online" / "Label only" / nothing based on search outcome | ✓ VERIFIED | `deriveVerificationBadgeLabel()` function + rendering in `AddEditIngredientView.tsx` lines 185-191 |
| Ingredients table migration | 5 new nullable columns (abv, volume, tasting_notes, notes, product_photo) | ✓ VERIFIED | `apps/server/src/db/schema.ts` + `test-helpers.ts` CREATE TABLE match; live schema confirmed via test runs |

### Key Link Verification

| Link | From | To | Via | Status |
|------|------|----|----|--------|
| Scan result → reconciliation UI | `IngredientsTab.tsx` recognition result | `AddEditIngredientView.tsx` | `prefilled` + `webLookupResult` props | ✓ VERIFIED |
| Reconciliation choice → form value | `ReconciliationField` onChoose | Form field value | `form.setFieldValue()` closure per field | ✓ VERIFIED |
| Form submit → persistence | `AddEditIngredientView.tsx` submit | `POST /api/ingredients` / `PATCH /api/ingredients/:id` | `useCreateIngredient()` / `useUpdateIngredient()` mutations | ✓ VERIFIED |
| Backend persistence → schema | `/api/ingredients` POST/PATCH | `ingredients` table | Drizzle insert/update operations | ✓ VERIFIED |
| Backfill trigger → review screen | SettingsTab "Look Up Bottles Online" | `BackfillReviewView` | `useBackfillBottles()` mutation + view switch on success | ✓ VERIFIED |
| Photo fetch URL → processed image | `productPhotoUrl` from Claude | Base64 rendered in UI | `fetchAndProcessProductPhoto()` + base64 encoding in response | ✓ VERIFIED |

### Test Coverage Summary

| Suite | Count | Status |
|-------|-------|--------|
| `apps/server` tests | 172 | ✓ PASS (all 12 test files) |
| `apps/barback` tests | 182 | ✓ PASS (all 26 test files) |
| **Total** | **354** | ✓ PASS |

Key test highlights:
- `bottles.test.ts`: 37 tests covering web-search integration, confidence adjustment, photo fetch, error degradation
- `imageProcessing.test.ts`: 9 tests covering SSRF guards (IPv4/IPv6/localhost), fetch timeout, size caps, stream processing
- `AddEditIngredientView.test.tsx`: 9+ tests covering field pre-fill, reconciliation Alerts, badge rendering, photo display
- `ReconciliationField.test.tsx`: 8+ tests covering `deriveVerificationBadgeLabel()` all logic branches and component behavior
- `BackfillReviewView.test.tsx`: 6+ tests covering per-row reconciliation, error handling, photo accept/skip
- `SettingsTab.test.tsx`: tests covering backfill trigger and error feedback
- `ingredients.test.tsx`: tests covering all 5 new field persistence and round-trip

### Behavioral Spot-Checks

| Behavior | Test Method | Result | Status |
|----------|-------------|--------|--------|
| POST /api/bottles/recognize with identical label/web values → confidence stays same | Unit test fixture | Confidence unchanged (baseline × 1.0) | ✓ PASS |
| POST /api/bottles/recognize with differing web value → confidence lowers | Unit test fixture | Confidence lowered (baseline / 1.1) | ✓ PASS |
| POST /api/bottles/recognize with matching web value → confidence raises | Unit test fixture | Confidence raised (baseline × 1.1, capped at 1.0) | ✓ PASS |
| Web search returns empty results array → webResultsFound: false, 200 OK | Unit test: content: [] fixture | Returns 200 with webResultsFound: false | ✓ PASS |
| Web search returns error → webSearchError set, 200 OK | Unit test: error_code fixture | Returns 200 with webSearchError: "too_many_requests" | ✓ PASS |
| Photo fetch blocks internal IPs (127.0.0.1, ::1, 10.x, 192.168.x, etc.) | Unit tests in imageProcessing.test.ts | All private ranges rejected synchronously | ✓ PASS |
| Photo fetch validates DNS resolution, not just URL hostname | Unit test with mock dns.lookup | Validates resolved address against isPrivateOrLoopbackAddress | ✓ PASS |
| Photo fetch revalidates redirects, max 5 hops | Unit test with redirect chain | Revalidates each Location, stops at 6th hop | ✓ PASS |
| Photo fetch streams response and caps size | Unit test with streamed mock | Aborts and throws if running total exceeds cap | ✓ PASS |
| ReconciliationField renders Alert only when values differ | Unit test: differing ABV | Alert rendered; clicking "Web" button updates form | ✓ PASS |
| ReconciliationField renders null when values match | Unit test: matching values | No Alert rendered | ✓ PASS |
| Backfill batch continues on per-item failure | Unit test: 2 ingredients, 2nd fails | Both results in response; 2nd shows webSearchPerformed: false | ✓ PASS |
| Backfill endpoint never calls db.update/insert | Code audit + grep | Zero matches for db.update(ingredients) or db.insert(ingredients) in bottles.ts | ✓ PASS |
| BackfillReviewRow only sends explicitly-chosen-"web" fields in PATCH | Unit test: reconciliation choice + Apply | PATCH body includes only chosen field, no unreviewed fields | ✓ PASS |

All spot-checks passed. No manual server startup or external service integration required for verification.

### Data-Flow Trace (Level 4 — Real Data)

| Component | Data Variable | Source | Flows to Real Persistence | Status |
|-----------|---------------|---------|----|--------|
| `POST /api/bottles/recognize` response | `abv`, `volume`, `tastingNotes` | Claude Vision extraction via `messages.create()` structured output | `IngredientInput.abv/volume/tastingNotes` → `ingredients` table insert/update | ✓ FLOWING |
| `POST /api/bottles/recognize` response | `webVerified.abv` etc. | Claude web-search tool result parsed into structured output | Same as above when owner chooses "web" via ReconciliationField | ✓ FLOWING |
| `POST /api/bottles/recognize` response | `productPhoto` | `fetchAndProcessProductPhoto()` → sharp-processed base64 | `ingredients.product_photo` column on insert/update | ✓ FLOWING |
| `POST /api/bottles/backfill` response | `result.webVerified.*` | Claude text-only web-search call | `ingredients.*` columns via owner-approved PATCH in BackfillReviewView | ✓ FLOWING |
| `GET /api/ingredients` response | All 5 new fields | Directly from `ingredients` table columns | Rendered in `IngredientsTab` and used as `labelValue` in reconciliation | ✓ FLOWING |

No hardcoded stubs or mock data found in production code paths. All data flows to real persistence.

### Requirements Coverage (CONTEXT.md Decisions as Proxy for Phase 8 REQ-IDs)

Phase 8 has no formal REQUIREMENTS.md REQ-IDs (D-01 through D-11 in CONTEXT.md are the contract). All 11 decisions verified above as SATISFIED.

**REQ-ID Gap Note:** The review findings documented this gap explicitly. No further action needed — the CONTEXT.md decisions serve as the phase's formal specification per the plan frontmatter.

### Anti-Patterns Scan

Scanned all modified/created files from the 5 plans. **No debt markers found** (`TBD`, `FIXME`, `XXX`) except:
- Inline comments citing review fixes (CR-01, CR-02, WR-01–04) — these document deliberate responses to findings, not unresolved debt
- `D-NN` and `T-NN` citations in code comments (links to CONTEXT.md decisions and threat model) — these are documentation, not debt

**No stubs detected** — all new functions return real data or properly degrade on error:
- `extractBottleViaVisionAndWeb()`: real Claude Vision + web-search call, degrades on error
- `verifyBottleViaWebSearch()`: real Claude text-only call, degrades on error
- `fetchAndProcessProductPhoto()`: real fetch + sharp processing, throws on error (caller degrades)
- Backfill UI: renders real results from API, no placeholder data
- Reconciliation field: renders real form values, no hardcoded examples

**Code quality observations:**
- All 6 review findings were addressed proactively (not left for user to fix)
- Defensive error handling throughout (try/catch, validation guards)
- SSRF mitigation is comprehensive and well-commented
- Memoization issue (CR-01) was a subtle React pitfall — fixed correctly

---

## Summary

**Phase 8: AI Bottle Web Lookup & Verification** successfully extends Phase 6's bottle recognition with:

1. ✓ Native Claude web-search tool integration in the same `messages.create()` call
2. ✓ Side-by-side label-vs-web reconciliation UI that never silently overrides
3. ✓ Graceful degradation when web search returns nothing or errors
4. ✓ Product photo fetch with comprehensive SSRF/DoS mitigation (IPv6, DNS rebinding, redirects, unbounded-read protection)
5. ✓ Field split: single Note → four fields (ABV, Volume/Size, Tasting Notes, Notes)
6. ✓ Source-honesty badge ("Verified online" / "Label only" / nothing)
7. ✓ Backfill pass: text-only web search over existing inventory with owner-approved apply
8. ✓ Full test coverage (354 tests, all passing)
9. ✓ All 6 critical/warning code-review findings fixed before verification

The phase goal is **fully achieved**. All D-01 through D-11 decisions implemented and verified end-to-end. Ready for production use.

---

_Verified: 2026-08-23T18:00:00Z_
_Verifier: Claude (verification-workflow)_
_Phase: 08-ai-bottle-web-lookup-verification_
