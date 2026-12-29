import type {
  CleanupPlan,
  CompleteStepResult,
  HistoryStatus,
  UsagePage,
  Connection,
  ConnectionTarget,
  LiveState,
  SaveWorkflowResult,
  StateSourceKind,
  WorkflowDraft,
  WriteResult,
} from '@weft/shared'
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { STATE_CHANNELS } from '../main/channels'
import type { WeftApi } from './index.d'

/**
 * The only bridge between the renderer and the main process.
 *
 * Nothing here reaches the network or the database. The renderer asks the
 * main process; the main process asks the worker.
 */

/** Listen on a push channel; returns the function that stops listening. */
function listen<T>(channel: string, listener: (value: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, value: T): void => listener(value)
  ipcRenderer.on(channel, handler)
  return () => {
    ipcRenderer.removeListener(channel, handler)
  }
}

const api: WeftApi = {
  history: (id, status, offset) =>
    ipcRenderer.invoke(STATE_CHANNELS.history, id, status, offset) as Promise<UsagePage>,
  login: (value) => ipcRenderer.invoke(STATE_CHANNELS.login, value) as Promise<boolean | null>,
  count: (value) => ipcRenderer.invoke(STATE_CHANNELS.count, value) as Promise<void>,
  connect: (url, key) =>
    ipcRenderer.invoke(STATE_CHANNELS.setup, url, key) as Promise<
      'connected' | 'invalid' | 'locked' | 'pinned'
    >,
  onLive: (listener) => listen(STATE_CHANNELS.live, listener),
  setLanguage: (language) =>
    ipcRenderer.invoke(STATE_CHANNELS.setLanguage, language) as Promise<void>,
  settings: (value, test) =>
    ipcRenderer.invoke(STATE_CHANNELS.settings, value, test) as Promise<boolean>,
  historyRetention: () =>
    ipcRenderer.invoke(STATE_CHANNELS.historyRetention) as Promise<HistoryStatus | null>,
  saveHistoryRetention: (value) =>
    ipcRenderer.invoke(STATE_CHANNELS.historyRetention, value) as Promise<boolean>,
  cleanupHistory: (mode) =>
    ipcRenderer.invoke(STATE_CHANNELS.historyCleanup, mode) as Promise<CleanupPlan | null>,
  ack: (ids) => ipcRenderer.invoke(STATE_CHANNELS.ack, ids) as Promise<boolean>,
  platform: process.platform,
  version: () => ipcRenderer.invoke(STATE_CHANNELS.version) as Promise<string>,
  state: {
    config: () =>
      ipcRenderer.invoke(STATE_CHANNELS.config) as Promise<{ stateSource: StateSourceKind }>,
    get: () => ipcRenderer.invoke(STATE_CHANNELS.getState) as Promise<LiveState | null>,
    getConnection: () => ipcRenderer.invoke(STATE_CHANNELS.getConnection) as Promise<Connection>,
    target: () => ipcRenderer.invoke(STATE_CHANNELS.target) as Promise<ConnectionTarget>,
    onState: (listener) => listen<LiveState>(STATE_CHANNELS.state, listener),
    onConnection: (listener) => listen<Connection>(STATE_CHANNELS.connection, listener),
    completeStep: (stepRunId) =>
      ipcRenderer.invoke(STATE_CHANNELS.completeStep, stepRunId) as Promise<CompleteStepResult>,
    saveWorkflow: (draft: WorkflowDraft) =>
      ipcRenderer.invoke(STATE_CHANNELS.saveWorkflow, draft) as Promise<SaveWorkflowResult>,
    deleteWorkflow: (workflowId: string) =>
      ipcRenderer.invoke(STATE_CHANNELS.deleteWorkflow, workflowId) as Promise<WriteResult>,
    restoreWorkflow: (workflowId: string) =>
      ipcRenderer.invoke(STATE_CHANNELS.restoreWorkflow, workflowId) as Promise<WriteResult>,
  },
}

contextBridge.exposeInMainWorld('weft', api)
