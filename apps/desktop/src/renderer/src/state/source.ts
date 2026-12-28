import type { MailSettings } from '@weft/shared'
import type {
  CompleteStepResult,
  Connection,
  LiveState,
  SaveWorkflowResult,
  StateSourceKind,
  WorkflowDraft,
  WriteResult,
} from '@weft/shared'

/**
 * Where the screens get their data. One interface, two implementations:
 *
 *   sampleSource  sample runs made up in the renderer (development, QA)
 *   cloudSource   the worker, through the main process (KAN-53)
 *
 * Which one is used is decided once at start-up (WEFT_STATE_SOURCE). The
 * screens never know the difference.
 */
export interface StateSource {
  readonly kind: StateSourceKind
  updateSettings?(value: MailSettings): void
  /**
   * Start receiving snapshots and connection changes. A source sends what it
   * already has straight away. Returns the function that stops it.
   */
  subscribe(listener: StateListener): () => void
  /** Complete a step run. Never throws for an expected failure: it answers `ok: false`. */
  completeStep(stepRunId: string): Promise<CompleteStepResult>
  /** Save a new workflow (draft id null) or an edit. Checked again on the other side. */
  saveWorkflow(draft: WorkflowDraft): Promise<SaveWorkflowResult>
  /** Delete a workflow: archives it (history kept, never starts again). */
  deleteWorkflow(workflowId: string): Promise<WriteResult>
  /** Undo a delete. */
  restoreWorkflow(workflowId: string): Promise<WriteResult>
}

export interface StateListener {
  onState(state: LiveState): void
  onConnection(connection: Connection): void
}
