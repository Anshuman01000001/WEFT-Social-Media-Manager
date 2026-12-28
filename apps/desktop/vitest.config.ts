import { defineConfig } from 'vitest/config'

/**
 * For `pnpm --filter @weft/desktop test`. The root config runs the same tests in CI.
 *
 * Two environments, like the root config: the main process runs in Node - it
 * opens `node:sqlite`, which jsdom cannot bundle - and the renderer runs in
 * jsdom with the DOM matchers and the browser stubs it needs.
 */
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'main',
          include: ['src/main/**/*.test.ts'],
          environment: 'node',
          passWithNoTests: true,
        },
      },
      {
        test: {
          name: 'renderer',
          include: ['src/renderer/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          setupFiles: ['src/renderer/src/test/setup.ts'],
          passWithNoTests: true,
        },
      },
    ],
  },
})
