import {
  ManualClock,
  MINUTE_MS,
  type CompleteStepResult,
  type Connection,
  type LiveState,
} from '@weft/shared'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { createSampleSource } from '../../state/sampleSource'
import { LiveWorkflowsView } from './LiveWorkflows'

const T0 = 1_766_000_000_000
const live: Connection = { status: 'live', lastSyncAt: T0 }

/** The sample world at T0 (see sampleSource.ts for what is in it). */
function sampleState(): LiveState {
  let state: LiveState | null = null
  createSampleSource({ clock: ManualClock.at(T0), latencyMs: 0 }).subscribe({
    onState: (s) => (state = s),
    onConnection: () => {},
  })
  return state as unknown as LiveState
}

function setup(
  options: {
    state?: LiveState | null
    connection?: Connection
    now?: number
    answer?: CompleteStepResult
  } = {},
) {
  const user = userEvent.setup({ pointerEventsCheck: 0 })
  const state = options.state === undefined ? sampleState() : options.state
  const onComplete = vi.fn(
    async (id: string): Promise<CompleteStepResult> =>
      options.answer ?? {
        ok: true,
        stepRun: {
          ...(state?.stepRuns.find((sr) => sr.id === id) as LiveState['stepRuns'][number]),
          completedAt: options.now ?? T0,
          status: 'completed',
        },
      },
  )
  render(
    <LiveWorkflowsView
      state={state}
      connection={options.connection ?? live}
      now={options.now ?? T0}
      onComplete={onComplete}
    />,
  )
  return { user, onComplete }
}

const row = (name: string) => screen.getByRole('listitem', { name })

describe('the Live workflows screen', () => {
  it('lists the open runs, nearest deadline first', () => {
    setup()
    const names = within(screen.getByRole('list', { name: 'Open runs' }))
      .getAllByRole('listitem')
      .map((li) => li.getAttribute('aria-label'))
    expect(names).toEqual(['Newsletter', 'Restock post', 'Post a reel', 'Weekly lookbook'])
  })

  it('shows the current step, its place in the run, and a ring with the time left', () => {
    setup()
    const reel = row('Post a reel')
    expect(within(reel).getByText('Edit')).toBeInTheDocument()
    expect(within(reel).getByText('(2/4)')).toBeInTheDocument()
    const ring = within(reel).getByRole('timer')
    expect(ring).toHaveTextContent('2m')
    expect(ring).toHaveAttribute('data-cue', 'early')
  })

  it('colours the ring amber in the last 30% of a step', () => {
    setup()
    expect(within(row('Restock post')).getByRole('timer')).toHaveAttribute('data-cue', 'on_time')
  })

  it('marks each run with its workflow colour', () => {
    setup()
    expect(row('Post a reel')).toHaveAttribute('data-color', '#e11d48')
  })

  it('shows banked minutes', () => {
    setup()
    expect(within(row('Restock post')).getByText('+2 min banked')).toBeInTheDocument()
  })

  it('asks before completing, and does nothing on Cancel', async () => {
    const { user, onComplete } = setup()
    await user.click(within(row('Post a reel')).getByRole('button', { name: 'Done' }))

    const dialog = screen.getByRole('alertdialog')
    expect(within(dialog).getByText('Mark “Edit” as done?')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(onComplete).not.toHaveBeenCalled()
  })

  it('completes on confirm and says how it went', async () => {
    const { user, onComplete } = setup()
    await user.click(within(row('Post a reel')).getByRole('button', { name: 'Done' }))
    await user.click(screen.getByRole('button', { name: 'Mark done' }))

    expect(onComplete).toHaveBeenCalledWith('run-wf-reel-step-2')
    // Edit: 3-minute step due 2.5 min after T0, done at T0 -> early, 2 min banked.
    expect(await screen.findByRole('status')).toHaveTextContent('Edit done early · +2 min banked')
  })

  it('opens a popover from an overdue chip to complete that step late', async () => {
    const { user, onComplete } = setup()
    await user.click(within(row('Post a reel')).getByRole('button', { name: 'Step 1 overdue' }))

    const popover = screen.getByRole('dialog')
    expect(within(popover).getByText('Film · overdue 0:30')).toBeInTheDocument()
    await user.click(within(popover).getByRole('button', { name: 'Mark done (late)' }))

    expect(onComplete).toHaveBeenCalledWith('run-wf-reel-step-1')
    expect(await screen.findByRole('status')).toHaveTextContent('Film done late · no reward')
  })

  it('says plainly when a save fails, and that nothing changed', async () => {
    const { user } = setup({
      answer: { ok: false, reason: 'offline', message: "The app isn't connected to the cloud yet" },
    })
    await user.click(within(row('Post a reel')).getByRole('button', { name: 'Done' }))
    await user.click(screen.getByRole('button', { name: 'Mark done' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't save: The app isn't connected to the cloud yet. Nothing was changed.",
    )
  })

  it('shows an offline banner, with when it last synced', () => {
    setup({
      connection: {
        status: 'offline',
        lastSyncAt: null,
        message: 'Cloud sync is not built yet (KAN-53).',
      },
    })
    expect(screen.getByRole('alert')).toHaveTextContent(
      "Offline. Changes can't be saved until the connection is back. Cloud sync is not built yet (KAN-53).",
    )
  })

  it('says when nothing is running, and what starts next', () => {
    const state = sampleState()
    // Only the workflow with no run yet, starting 90 minutes after T0.
    setup({
      state: {
        ...state,
        runs: [],
        workflows: state.workflows.filter((wf) => wf.id === 'wf-stats'),
      },
    })
    expect(screen.getByText('Nothing is running right now.')).toBeInTheDocument()
    expect(screen.getByText('Next: Stats check starts in 1h30')).toBeInTheDocument()
  })

  it('says it is connecting before the first snapshot', () => {
    setup({ state: null, connection: { status: 'connecting' } })
    expect(screen.getByText('Connecting…')).toBeInTheDocument()
  })

  it('drops a run once it has timed out', () => {
    // Restock post's last step is due 1 minute after T0.
    setup({ now: T0 + MINUTE_MS + 1 })
    expect(screen.queryByRole('listitem', { name: 'Restock post' })).not.toBeInTheDocument()
  })
})
