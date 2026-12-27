import { defineConfig } from 'vitest/config'

/** For `pnpm --filter @weft/desktop test`. The root config runs the same tests in CI. */
export default defineConfig({
  test: {
    name: 'desktop',
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
    setupFiles: ['src/renderer/src/test/setup.ts'],
    passWithNoTests: true,
  },
})
