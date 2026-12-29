/**
 * Types for the preload bridge.
 *
 * This file has no runtime code. It tells the renderer what
 * `window.weft` looks like, matching the `contextBridge.exposeInMainWorld`
 * call in `index.ts`.
 */
import type {
  CompleteStepResult,
  Connection,
  ConnectionTarget,
  LiveState,
  SaveWorkflowResult,
  StateSourceKind,
  WorkflowDraft,
  WriteResult,
} from '@weft/shared'
import type { Language } from '../main/text'

/** The live state, through the main process (see main/stateBridge.ts). */
export interface WeftStateApi {
  /** Which source the app was started with. */
  config(): Promise<{ stateSource: StateSourceKind }>
  /** The last snapshot the main process has, or null before the first sync. */
  get(): Promise<LiveState | null>
  getConnection(): Promise<Connection>
  /** Which Worker the app is talking to, and whether the environment pinned it. */
  target(): Promise<ConnectionTarget>
  /** Called with every fresh snapshot. Returns the function that stops listening. */
  onState(listener: (state: LiveState) => void): () => void
  /** Called whenever the connection changes. Returns the function that stops listening. */
  onConnection(listener: (connection: Connection) => void): () => void
  /** Complete a step run. The cloud stamps the time; there is no undo. */
  completeStep(stepRunId: string): Promise<CompleteStepResult>
  /** Save a new workflow or an edit. */
  saveWorkflow(draft: WorkflowDraft): Promise<SaveWorkflowResult>
  /** Archive a workflow. */
  deleteWorkflow(workflowId: string): Promise<WriteResult>
  /** Undo a delete. */
  restoreWorkflow(workflowId: string): Promise<WriteResult>
}

export interface WeftApi {
  history?(id: string, status: string, offset: number): Promise<import('@weft/shared').UsagePage>
  connect?(url: string, key: string): Promise<'connected' | 'invalid' | 'locked' | 'pinned'>
  login?(value?: boolean): Promise<boolean | null>
  count?(value: number): Promise<void>
  onLive?(listener: (runId?: string) => void): () => void
  /** Tell the main process which language the tray and notifications should use. */
  setLanguage?(language: Language): Promise<void>
  settings?(value: import('@weft/shared').MailSettings, test: boolean): Promise<boolean>
  /** The history budget and its retention settings (KAN-68, KAN-69). */
  historyRetention?(): Promise<import('@weft/shared').HistoryStatus | null>
  /** Save the retention settings. Answers false when the Worker refused it. */
  saveHistoryRetention?(value: import('@weft/shared').HistoryRetention): Promise<boolean>
  /** What a cleanup pass would remove, or what running one removed. */
  cleanupHistory?(mode: 'preview' | 'run'): Promise<import('@weft/shared').CleanupPlan | null>
  ack?(ids: string[]): Promise<boolean>
  /** The platform the app is running on. */
  platform: string
  /** The version of the app that is running. */
  version?(): Promise<string>
  state: WeftStateApi
}

declare global {
  interface Window {
    /** Present inside Electron; undefined in tests and a plain browser. */
    weft?: WeftApi
  }
}
