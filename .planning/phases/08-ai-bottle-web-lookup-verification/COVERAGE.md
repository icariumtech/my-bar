# Phase 8 — web_search Tool Capability Coverage

> API Coverage Decision Checkpoint. Full coverage by default — every capability below is INTEGRATE
> unless explicitly opted out with a reason. Enumerated from the `web_search_20250305` tool surface
> documented in 08-AI-SPEC.md Sections 3-4 (Anthropic's web search server tool).

| Capability / Parameter | Decision | Rationale |
|---|---|---|
| Tool included in the same `messages.create()` request as Vision + `output_config` structured output | INTEGRATE | D-02 requires exactly this — one call, not a second network hop. Implemented in Plan 08-01's `extractBottleViaVisionAndWeb()` and Plan 08-05's `verifyBottleViaWebSearch()`. |
| `max_uses` cap | INTEGRATE (set to `2`) | Bounds cost/latency per 08-AI-SPEC.md Section 4b's ~$0.02-0.03/bottle budget; unit-tested as a Tool-Use Governance guardrail (Plan 08-01 Task 3's call-args assertion). |
| `allowed_domains` / `blocked_domains` (domain filtering) | OPT-OUT | No restriction needed — alcohol retailer/official brand sites rank well in web search naturally; filtering risks missing legitimate matches for niche or discontinued bottles (08-RESEARCH.md finding). |
| `user_location` | OPT-OUT | Location-based results (e.g. local store pricing) are explicitly out of scope per 08-CONTEXT.md; product-identity verification is location-independent. |
| Web search result content inclusion (`url`/`title`/`page_age` in `web_search_tool_result` blocks) | INTEGRATE | Needed to derive `webResultsFound` for D-10's badge-honesty gate (Plan 08-03's `deriveVerificationBadgeLabel`) and for the structured `bottle_recognition` log event (08-AI-SPEC.md Section 7). |
| `encrypted_content` preservation for multi-turn follow-up | OPT-OUT | Every call (scan recognition AND backfill) is single-turn; D-02 explicitly rules out a second network hop or follow-up turn. No conversation state is ever carried across requests. |
| `web_search_20260209` / `web_search_20260318` tool versions (dynamic filtering, `response_inclusion` param) | OPT-OUT | Staying on the base `web_search_20250305` tool version per 08-AI-SPEC.md Section 4's explicit guidance — `response_inclusion: "excluded"` would drop the very search results this phase needs to render in the reconciliation UI (D-01) and to gate the badge (D-10). |
| `error_code` handling (`max_uses_exceeded`, `too_many_requests`, etc.) | INTEGRATE | Required for D-03 graceful degradation — must distinguish "search errored" from "search ran and found nothing," which get different badge copy (Plan 08-03's `deriveVerificationBadgeLabel`). |
| System-prompt-level hard-forcing of search on every call | OPT-OUT | `buildExtractionPrompt`/`buildWebOnlyLookupPrompt` only *encourage* search on ambiguous/low-confidence labels (soft hint) — never force it — per 08-AI-SPEC.md Section 4's Tool Use guidance and the Tool-Use Governance eval dimension (keep cost near budget by letting Claude skip clear, high-confidence labels). |
| Structured-output reconciliation of web-found values (`webVerified` nested object in the Zod schema) | INTEGRATE | This is how D-01's "both values present, never dropped" contract is satisfied without hand-parsing raw search-result snippets server-side — matches 08-RESEARCH.md's "Don't Hand-Roll" guidance ("reconciliation logic is inherently UI-driven, keep the backend stateless"). |
| Text-only (no image) invocation for backfill (D-07) | INTEGRATE | `verifyBottleViaWebSearch()` (Plan 08-05) reuses the identical tool configuration and `parseWebSearchToolBlocks`/photo-fetch pipeline as the Vision path, with a text-only content array — same tool surface, no photo required for already-known ingredients. |

## Summary

10 capabilities enumerated. 6 INTEGRATE, 4 OPT-OUT — every OPT-OUT has a one-line reason tied to a locked
decision (D-02), an explicit out-of-scope note (08-CONTEXT.md), or an explicit AI-SPEC.md guidance citation.
No capability was silently omitted.
