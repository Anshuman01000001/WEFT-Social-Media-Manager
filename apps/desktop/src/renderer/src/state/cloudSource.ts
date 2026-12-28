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
      let receivedState = false
      let receivedConnection = false
      const stopState = bridge.onState((state) => {
        receivedState = true
        if (active) onState(state)
      })
      const stopConnection = bridge.onConnection((c) => {
        receivedConnection = true
        if (active) onConnection(c)
      })
      // A push can overtake the initial IPC request.
      void Promise.all([bridge.get(), bridge.getConnection()])
        .then(([state, connection]) => {
          if (!active) return
          if (!receivedState && state) onState(state)
          if (!receivedConnection) onConnection(connection)
        })
        .catch(() => {
          if (active && !receivedConnection)
            onConnection({
              status: 'offline',
              lastSyncAt: null,
              message: 'Could not load workflow data. Reopen WEFT to retry.',
            })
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
