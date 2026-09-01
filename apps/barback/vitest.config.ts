import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    // Two different tests in AddEditRecipeView.test.tsx have each hit
    // vitest's 5000ms default under GitHub Actions' `pnpm -r test` load
    // (server + 3 frontend suites running concurrently on a shared
    // runner) while passing in well under 1s locally — including a test
    // that is just a render plus two synchronous assertions, confirming
    // this is CI resource contention, not a specific slow test. A
    // per-test timeout bump is whack-a-mole; raise the whole suite's
    // default instead.
    testTimeout: 15000,
  },
})
