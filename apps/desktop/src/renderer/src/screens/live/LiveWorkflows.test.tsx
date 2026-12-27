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

const run = (name: string) => screen.getByRole('listitem', { name })
const runButton = (name: string) =>
  within(run(name)).getByRole('button', { name: new RegExp(`^${name}`) })
const steps = (name: string) => screen.getByRole('list', { name: `Steps of ${name}` })
const step = (runName: string, title: string) =>
  within(steps(runName)).getByRole('button', { name: new RegExp(`^\\d ${title}`) })

async function open(user: ReturnType<typeof userEvent.setup>, runName: string, title?: string) {
  await user.click(runButton(runName))
  if (title) await user.click(step(runName, title))
}

describe('the collapsed rows', () => {
  it('lists the open runs, nearest deadline first', () => {
    setup()
    const names = within(screen.getByRole('list', { name: 'Open runs' }))
      .getAllByRole('listitem')
      .map((li) => li.getAttribute('aria-label'))
    expect(names).toEqual(['Newsletter', 'Restock post', 'Post a reel', 'Weekly lookbook'])
  })

  it('shows the current step, the ring and the overdue count, and no Done button', () => {
    setup()
    const reel = run('Post a reel')
    expect(within(reel).getByText('Edit')).toBeInTheDocument()
    expect(within(reel).getByText('(2/4)')).toBeInTheDocument()
    expect(within(reel).getByRole('timer')).toHaveTextContent('2m')
    expect(within(reel).getByRole('timer')).toHaveAttribute('data-cue', 'early')
    expect(within(reel).getByText('1 overdue')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument()
  })

  it('colours the ring amber in the last 30% and marks each run with its colour', () => {
    setup()
    expect(within(run('Restock post')).getByRole('timer')).toHaveAttribute('data-cue', 'on_time')
    expect(run('Post a reel')).toHaveAttribute('data-color', '#e11d48')
  })

  it('shows banked minutes', () => {
    setup()
    expect(within(run('Restock post')).getByText('+2 min banked')).toBeInTheDocument()
  })
})

describe('opening a run: every step', () => {
  it('opens in place on click, and closes again', async () => {
    const { user } = setup()
    expect(runButton('Post a reel')).toHaveAttribute('aria-expanded', 'false')
    await open(user, 'Post a reel')
    expect(runButton('Post a reel')).toHaveAttribute('aria-expanded', 'true')
    expect(within(steps('Post a reel')).getAllByRole('listitem')).toHaveLength(4)

    await user.click(runButton('Post a reel'))
    expect(screen.queryByRole('list', { name: 'Steps of Post a reel' })).not.toBeInTheDocument()
  })

  it('marks each step: overdue, current, locked (and when it opens)', async () => {
    const { user } = setup()
    await open(user, 'Post a reel')

    expect(step('Post a reel', 'Film')).toHaveTextContent('Overdue 0:30')
    expect(step('Post a reel', 'Edit')).toHaveTextContent(/Current · due \d{2}:\d{2}/)
    expect(step('Post a reel', 'Edit').closest('li')).toHaveAttribute('aria-current', 'step')
    expect(step('Post a reel', 'Caption')).toHaveTextContent(
      /Locked · opens \d{2}:\d{2} or when Edit is done/,
    )
    expect(step('Post a reel', 'Publish')).toHaveTextContent(/Locked · opens \d{2}:\d{2}/)
  })

  it('shows when a done step was done, and how', async () => {
    const { user } = setup()
    await open(user, 'Restock post')
    expect(step('Restock post', 'Shoot')).toHaveTextContent(/Done \d{2}:\d{2} · early/)
  })

  it('lets several runs stay open at once', async () => {
    const { user } = setup()
    await open(user, 'Post a reel')
    await open(user, 'Newsletter')
    expect(steps('Post a reel')).toBeInTheDocument()
    expect(steps('Newsletter')).toBeInTheDocument()
  })
})

describe("a step's details", () => {
  it('current step: due time, time left, estimate, early window, and Mark done', async () => {
    const { user, onComplete } = setup()
    await open(user, 'Post a reel', 'Edit')
    const details = screen.getByRole('region', { name: 'Edit details' })
    expect(details).toHaveTextContent(/Due \d{2}:\d{2} · 2m left · 3 min estimate/)
    expect(details).toHaveTextContent(/Done by \d{2}:\d{2} counts as early/)

    await user.click(within(details).getByRole('button', { name: 'Mark done' }))
    const dialog = screen.getByRole('alertdialog')
    expect(within(dialog).getByText('Mark “Edit” as done?')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Mark done' }))

    expect(onComplete).toHaveBeenCalledWith('run-wf-reel-step-2')
    expect(await screen.findByRole('status')).toHaveTextContent('Edit done early · +2 min banked')
  })

  it('Cancel in the confirm dialog changes nothing', async () => {
    const { user, onComplete } = setup()
    await open(user, 'Post a reel', 'Edit')
    await user.click(screen.getByRole('button', { name: 'Mark done' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(onComplete).not.toHaveBeenCalled()
  })

  it('overdue step: how late, until when it can still be done, and Mark done (late)', async () => {
    const { user, onComplete } = setup()
    await open(user, 'Post a reel', 'Film')
    const details = screen.getByRole('region', { name: 'Film details' })
    expect(details).toHaveTextContent(/Was due \d{2}:\d{2} · overdue 0:30 · 2 min estimate/)
    expect(details).toHaveTextContent(
      /Can still be done, without reward, until the run ends at \d{2}:\d{2}/,
    )

    await user.click(within(details).getByRole('button', { name: 'Mark done (late)' }))
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Mark done (late)' }),
    )
    expect(onComplete).toHaveBeenCalledWith('run-wf-reel-step-1')
    expect(await screen.findByRole('status')).toHaveTextContent('Film done late · no reward')
  })

  it('locked step: when it opens, and no way to mark it done', async () => {
    const { user } = setup()
    await open(user, 'Post a reel', 'Caption')
    const details = screen.getByRole('region', { name: 'Caption details' })
    expect(details).toHaveTextContent(/Opens at \d{2}:\d{2}, or as soon as Edit is done/)
    expect(within(details).queryByRole('button')).not.toBeInTheDocument()
  })

  it('done step: when, how, and the minutes it banked', async () => {
    const { user } = setup()
    await open(user, 'Restock post', 'Shoot')
    expect(screen.getByRole('region', { name: 'Shoot details' })).toHaveTextContent(
      /Done at \d{2}:\d{2} · early · \+2 min banked/,
    )
  })

  it('last step: the confirm says it ends the run, and names the steps that will be missed', async () => {
    // 31 s in: Newsletter's Draft is overdue, Send (the last step) is current.
    const { user } = setup({ now: T0 + 31_000 })
    await open(user, 'Newsletter', 'Send')
    await user.click(screen.getByRole('button', { name: 'Mark done' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      'This is the last step: marking it done ends the run. Draft was never done and will be recorded as missed.',
    )
  })

  it('says the run is complete after its last step', async () => {
    const { user } = setup({ now: T0 + 31_000 })
    await open(user, 'Newsletter', 'Send')
    await user.click(screen.getByRole('button', { name: 'Mark done' }))
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Mark done' }),
    )
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Send done early · +3 min banked · Newsletter complete',
    )
  })

  it('says plainly when a save fails, and that nothing changed', async () => {
    const { user } = setup({
      answer: { ok: false, reason: 'offline', message: "The app isn't connected to the cloud yet" },
    })
    await open(user, 'Post a reel', 'Edit')
    await user.click(screen.getByRole('button', { name: 'Mark done' }))
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Mark done' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't save: The app isn't connected to the cloud yet. Nothing was changed.",
    )
  })
})

describe('around the list', () => {
  it('shows an offline banner', () => {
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
    setup({ now: T0 + 60_001 })
    expect(screen.queryByRole('listitem', { name: 'Restock post' })).not.toBeInTheDocument()
  })
})
