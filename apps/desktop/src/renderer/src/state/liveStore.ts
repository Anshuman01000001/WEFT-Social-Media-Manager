import type { CompleteStepResult, Connection, LiveState } from '@weft/shared'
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

/** Complete a step through whichever source is connected. Always answers; never throws. */
export async function completeStep(stepRunId: string): Promise<CompleteStepResult> {
  const { source } = useLiveStore.getState()
  if (!source) return { ok: false, reason: 'error', message: 'No data source is connected' }
  try {
    return await source.completeStep(stepRunId)
  } catch (error) {
    return {
      ok: false,
      reason: 'error',
      message: error instanceof Error ? error.message : String(error),
    }
  }
}

/** Back to empty. For tests. */
export function resetLiveStore(): void {
  useLiveStore.setState(INITIAL, true)
}
