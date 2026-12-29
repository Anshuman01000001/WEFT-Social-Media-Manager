import type { CompleteStepResult, LiveState } from '@weft/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { completeStep, connectSource, resetLiveStore, useLiveStore } from './liveStore'
import type { StateSource } from './source'

beforeEach(() => resetLiveStore())

function sourceAnswering(result: CompleteStepResult | Error): StateSource {
  return {
    kind: 'sample',
    subscribe: ({ onState, onConnection }) => {
      onState({ generatedAt: 7 } as LiveState)
      onConnection({ status: 'live', lastSyncAt: 7 })
      return () => {}
    },
    completeStep: async () => {
      if (result instanceof Error) throw result
      return result
    },
    saveWorkflow: async () => ({ ok: false, reason: 'error', message: 'not used here' }),
    deleteWorkflow: async () => ({ ok: false, reason: 'error', message: 'not used here' }),
    restoreWorkflow: async () => ({ ok: false, reason: 'error', message: 'not used here' }),
  }
}

describe('the live store', () => {
  it('starts with no data, connecting', () => {
    expect(useLiveStore.getState().state).toBeNull()
    expect(useLiveStore.getState().connection).toEqual({ status: 'connecting' })
  })

  it('takes snapshots and connection changes from the source', () => {
    connectSource(sourceAnswering({ ok: false, reason: 'error', message: '' }))
    expect(useLiveStore.getState().state?.generatedAt).toBe(7)
    expect(useLiveStore.getState().connection).toEqual({ status: 'live', lastSyncAt: 7 })
  })

  it('passes a completion to the source', async () => {
    const answer: CompleteStepResult = { ok: false, reason: 'rejected', message: 'run ended' }
    connectSource(sourceAnswering(answer))
    expect(await completeStep('sr-1')).toEqual(answer)
  })

  it('turns a crash in the source into a plain error result', async () => {
    connectSource(sourceAnswering(new Error('boom')))
    expect(await completeStep('sr-1')).toEqual({ ok: false, reason: 'error', message: 'boom' })
  })

  it('says so when no source is connected', async () => {
    expect(await completeStep('sr-1')).toMatchObject({ ok: false, reason: 'error' })
  })
})

it('rejects writes to an offline cached snapshot without queuing or sending them', async () => {
  const source = sourceAnswering(new Error('write sent'))
  connectSource(source)
  useLiveStore.setState({ connection: { status: 'offline', lastSyncAt: 7, reason: 'sync-failed' } })
  expect(await completeStep('sr-1')).toMatchObject({ ok: false, reason: 'offline' })
})
