import type {
  CompleteStepResult,
  Connection,
  LiveState,
  MailSettings,
  SaveWorkflowResult,
  StateSourceKind,
  WorkflowDraft,
  WriteFailure,
  WriteResult,
} from '@weft/shared'
import { ipcMain, type BrowserWindow } from 'electron'
import { STATE_CHANNELS } from './channels'

import { connectCloud } from './cloud'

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
  let connection: Connection = { status: 'connecting' }

  function handle<T extends unknown[]>(
    channel: string,
    handler: (event: Electron.IpcMainInvokeEvent, ...args: T) => unknown,
  ): void {
    ipcMain.handle(channel, (event, ...args: T) => {
      const contents = getWindow()?.webContents
      if (!contents || event.sender !== contents || event.senderFrame !== contents.mainFrame)
        throw new Error('Unexpected IPC sender')
      return handler(event, ...args)
    })
  }
  handle(STATE_CHANNELS.config, () => ({ stateSource }))
  handle(STATE_CHANNELS.getState, () => lastState)
  handle(STATE_CHANNELS.getConnection, () => connection)

  const notConnected: WriteFailure = {
    ok: false,
    reason: 'offline',
    message: 'This operation is unavailable. Check your connection and try again.',
  }

  handle(STATE_CHANNELS.completeStep, async (_event, id: string): Promise<CompleteStepResult> => {
    try {
      return (await cloud?.complete(id)) ?? notConnected
    } catch {
      return notConnected
    }
  })
  // KAN-53: replace with POST /workflows or PUT /workflows/:id.
  handle(
    STATE_CHANNELS.saveWorkflow,
    async (_event, _draft: WorkflowDraft): Promise<SaveWorkflowResult> => notConnected,
  )
  // KAN-53: replace with DELETE /workflows/:id and POST /workflows/:id/restore.
  handle(
    STATE_CHANNELS.deleteWorkflow,
    async (_event, _workflowId: string): Promise<WriteResult> => notConnected,
  )
  handle(
    STATE_CHANNELS.restoreWorkflow,
    async (_event, _workflowId: string): Promise<WriteResult> => notConnected,
  )

  const bridge: StateBridge = {
    publishState(state) {
      lastState = state
      getWindow()?.webContents.send(STATE_CHANNELS.state, state)
    },
    publishConnection(next) {
      connection = next
      getWindow()?.webContents.send(STATE_CHANNELS.connection, next)
    },
  }

  const cloud = stateSource === 'cloud' ? connectCloud(bridge) : null
  handle(STATE_CHANNELS.settings, async (_event, value: MailSettings, test: boolean) => {
    try {
      return (await cloud?.settings(value, test)) ?? false
    } catch {
      return false
    }
  })
  handle(STATE_CHANNELS.ack, async (_event, ids: string[]) => {
    try {
      await cloud?.ack(ids)
      return true
    } catch {
      return false
    }
  })
  return bridge
}
