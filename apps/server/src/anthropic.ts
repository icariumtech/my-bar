import Anthropic from '@anthropic-ai/sdk'

// T-06-02: the key is read from process.env server-side only and must never
// be logged or included in a thrown message — only the missing variable's
// NAME is named here, never its value. D-40: neither this function nor
// getAnthropicClient() below runs anything at module-import time — both are
// plain exported functions, so importing this file never throws. This is
// what lets index.test.ts / bottles.test.ts import the module tree without
// ANTHROPIC_API_KEY set in the dev/CI shell.
export function assertAnthropicApiKey(): void {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error(
      'Missing ANTHROPIC_API_KEY environment variable. Set it in .env (see .env.example) before starting the server.',
    )
  }
}

// Module-scoped singleton, resolved lazily on first call — never at
// plugin-registration time (see routes/bottles.ts).
let client: Anthropic | undefined

export function getAnthropicClient(): Anthropic {
  if (!client) {
    assertAnthropicApiKey()
    client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
  }
  return client
}
