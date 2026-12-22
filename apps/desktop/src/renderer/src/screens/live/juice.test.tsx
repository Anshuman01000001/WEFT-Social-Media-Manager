import { ManualClock, type CompleteStepResult, type Connection, type LiveState } from '@weft/shared'
import { render, screen, waitFor, waitForElementToBeRemoved, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { createSampleSource } from '../../state/sampleSource'
import { LiveWorkflowsView } from './LiveWorkflows'

/*
 * The completion animations (KAN-21 Visual juice, KAN-59). Motion's own
 * animations are skipped in tests (see test/setup.ts); these check what is
 * shown, for how long, and that a finished run is held and then let go.
 */

const T0 = 1_766_000_000_000
const live: Connection = { status: 'live', lastSyncAt: T0 }

function sampleState(): LiveState {
  let state: LiveState | null = null
  createSampleSource({ clock: ManualClock.at(T0), latencyMs: 0 }).subscribe({
    onState: (s) => (state = s),
    onConnection: () => {},
  })
  return state as unknown as LiveState
}

/** The state after a step is done at `at`, as the next snapshot would show it. */
function withDone(state: LiveState, stepRunId: string, at: number): LiveState {
  return {
    ...state,
    stepRuns: state.stepRuns.map((sr) =>
      sr.id === stepRunId ? { ...sr, completedAt: at, status: 'completed' } : sr,
    ),
  }
}

function setup(now = T0) {
  const user = userEvent.setup({ pointerEventsCheck: 0 })
  const state = sampleState()
  const onComplete = async (id: string): Promise<CompleteStepResult> => ({
    ok: true,
    stepRun: {
      ...(state.stepRuns.find((sr) => sr.id === id) as LiveState['stepRuns'][number]),
      completedAt: now,
      status: 'completed',
    },
  })
  const view = (s: LiveState) => (
    <LiveWorkflowsView state={s} connection={live} now={now} onComplete={onComplete} />
  )
  const { rerender } = render(view(state))
  return { user, state, rerender: (s: LiveState) => rerender(view(s)) }
}

const run = (name: string) => screen.getByRole('listitem', { name })
const stepItem = (runName: string, title: string) =>
  within(screen.getByRole('list', { name: `Steps of ${runName}` }))
    .getByRole('button', { name: new RegExp(`^\\d ${title}`) })
    .closest('li') as HTMLElement

async function markDone(
  user: ReturnType<typeof userEvent.setup>,
  runName: string,
  title: string,
  label = 'Mark done',
) {
  await user.click(within(run(runName)).getByRole('button', { name: new RegExp(`^${runName}`) }))
  await user.click(
    within(screen.getByRole('list', { name: `Steps of ${runName}` })).getByRole('button', {
      name: new RegExp(`^\\d ${title}`),
    }),
  )
  await user.click(screen.getByRole('button', { name: label }))
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: label }))
  await screen.findByRole('status')
}

describe('completing a step', () => {
  it('early: the step shows done at once, with the sweep and a burst of dots', async () => {
    const { user } = setup()
    await markDone(user, 'Post a reel', 'Edit')
    const item = stepItem('Post a reel', 'Edit')
    expect(item).toHaveAttribute('data-celebrate', 'early')
    expect(item.querySelector('[data-burst]')).not.toBeNull()
  })

  it('late: the same motion in grey, and no burst', async () => {
    const { user } = setup()
    await markDone(user, 'Post a reel', 'Film', 'Mark done (late)')
    const item = stepItem('Post a reel', 'Film')
    expect(item).toHaveAttribute('data-celebrate', 'late')
    expect(item.querySelector('[data-burst]')).toBeNull()
  })

  it('the celebration is over in about a second', async () => {
    const { user } = setup()
    await markDone(user, 'Post a reel', 'Edit')
    const item = stepItem('Post a reel', 'Edit')
    await waitFor(() => expect(item).not.toHaveAttribute('data-celebrate'), { timeout: 3000 })
  })

  it('banked minutes count up on the row, and "+N min" floats up from them', async () => {
    const { user, state, rerender } = setup()
    await markDone(user, 'Post a reel', 'Edit')
    rerender(withDone(state, 'run-wf-reel-step-2', T0))
    const row = run('Post a reel')
    expect(row.querySelector('[data-gain]')).toHaveTextContent('+2 min')
    await waitFor(() => expect(within(row).getByText('+2 min banked')).toBeInTheDocument())
  })
})

describe('the last step', () => {
  it('holds the run on screen reading "Complete", then lets it collapse out', async () => {
    // 31 s in: Newsletter's Send (the last step) is current.
    const now = T0 + 31_000
    const { user, state, rerender } = setup(now)
    await markDone(user, 'Newsletter', 'Send')

    const row = run('Newsletter')
    expect(row).toHaveAttribute('data-ending', 'true')
    expect(within(row).getByText('Complete')).toBeInTheDocument()
    expect(within(row).queryByRole('timer')).not.toBeInTheDocument()

    // The next snapshot no longer has the run; the row is still held...
    rerender(withDone(state, 'run-wf-news-step-2', now))
    expect(run('Newsletter')).toBeInTheDocument()

    // ...and then goes.
    await waitForElementToBeRemoved(() => screen.queryByRole('listitem', { name: 'Newsletter' }), {
      timeout: 3000,
    })
    expect(run('Post a reel')).toBeInTheDocument()
  })
})
