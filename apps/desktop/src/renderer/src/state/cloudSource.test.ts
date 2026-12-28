import type { CompleteStepResult, Connection, LiveState, WriteFailure } from '@weft/shared'
import { describe, expect, it, vi } from 'vitest'
import type { WeftStateApi } from '../../../preload/index.d'
import { createCloudSource } from './cloudSource'

const snapshot = { generatedAt: 1 } as LiveState
const live: Connection = { status: 'live', lastSyncAt: 1 }
const offline: WriteFailure = { ok: false, reason: 'offline', message: 'not connected' }

/** A stand-in for window.weft.state that tests can push through. */
function fakeBridge(initial: LiveState | null) {
  const stateListeners = new Set<(s: LiveState) => void>()
  const connectionListeners = new Set<(c: Connection) => void>()
  const bridge: WeftStateApi = {
    config: async () => ({ stateSource: 'cloud' }),
    get: async () => initial,
    getConnection: async () => live,
    target: async () => ({ origin: null, pinned: false }),
    onState: (fn) => {
      stateListeners.add(fn)
      return () => stateListeners.delete(fn)
    },
    onConnection: (fn) => {
      connectionListeners.add(fn)
      return () => connectionListeners.delete(fn)
    },
    completeStep: vi.fn(async (): Promise<CompleteStepResult> => ({
      ok: false,
      reason: 'offline',
      message: 'not connected',
    })),
    saveWorkflow: vi.fn(async () => offline),
    deleteWorkflow: vi.fn(async () => offline),
    restoreWorkflow: vi.fn(async () => offline),
  }
  return {
    bridge,
    push: (s: LiveState) => stateListeners.forEach((fn) => fn(s)),
    pushConnection: (c: Connection) => connectionListeners.forEach((fn) => fn(c)),
    listenerCount: () => stateListeners.size + connectionListeners.size,
  }
}

describe('the cloud source (the main process, through the preload bridge)', () => {
  it('starts from the last snapshot and connection the main process has', async () => {
    const { bridge } = fakeBridge(snapshot)
    const onState = vi.fn()
    const onConnection = vi.fn()
    createCloudSource(bridge).subscribe({ onState, onConnection })
    await vi.waitFor(() => expect(onState).toHaveBeenCalledWith(snapshot))
    expect(onConnection).toHaveBeenCalledWith(live)
  })

  it('sends nothing before the first sync', async () => {
    const { bridge } = fakeBridge(null)
    const onState = vi.fn()
    const onConnection = vi.fn()
    createCloudSource(bridge).subscribe({ onState, onConnection })
    await vi.waitFor(() => expect(onConnection).toHaveBeenCalled())
    expect(onState).not.toHaveBeenCalled()
  })

  it('passes on every pushed snapshot and connection change', () => {
    const fake = fakeBridge(null)
    const onState = vi.fn()
    const onConnection = vi.fn()
    createCloudSource(fake.bridge).subscribe({ onState, onConnection })
    fake.push(snapshot)
    const offline: Connection = { status: 'offline', lastSyncAt: 1, message: 'down' }
    fake.pushConnection(offline)
    expect(onState).toHaveBeenCalledWith(snapshot)
    expect(onConnection).toHaveBeenCalledWith(offline)
  })

  it('forwards a completion and returns the answer as is', async () => {
    const { bridge } = fakeBridge(null)
    const result = await createCloudSource(bridge).completeStep('sr-1')
    expect(bridge.completeStep).toHaveBeenCalledWith('sr-1')
    expect(result).toEqual({ ok: false, reason: 'offline', message: 'not connected' })
  })

  it('stops listening on unsubscribe', () => {
    const fake = fakeBridge(null)
    const stop = createCloudSource(fake.bridge).subscribe({
      onState: vi.fn(),
      onConnection: vi.fn(),
    })
    expect(fake.listenerCount()).toBe(2)
    stop()
    expect(fake.listenerCount()).toBe(0)
  })
})

it('reports IPC startup failures without exposing error details', async () => {
  const { bridge } = fakeBridge(null)
  bridge.get = async () => {
    throw new Error('private error')
  }
  const onConnection = vi.fn()
  createCloudSource(bridge).subscribe({ onState: vi.fn(), onConnection })
  await vi.waitFor(() =>
    expect(onConnection).toHaveBeenLastCalledWith({
      status: 'offline',
      lastSyncAt: null,
      message: 'Could not load workflow data. Reopen WEFT to retry.',
    }),
  )
})
