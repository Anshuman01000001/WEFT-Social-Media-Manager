import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    name: 'desktop',
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // The renderer has no tests yet. It will need a DOM environment - see
    // the note in the root vitest.config.ts.
    passWithNoTests: true,
  },
})
