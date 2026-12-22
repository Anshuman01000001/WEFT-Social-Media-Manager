import type { CompleteStepResult, Connection, LiveState, StateSourceKind } from '@weft/shared'
import { ipcMain, type BrowserWindow } from 'electron'
import { STATE_CHANNELS } from './channels'

/**
 * The live state's door into the renderer. KAN-53 plugs in here.
 *
 * The renderer never touches the network. It asks through `window.weft.state`
 * (preload), which lands on the handlers below. Everything the screens need
 * is already wired; what is missing is the cloud itself:
 *
 *   1. Poll `GET /state` every 15 s while the window is open, and once on
 *      focus, resume and wake. After each success call `publishState(state)`
 *      and `publishConnection({ status: 'live', lastSyncAt })`. On failure
 *      call `publishConnection({ status: 'offline', lastSyncAt, message })`.
 *   2. Replace `completeStep` below with `POST /step-runs/:id/complete`,
 *      then poll at once so every screen sees the change.
 *
 * Until then it answers "not connected", which is also what the screens show
 * when you start the app with WEFT_STATE_SOURCE=cloud.
 */
export interface StateBridge {
  /** Hand a fresh snapshot to the renderer. Call after every successful GET /state. */
  publishState(state: LiveState): void
  /** Tell the renderer whether the cloud is reachable. */
  publishConnection(connection: Connection): void
}

export function registerStateBridge(
  getWindow: () => BrowserWindow | null,
  stateSource: StateSourceKind,
): StateBridge {
  let lastState: LiveState | null = null
  let connection: Connection = {
    status: 'offline',
    lastSyncAt: null,
    message: 'Cloud sync is not built yet (KAN-53).',
  }

  ipcMain.handle(STATE_CHANNELS.config, () => ({ stateSource }))
  ipcMain.handle(STATE_CHANNELS.getState, () => lastState)
  ipcMain.handle(STATE_CHANNELS.getConnection, () => connection)

  // KAN-53: replace with POST /step-runs/:id/complete.
  ipcMain.handle(
    STATE_CHANNELS.completeStep,
    async (_event, _stepRunId: string): Promise<CompleteStepResult> => ({
      ok: false,
      reason: 'offline',
      message: "The app isn't connected to the cloud yet",
    }),
  )

  return {
    publishState(state) {
      lastState = state
      getWindow()?.webContents.send(STATE_CHANNELS.state, state)
    },
    publishConnection(next) {
      connection = next
      getWindow()?.webContents.send(STATE_CHANNELS.connection, next)
    },
  }
}
