// apps/server/scripts/eval-bottle-lookup.ts
//
// Manual, live-API evaluation harness for extractBottleViaVisionAndWeb()
// (Plan 08-01). NOT run in CI (08-AI-SPEC.md Section 5 "Eval Tooling") —
// costs real money against the live Anthropic API and is non-deterministic
// (real web search results). Run by hand before a release, or whenever
// buildExtractionPrompt() or the reconciliation logic in
// apps/server/src/routes/bottles.ts changes.
//
// Usage: pnpm --filter server eval:bottles
// Requires ANTHROPIC_API_KEY set (see apps/server/.env.example) and a
// filled-in scripts/fixtures/bottle-eval-set.json (see
// scripts/fixtures/README.md — the committed fixture is a placeholder
// scaffold, not real eval data, and the referenced photos are not
// committed to the repo).
import { readFileSync } from 'node:fs'
import { getAnthropicClient } from '../src/anthropic.js'
import { extractBottleViaVisionAndWeb, type AnthropicVisionClient } from '../src/routes/bottles.js'

export interface EvalCase {
  id: string
  // Local JPEG path, relative to apps/server/ (this script's cwd when
  // invoked via `pnpm --filter server eval:bottles`) — base64-encoded at
  // run time, matching how the /recognize route receives a photo.
  photoPath: string
  expected: { name: string; category: string; abv?: string; volume?: string }
  // false only for deliberate "discontinued/no-hit" cases (08-AI-SPEC.md
  // Section 5's Reference Dataset composition) — every other case expects
  // a web result to be found.
  expectWebResult: boolean
}

interface EvalResultRow {
  id: string
  nameMatch: boolean
  categoryMatch: boolean
  webSearchPerformed: boolean
  webSearchExpectedButMissing: boolean
  webSearchError: string | undefined
  confidence: number
}

async function runEval(): Promise<void> {
  const cases = JSON.parse(
    readFileSync('scripts/fixtures/bottle-eval-set.json', 'utf-8'),
  ) as EvalCase[]

  // Cast mirrors bottles.ts's own AnthropicVisionClient cast (Plan 08-01
  // deviation 2): the real SDK's generic, overloaded create() signature
  // can't be statically reconciled with this narrower, test-injectable
  // interface, even though it returns parsed_output at runtime when
  // output_config is set. bottles.ts casts from a union type that already
  // includes AnthropicVisionClient, so TS accepts a direct cast there;
  // here getAnthropicClient() returns the concrete Anthropic type with no
  // such union, so the cast must go through `unknown` first.
  const client = getAnthropicClient() as unknown as AnthropicVisionClient

  const results: EvalResultRow[] = []

  // Cases run one at a time, in order — not batched concurrently — per
  // 08-AI-SPEC.md Section 4b's explicit sequential-processing guidance so
  // this script never bursts the live Anthropic API with overlapping
  // vision + web-search calls.
  for (const evalCase of cases) {
    const photoBase64 = readFileSync(evalCase.photoPath).toString('base64')
    const { extracted, adjustedConfidence, webSearchPerformed, webSearchError, webResultsFound } =
      await extractBottleViaVisionAndWeb(client, photoBase64, [])

    results.push({
      id: evalCase.id,
      nameMatch: extracted.name.toLowerCase().includes(evalCase.expected.name.toLowerCase()),
      categoryMatch:
        extracted.category.toLowerCase() === evalCase.expected.category.toLowerCase(),
      webSearchPerformed,
      webSearchExpectedButMissing: evalCase.expectWebResult && !webResultsFound,
      webSearchError,
      confidence: adjustedConfidence,
    })
  }

  // Owner reviews by eye against the physical bottle — per-field value
  // accuracy is a "Human" measurement (08-AI-SPEC.md Section 5's own
  // rubric), so this script reports, it never auto-scores pass/fail.
  console.table(results)
}

await runEval()
