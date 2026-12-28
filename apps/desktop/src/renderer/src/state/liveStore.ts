import type {
  CompleteStepResult,
  Connection,
  LiveState,
  SaveWorkflowResult,
  WorkflowDraft,
  WriteFailure,
  WriteResult,
} from '@weft/shared'
import { create } from 'zustand'
import type { StateSource } from './source'

interface LiveStoreState {
  /** The latest snapshot. Null until the first one arrives. */
  state: LiveState | null
  connection: Connection
  source: StateSource | null
}

const INITIAL: LiveStoreState = {
  state: null,
  connection: { status: 'connecting' },
  source: null,
}

/** The renderer's read model: what the screens draw from. It holds; it never decides. */
export const useLiveStore = create<LiveStoreState>()(() => INITIAL)

/** Feed the store from a source. Returns the function that disconnects it. */
export function connectSource(source: StateSource): () => void {
  useLiveStore.setState({ source })
  return source.subscribe({
    onState: (state) => useLiveStore.setState({ state }),
    onConnection: (connection) => useLiveStore.setState({ connection }),
  })
}

/** Run a write on whichever source is connected. Always answers; never throws. */
async function write<T>(
  run: (source: StateSource) => Promise<T | WriteFailure>,
): Promise<T | WriteFailure> {
  const { source, connection } = useLiveStore.getState()
  if (connection.status === 'offline')
    return { ok: false, reason: 'offline', message: 'Reconnect before saving.' }
  if (!source) return { ok: false, reason: 'error', message: 'No data source is connected' }
  try {
    return await run(source)
  } catch (error) {
    return {
      ok: false,
      reason: 'error',
      message: error instanceof Error ? error.message : String(error),
    }
  }
}

/** Complete a step through whichever source is connected. Always answers; never throws. */
export function completeStep(stepRunId: string): Promise<CompleteStepResult> {
  return write((source) => source.completeStep(stepRunId))
}

/** Save a new workflow or an edit. Always answers; never throws. */
export function saveWorkflow(draft: WorkflowDraft): Promise<SaveWorkflowResult> {
  return write((source) => source.saveWorkflow(draft))
}

/** Delete (archive) a workflow. Always answers; never throws. */
export function deleteWorkflow(workflowId: string): Promise<WriteResult> {
  return write((source) => source.deleteWorkflow(workflowId))
}

/** Undo a delete. Always answers; never throws. */
export function restoreWorkflow(workflowId: string): Promise<WriteResult> {
  return write((source) => source.restoreWorkflow(workflowId))
}

/** Back to empty. For tests. */
export function resetLiveStore(): void {
  useLiveStore.setState(INITIAL, true)
}
