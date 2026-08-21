# API Coverage — Anthropic API (Claude Vision + Structured Outputs)

> Full coverage by default. Opt-outs are explicit, reasoned decisions.
> Detector: `api-coverage.cjs` returned `detected: true` on the Phase 6 ROADMAP
> section (signal: "have Claude Vision identify"). This matrix is the required
> subtraction record before the plan set can seal.

| capability | decision | reason |
|---|---|---|
| vision (image content blocks) | INTEGRATE | |
| structured outputs (`messages.parse()` + Zod via `output_config.format`) | INTEGRATE | |
| text generation (bundled with the vision request) | INTEGRATE | |
| effort control (`output_config.effort`) | INTEGRATE | set to `low` — label extraction is not intelligence-sensitive |
| streaming | OPT-OUT | single small (<1024 token) structured response; no output large enough to risk an HTTP timeout |
| tool use / function calling | OPT-OUT | single-shot structured extraction, not an agentic/tool-driven workflow — no tool surface needed |
| extended/adaptive thinking configuration | OPT-OUT | not needed for label extraction; left at Sonnet 5's adaptive default rather than explicitly disabled, to avoid the Opus-5-class disabled-thinking pitfalls (not applicable here, but no reason to opt in either) |
| prompt caching | OPT-OUT | not needed yet — every recognition request carries a unique photo; no large reusable shared prefix exists to cache |
| batch processing (Message Batches API) | OPT-OUT | not needed — real-time, one request per owner action, not a bulk/offline workload |
| refusal fallbacks (`fallbacks` param) | OPT-OUT | not needed — Sonnet 5 has no elevated cyber/bio safety-classifier surface (that's an Opus 5 / Fable 5 concern); bottle label photos are not a refusal-prone content category |
| Files API | OPT-OUT | not needed — D-11 sends the photo inline as base64 JSON; D-05 forbids persisting/uploading it anywhere |
| MCP connector | OPT-OUT | out of this phase's scope — MCP integration is Phase 7 (MCP-01..06) |
| Managed Agents (agents/sessions/environments) | OPT-OUT | this is a single stateless request-response call, not an agent session — no persisted agent config or container workspace is needed |
| Message caching diagnostics / task budgets / compaction | OPT-OUT | none apply to a single-turn, non-agentic request |
