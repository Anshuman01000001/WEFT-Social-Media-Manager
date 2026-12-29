import { setCount, refreshTray } from './tray'
import { setLanguage, type Language } from './text'
import type {
  CompleteStepResult,
  Connection,
  HistoryRetention,
  LiveState,
  MailSettings,
  SaveWorkflowResult,
  StateSourceKind,
  WorkflowDraft,
  WriteFailure,
  WriteResult,
} from '@weft/shared'
import { app, ipcMain, type BrowserWindow } from 'electron'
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
  showLive: (runId?: string) => void,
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
  handle(STATE_CHANNELS.count, (_event, count: number) => {
    if (stateSource === 'sample') setCount(count)
  })
  handle(STATE_CHANNELS.login, (_event, value?: boolean) => {
    if (!app.isPackaged || !['darwin', 'win32'].includes(process.platform)) return null
    if (typeof value === 'boolean') app.setLoginItemSettings({ openAtLogin: value })
    return app.getLoginItemSettings().openAtLogin
  })
  handle(STATE_CHANNELS.history, (_event, id: string, status: string, offset: number) =>
    cloud?.history(id, status, offset),
  )
  handle(STATE_CHANNELS.config, () => ({ stateSource }))
  // Which build this is, so a user can tell when they report a problem.
  handle(STATE_CHANNELS.version, () => app.getVersion())
  handle(STATE_CHANNELS.getState, () => lastState)
  handle(STATE_CHANNELS.getConnection, () => connection)
  handle(STATE_CHANNELS.target, () => cloud?.target() ?? { origin: null, pinned: false })
  handle(STATE_CHANNELS.setLanguage, (_event, language: Language) => {
    setLanguage(language)
    refreshTray()
  })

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
  handle(
    STATE_CHANNELS.saveWorkflow,
    async (_event, draft: WorkflowDraft): Promise<SaveWorkflowResult> => {
      try {
        return (await cloud?.save(draft)) ?? notConnected
      } catch {
        return notConnected
      }
    },
  )
  for (const channel of [STATE_CHANNELS.deleteWorkflow, STATE_CHANNELS.restoreWorkflow]) {
    handle(channel, async (_event, id: string): Promise<WriteResult> => {
      try {
        return (
          (await cloud?.archive(id, channel === STATE_CHANNELS.restoreWorkflow)) ?? notConnected
        )
      } catch {
        return notConnected
      }
    })
  }
  handle(STATE_CHANNELS.historyRetention, async (_event, value?: HistoryRetention) => {
    try {
      if (!value) return (await cloud?.historyStatus()) ?? null
      return (await cloud?.saveHistoryRetention(value)) ?? false
    } catch {
      return null
    }
  })
  handle(STATE_CHANNELS.historyCleanup, async (_event, mode: 'preview' | 'run') => {
    try {
      return (await cloud?.cleanupHistory(mode)) ?? null
    } catch {
      return null
    }
  })
  handle(STATE_CHANNELS.setup, async (_event, url: string, key: string) => {
    try {
      return (await cloud?.setup(url, key)) ?? 'invalid'
    } catch {
      return 'invalid'
    }
  })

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

  const cloud = stateSource === 'cloud' ? connectCloud(bridge, showLive) : null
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
