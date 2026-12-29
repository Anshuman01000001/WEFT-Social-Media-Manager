import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import type { LiveState, WriteFailure } from '@weft/shared'
import { History } from './History'
import { connectSource, resetLiveStore, useLiveStore } from '../state/liveStore'
import { createSampleSource } from '../state/sampleSource'
import { useTimeFormat } from '../app/timeFormat'

/**
 * What the user sees when the Worker refuses something.
 *
 * The Worker answers in English, because it does not know the user's
 * language. The app does, so the app says it in words. These tests cover
 * that the English sentence never reaches a Portuguese screen.
 */

afterEach(() => {
  resetLiveStore()
  useTimeFormat.setState({ language: 'en', theme: 'system' })
})

/** The sample state, with one workflow moved to the archived list. */
async function archivedState(): Promise<LiveState> {
  const stop = connectSource(createSampleSource({ latencyMs: 0 }))
  await vi.waitFor(() => expect(useLiveStore.getState().state).not.toBeNull())
  const state = useLiveStore.getState().state!
  stop()
  const archived = state.workflows[0]
  if (!archived) throw Error('the sample has no workflows')
  return {
    ...state,
    workflows: state.workflows.filter((w) => w.id !== archived.id),
    archived: [...(state.archived ?? []), { id: archived.id, name: archived.name }],
  }
}

/** A live source whose every write is refused, the way the Worker refuses one. */
function refusingSource(state: LiveState, refused: WriteFailure) {
  return connectSource({
    kind: 'cloud',
    subscribe(listener) {
      listener.onState(state)
      listener.onConnection({ status: 'live', lastSyncAt: 1 })
      return () => {}
    },
    completeStep: async () => refused,
    saveWorkflow: async () => refused,
    deleteWorkflow: async () => refused,
    restoreWorkflow: async () => refused,
  })
}

it('shows the reason in Portuguese, not the Worker’s English sentence', async () => {
  const english = 'Workflow changed or unavailable. Refresh and try again.'
  const refused: WriteFailure = {
    ok: false,
    reason: 'rejected',
    code: 'workflow-conflict',
    message: english,
  }
  const state = await archivedState()
  refusingSource(state, refused)
  useTimeFormat.setState({ language: 'pt', theme: 'system' })
  render(<History />)

  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Estrutura dos fluxos' }))
  await user.click(await screen.findByRole('button', { name: 'Restaurar fluxo' }))

  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent(/não está mais disponível/i)
  expect(alert).not.toHaveTextContent(english)
})
