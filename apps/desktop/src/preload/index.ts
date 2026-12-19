import { contextBridge } from 'electron'

/**
 * The only bridge between the renderer and the main process.
 *
 * Nothing here reaches the network or the database. The renderer asks the
 * main process; the main process asks the worker.
 */
const api = {
  /** The platform the app is running on. */
  platform: process.platform,
}

contextBridge.exposeInMainWorld('weft', api)
