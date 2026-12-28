import { ManualClock, type CompleteStepResult, type Connection, type LiveState } from '@weft/shared'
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

function setup() {
  const user = userEvent.setup({ pointerEventsCheck: 0 })
  const state = sampleState()
  const onComplete = vi.fn(async (id: string): Promise<CompleteStepResult> => ({
    ok: true,
    stepRun: {
      ...(state.stepRuns.find((sr) => sr.id === id) as LiveState['stepRuns'][number]),
      completedAt: T0,
      status: 'completed',
    },
  }))
  const view = render(
    <LiveWorkflowsView state={state} connection={live} now={T0} onComplete={onComplete} />,
  )
  return { user, view, onComplete, state }
}

/** The workflows on screen, in the order they are drawn. */
function shown(): (string | null)[] {
  return within(screen.getByRole('list', { name: 'Open runs' }))
    .getAllByRole('listitem')
    .map((li) => li.getAttribute('aria-label'))
}

describe('switching between running workflows', () => {
  it('lists every running workflow to begin with', () => {
    setup()
    expect(shown()).toEqual(['Newsletter', 'Restock post', 'Post a reel', 'Weekly lookbook'])
  })

  it('a number key focuses that workflow and hides the others', async () => {
    const { user } = setup()
    await user.keyboard('2')

    expect(shown()).toEqual(['Restock post'])
    expect(screen.getByRole('region', { name: 'Focused workflow' })).toBeInTheDocument()
  })

  it('a number key jumps between workflows while one is focused', async () => {
    const { user } = setup()
    await user.keyboard('2')
    await user.keyboard('4')

    expect(shown()).toEqual(['Weekly lookbook'])
  })

  it('removes the focus banner when the selected run disappears', async () => {
    const { user, view, onComplete, state } = setup()
    await user.keyboard('2')
    const id = state.workflows.find((w) => w.name === 'Restock post')?.id
    const next = { ...state, runs: state.runs.filter((run) => run.workflowId !== id) }
    view.rerender(
      <LiveWorkflowsView state={next} connection={live} now={T0} onComplete={onComplete} />,
    )
    expect(shown()).toHaveLength(3)
    expect(screen.queryByRole('region', { name: 'Focused workflow' })).not.toBeInTheDocument()
  })

  it('ignores modified shortcuts', async () => {
    const { user } = setup()
    await user.keyboard('{Control>}2{/Control}')
    expect(shown()).toHaveLength(4)
  })

  it('Escape shows them all again', async () => {
    const { user } = setup()
    await user.keyboard('2')
    await user.keyboard('{Escape}')

    expect(shown()).toHaveLength(4)
    expect(screen.queryByRole('region', { name: 'Focused workflow' })).not.toBeInTheDocument()
  })

  it('the button shows them all again', async () => {
    const { user } = setup()
    await user.keyboard('2')
    await user.click(screen.getByRole('button', { name: 'Show all workflows' }))

    expect(shown()).toHaveLength(4)
  })

  it('a key that is not a number changes nothing', async () => {
    const { user } = setup()
    await user.keyboard('a')

    expect(shown()).toHaveLength(4)
    expect(screen.queryByRole('region', { name: 'Focused workflow' })).not.toBeInTheDocument()
  })

  it('a number past the last workflow changes nothing', async () => {
    const { user } = setup()
    await user.keyboard('9')

    expect(shown()).toHaveLength(4)
  })
})
