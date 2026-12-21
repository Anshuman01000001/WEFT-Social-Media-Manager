import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'

/**
 * electron-vite builds three things: the main process, the preload script
 * and the renderer.
 *
 * `@weft/engine` is excluded from externalisation on purpose. It ships
 * TypeScript source, so it has to be bundled rather than `require`d at
 * runtime.
 */
export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin({ exclude: ['@weft/engine'] })],
  },
  preload: {
    plugins: [externalizeDepsPlugin({ exclude: ['@weft/engine'] })],
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src'),
      },
    },
    plugins: [react(), tailwindcss()],
  },
})
