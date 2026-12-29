/**
 * The IPC channel names between the main process and the renderer, for the
 * live state. Used by the main process (`stateBridge.ts`) and the preload
 * script, never typed out by hand anywhere else.
 */
export const STATE_CHANNELS = {
  login: 'weft:login',
  count: 'weft:count',
  setup: 'weft:connect',
  history: 'weft:history',
  live: 'weft:live',
  settings: 'weft:settings',
  ack: 'weft:ack',
  /** invoke() -> HistoryStatus; invoke(value) -> save the retention settings */
  historyRetention: 'weft:history:retention',
  /** invoke('preview' | 'run') -> the cleanup plan, or the result of running it */
  historyCleanup: 'weft:history:cleanup',
  /** invoke() -> string: the version of the app that is running */
  version: 'weft:version',
  /** invoke() -> { stateSource: 'sample' | 'cloud' } */
  config: 'weft:config',
  /** invoke() -> LiveState | null: the last snapshot the main process has */
  getState: 'weft:state:get',
  /** invoke() -> Connection */
  getConnection: 'weft:connection:get',
  /** invoke() -> ConnectionTarget: which Worker, and whether it is pinned */
  target: 'weft:connection:target',
  /** invoke(Language): the language the main process should speak */
  setLanguage: 'weft:language',
  /** main -> renderer push: LiveState, after every successful GET /state */
  state: 'weft:state',
  /** main -> renderer push: Connection, whenever it changes */
  connection: 'weft:connection',
  /** invoke(stepRunId) -> CompleteStepResult */
  completeStep: 'weft:step:complete',
  /** invoke(WorkflowDraft) -> SaveWorkflowResult */
  saveWorkflow: 'weft:workflow:save',
  /** invoke(workflowId) -> WriteResult: archive */
  deleteWorkflow: 'weft:workflow:delete',
  /** invoke(workflowId) -> WriteResult: undo a delete */
  restoreWorkflow: 'weft:workflow:restore',
} as const
