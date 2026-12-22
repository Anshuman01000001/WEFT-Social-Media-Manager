import type { WeftStateApi } from '../../../preload/index.d'
import type { StateSource } from './source'

/**
 * The real data: the worker, through the main process and the preload
 * bridge (`window.weft.state`). The main process does the polling and the
 * HTTP calls (KAN-53, see main/stateBridge.ts); this only listens.
 */
export function createCloudSource(bridge: WeftStateApi): StateSource {
  return {
    kind: 'cloud',
    subscribe({ onState, onConnection }) {
      let active = true
      const stopState = bridge.onState((state) => active && onState(state))
      const stopConnection = bridge.onConnection((c) => active && onConnection(c))

      // What the main process already has, in case a sync landed before we listened.
      void bridge.get().then((state) => {
        if (active && state) onState(state)
      })
      void bridge.getConnection().then((connection) => {
        if (active) onConnection(connection)
      })

      return () => {
        active = false
        stopState()
        stopConnection()
      }
    },
    completeStep: (stepRunId) => bridge.completeStep(stepRunId),
    saveWorkflow: (draft) => bridge.saveWorkflow(draft),
    deleteWorkflow: (workflowId) => bridge.deleteWorkflow(workflowId),
    restoreWorkflow: (workflowId) => bridge.restoreWorkflow(workflowId),
  }
}
