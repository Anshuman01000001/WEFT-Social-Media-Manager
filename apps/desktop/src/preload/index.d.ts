/**
 * Types for the preload bridge.
 *
 * This file has no runtime code. It tells the renderer what
 * `window.weft` looks like, matching the `contextBridge.exposeInMainWorld`
 * call in `index.ts`.
 */
export interface WeftApi {
  /** The platform the app is running on. */
  platform: string
}

declare global {
  interface Window {
    weft: WeftApi
  }
}
