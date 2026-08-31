---
phase: 07
slug: ai-recipe-creation
status: verified
# threats_open = count of OPEN threats at or above workflow.security_block_on severity (the blocking gate)
threats_open: 0
asvs_level: 1
created: 2026-08-29
---

# Phase 07 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| Owner (Barback UI) -> server | Owner-supplied recipe URL string crosses into server-side network code that makes an outbound request on the server's behalf | URL string (SSRF-sensitive) |
| Fetched web page -> server | Arbitrary third-party HTML content crosses into the server's HTML-parsing and (indirectly, via extracted text) Claude-prompt-building code | Untrusted HTML/text |
| Owner (Barback UI) -> server | Owner-supplied photo (base64 JSON) crosses into a Claude Vision call | Base64 image payload |
| Claude structured output -> server | Model-generated JSON crosses into server response data returned to the client (URL and photo extraction paths, shared code) | LLM-generated JSON |
| npm registry -> server runtime | New third-party packages (@mozilla/readability, jsdom) become server-side runtime dependencies | Third-party package code |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-07-01 | Tampering / Information Disclosure | `apps/server/src/utils/ssrfValidation.ts` `fetchUrlSafe()` | high | mitigate | `isPrivateOrReservedIp()` blocks RFC1918/loopback/link-local/metadata (incl. 169.254.169.254) for IPv4 and IPv6; `resolveHostIsPrivate()` re-validates every redirect hop's resolved IP before it is followed — confirmed present in code (`isPrivateOrReservedIp`, `resolveHostIsPrivate`) and covered by `ssrfValidation.test.ts`'s IPv4/IPv6 range table and redirect-to-private-IP tests | closed |
| T-07-02 | Denial of Service | `apps/server/src/utils/ssrfValidation.ts` `fetchUrlSafe()` | medium | mitigate | `REDIRECT_HOP_LIMIT = 5` rejects redirect loops/chains; `AbortSignal.timeout(FETCH_TIMEOUT_MS)` bounds hang time; incremental `response.body.getReader()` read cancels once `MAX_RESPONSE_BYTES` (5,000,000) is exceeded — confirmed present in code and covered by hop-limit and size-cap tests | closed |
| T-07-03 | Tampering | `apps/server/src/utils/htmlToText.ts` `extractRecipeTextFromHtml()` | low | accept | Readability's output is plain text only, never re-parsed as HTML/script downstream; the Claude structured-output schema (`recipeExtraction`) strictly Zod-validates every field before any DB read/write — injected page content can only become recipe text, never executable code or a schema-violating value | closed (accepted risk) |
| T-07-04 | Denial of Service / Tampering | `apps/server/src/routes/recipes.ts` `parseStructuredOutput()` (reused from `bottles.ts`, applies to both URL and photo extraction routes) | medium | mitigate | Malformed/oversized/refused Claude output degrades to `undefined` via try/catch, never partially trusted; both routes treat `undefined` as a hard extraction failure (generic 500) — confirmed present in code and covered by `recipes.test.ts`'s "Anthropic client rejects" / "Claude refuses" tests for both routes | closed |
| T-07-05 | Denial of Service | `apps/server/src/routes/recipes.ts` `/extract-from-photo` route | medium | mitigate | `bodyLimit: 5_242_880` + `extractRecipeFromPhotoInput`'s Zod `.max(8_000_000)` reject an oversized payload before any Claude call, identical double-bound to `bottles.ts`'s T-06-01 precedent — confirmed present in code and covered by the 413/oversized-payload tests | closed |
| T-07-SC | Tampering | npm installs: `@mozilla/readability`, `jsdom` (new `apps/server` runtime dependencies) | high | mitigate | Package-legitimacy gate: `@mozilla/readability` was already Approved in `07-RESEARCH.md`'s audit table; `jsdom` was verified live against the npm registry via a blocking-human checkpoint (Task 1 of Plan 07-01) before install — checkpoint approved, package confirmed legitimate (`github.com/jsdom/jsdom`) | closed |

*Status: open · closed · open — below high threshold (non-blocking)*
*Severity: critical > high > medium > low — only open threats at or above workflow.security_block_on (high) count toward threats_open*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-07-01 | T-07-03 | Readability-extracted page text is never re-interpreted as HTML/script and is strictly Zod-validated before touching any DB read/write — the worst case is garbage recipe text, not code execution or a schema violation. Documented as `accept` in Plan 07-01's threat model at planning time. | Plan 07-01 author (planning-time disposition) | 2026-08-26 |

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-08-29 | 6 | 6 | 0 | /gsd-secure-phase orchestrator (L1 grep-depth; register authored at plan time — short-circuit per ASVS L1 rule, no auditor subagent spawned) |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-08-29
