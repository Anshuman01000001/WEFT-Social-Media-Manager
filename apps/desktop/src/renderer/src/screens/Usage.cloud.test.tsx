import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import type { UsagePage } from '@weft/shared'
import { Usage } from './Usage'
import { connectSource, resetLiveStore, useLiveStore } from '../state/liveStore'
import { createSampleSource } from '../state/sampleSource'

/**
 * The run timeline in cloud mode.
 *
 * The sample source makes the runs up in the renderer. The cloud source asks
 * the Worker, through the main process, for the history of one workflow. These
 * tests cover the second path: the query the app makes, and what it draws
 * from the answer.
 */

afterEach(() => resetLiveStore())

const page: UsagePage = {
  stats: { total: 1, passed: 1, failed: 0, average: 60000 },
  runs: [
    {
      workflowId: 'w1',
      startedAt: 1000,
      endedAt: 2000,
      scheduledStartAt: 500,
      status: 'completed',
      duration: 120000,
      sequence: 1,
    },
  ],
  more: false,
}

/** A source that answers like the cloud: the run history comes from the Worker. */
function cloudSource() {
  const sample = createSampleSource({ latencyMs: 0 })
  return connectSource({ ...sample, kind: 'cloud' })
}

async function openTimeline(history: ReturnType<typeof vi.fn>) {
  const before = window.weft
  window.weft = { history } as unknown as Window['weft']
  try {
    const stop = cloudSource()
    await vi.waitFor(() => expect(useLiveStore.getState().state).not.toBeNull())
    const state = useLiveStore.getState().state!
    render(<Usage state={state} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Newsletter' }))
    return stop
  } finally {
    window.weft = before
  }
}

it('asks the Worker for the history of the workflow that was opened', async () => {
  const history = vi.fn().mockResolvedValue(page)
  const stop = await openTimeline(history)
  expect(history).toHaveBeenCalledWith(expect.any(String), 'all', 0)
  stop()
})

it('draws the runs the Worker answered with', async () => {
  const history = vi.fn().mockResolvedValue(page)
  const stop = await openTimeline(history)
  expect(await screen.findByText(/Newsletter #1/)).toBeInTheDocument()
  stop()
})
