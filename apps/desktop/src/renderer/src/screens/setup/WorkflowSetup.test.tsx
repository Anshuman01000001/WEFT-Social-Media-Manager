import { ManualClock, type Connection, type LiveState } from '@weft/shared'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect, useState, type JSX } from 'react'
import { describe, expect, it } from 'vitest'
import { createSampleSource, type SampleSource } from '../../state/sampleSource'
import { WorkflowSetupView } from './WorkflowSetup'

const T0 = 1_766_000_000_000
const live: Connection = { status: 'live', lastSyncAt: T0 }

/** The screen on the sample source, the way the app wires it to the live store. */
function Harness({ source, undoMinMs }: { source: SampleSource; undoMinMs?: number }): JSX.Element {
  const [state, setState] = useState<LiveState | null>(null)
  useEffect(() => source.subscribe({ onState: setState, onConnection: () => {} }), [source])
  return (
    <WorkflowSetupView
      state={state}
      connection={live}
      now={T0}
      onSave={source.saveWorkflow}
      onDelete={source.deleteWorkflow}
      onRestore={source.restoreWorkflow}
      undoMinMs={undoMinMs}
    />
  )
}

function setup(options: { undoMinMs?: number } = {}) {
  const user = userEvent.setup({ pointerEventsCheck: 0 })
  const source = createSampleSource({ clock: ManualClock.at(T0), latencyMs: 0 })
  render(<Harness source={source} undoMinMs={options.undoMinMs} />)
  return { user, source }
}

const list = () => screen.getByRole('list', { name: 'Workflows' })
const rowNames = () =>
  within(list())
    .getAllByRole('listitem')
    .filter((li) => li.parentElement === list())
    .map(
      (li) =>
        li.getAttribute('aria-label') ?? within(li).getByRole('region').getAttribute('aria-label'),
    )
const row = (name: string) => within(list()).getByRole('listitem', { name })
/** A row after a save, which lands a moment after the click. */
const savedRow = (name: string) => within(list()).findByRole('listitem', { name })
const editor = (name: string) => screen.getByRole('region', { name })
const kinds = (source: SampleSource) => source.changes().map((c) => c.kind)

describe('the list', () => {
  it('shows every workflow by next start, paused ones last', () => {
    setup()
    expect(rowNames()).toEqual([
      'Restock post',
      'Newsletter',
      'Post a reel',
      'Weekly lookbook',
      'Stats check',
      'Monthly giveaway',
    ])
    expect(row('Monthly giveaway')).toHaveAttribute('data-paused', 'true')
    expect(row('Monthly giveaway')).toHaveTextContent('Paused')
  })

  it('shows the tag, steps, total, interval and next start on each row', () => {
    setup()
    const reel = row('Post a reel')
    expect(reel).toHaveTextContent('Social media')
    expect(reel).toHaveTextContent('4 steps · 10 min · every 1 h 10 min')
    expect(reel).toHaveTextContent(/next (today|tomorrow) \d{2}:\d{2}/)
  })

  it('reorders with Filter by', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: /^Filter by/ }))
    await user.click(screen.getByRole('menuitemradio', { name: 'Steps: most first' }))
    expect(rowNames()[0]).toBe('Post a reel')
    expect(rowNames().at(-1)).toBe('Monthly giveaway')
  })

  it('searches by exact, partial and slightly misspelt names', async () => {
    const { user } = setup()
    const search = screen.getByRole('searchbox', { name: 'Search workflows' })
    await user.type(search, 'newsleter')
    expect(rowNames()).toEqual(['Newsletter'])
    await user.clear(search)
    await user.type(search, 'look')
    expect(rowNames()).toEqual(['Weekly lookbook'])
    await user.clear(search)
    await user.type(search, 'zzz')
    expect(screen.getByText('No workflow matches “zzz”.')).toBeInTheDocument()
  })
})

describe('adding a workflow', () => {
  it('opens the editor at the top and disables the other buttons until it closes', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Add new workflow' }))
    expect(editor('New workflow')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add new workflow' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Edit Newsletter' })).toBeDisabled()
    // Untouched: Cancel just closes.
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('region', { name: 'New workflow' })).not.toBeInTheDocument()
  })

  it('says what is missing', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Add new workflow' }))
    expect(screen.getByRole('button', { name: 'Done with steps' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Add workflow' }))
    expect(editor('New workflow')).toHaveTextContent('Give the workflow a name.')
    expect(editor('New workflow')).toHaveTextContent('Add at least one step.')
  })

  it('adds a workflow: name, steps, Done with steps, time to finish, first run, repeat', async () => {
    const { user, source } = setup()
    await user.click(screen.getByRole('button', { name: 'Add new workflow' }))
    const box = editor('New workflow')
    await user.type(within(box).getByLabelText('Name'), 'Launch day')
    await user.click(within(box).getByRole('radio', { name: 'Megaphone' }))

    await user.click(within(box).getByRole('button', { name: 'Add step' }))
    await user.type(within(box).getByLabelText('Step 1 name'), 'Teaser')
    await user.type(within(box).getByLabelText('Step 1 minutes'), '30')
    await user.click(within(box).getByRole('button', { name: 'Add step' }))
    await user.type(within(box).getByLabelText('Step 2 name'), 'Go live')
    await user.clear(within(box).getByLabelText('Step 2 hours'))
    await user.type(within(box).getByLabelText('Step 2 hours'), '1')

    // The timing only shows once the steps are done.
    expect(within(box).queryByText('Time to finish:')).not.toBeInTheDocument()
    await user.click(within(box).getByRole('button', { name: 'Done with steps' }))
    expect(within(box).getByText('Time to finish:').parentElement).toHaveTextContent('1 h 30 min')

    await user.type(within(box).getByLabelText('Repeat every (days)'), '7')
    await user.click(within(box).getByRole('button', { name: 'Add workflow' }))

    expect(await savedRow('Launch day')).toHaveTextContent('2 steps · 1h30 · every 7 d')
    expect(screen.queryByRole('region', { name: 'New workflow' })).not.toBeInTheDocument()
    expect(kinds(source)).toEqual(['workflow_created', 'step_added', 'step_added'])
  })

  it('asks "are you sure?" when runs would leave less than 12 hours between them', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Add new workflow' }))
    const box = editor('New workflow')
    await user.type(within(box).getByLabelText('Name'), 'Quick check')
    await user.click(within(box).getByRole('button', { name: 'Add step' }))
    await user.type(within(box).getByLabelText('Step 1 name'), 'Look')
    await user.type(within(box).getByLabelText('Step 1 minutes'), '10')
    await user.click(within(box).getByRole('button', { name: 'Done with steps' }))
    await user.type(within(box).getByLabelText('Repeat every (hours)'), '2')
    await user.click(within(box).getByRole('button', { name: 'Add workflow' }))

    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveTextContent('Action not recommended due to short bursts of workflow')
    expect(dialog).toHaveTextContent('only 1 h 50 min between')
    await user.click(within(dialog).getByRole('button', { name: 'Save anyway' }))
    expect(await savedRow('Quick check')).toBeInTheDocument()
  })

  it('keeps at most three steps open: a fourth folds the oldest into one line', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Add new workflow' }))
    const box = editor('New workflow')
    for (const title of ['One', 'Two', 'Three', 'Four']) {
      await user.click(within(box).getByRole('button', { name: 'Add step' }))
      const inputs = within(box).getAllByLabelText(/^Step \d name$/)
      await user.type(inputs.at(-1) as HTMLElement, title)
    }
    expect(within(box).getAllByLabelText(/^Step \d name$/)).toHaveLength(3)
    const folded = within(box).getByRole('button', { name: 'Open step 1: One' })
    expect(folded).toHaveTextContent('One · no length')
    // Reopening it folds the oldest open one (step 2).
    await user.click(folded)
    expect(within(box).getByRole('button', { name: 'Open step 2: Two' })).toBeInTheDocument()
    // Every step has a drag handle.
    expect(within(box).getAllByRole('button', { name: /^Drag .* to reorder$/ })).toHaveLength(4)
  })

  it('leaves an Undo line for a removed step until saving', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Add new workflow' }))
    const box = editor('New workflow')
    await user.click(within(box).getByRole('button', { name: 'Add step' }))
    await user.type(within(box).getByLabelText('Step 1 name'), 'Film')
    await user.click(within(box).getByRole('button', { name: 'Remove step 1' }))
    expect(within(box).queryByLabelText('Step 1 name')).not.toBeInTheDocument()
    expect(within(box).getByText(/Removed “Film”/)).toBeInTheDocument()
    await user.click(within(box).getByRole('button', { name: 'Undo' }))
    expect(within(box).getByRole('button', { name: 'Open step 1: Film' })).toBeInTheDocument()
  })

  it('creates a tag from the tag box, opened with a right-click', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Add new workflow' }))
    fireEvent.contextMenu(screen.getByRole('button', { name: 'Tag: No tag' }))
    const menu = screen.getByRole('menu')
    for (const tag of ['Email', 'Promotions', 'Social media', 'No tag']) {
      expect(within(menu).getByRole('menuitemradio', { name: tag })).toBeInTheDocument()
    }
    await user.click(within(menu).getByRole('menuitem', { name: 'New tag…' }))
    await user.type(screen.getByRole('textbox', { name: 'New tag name' }), 'Launches{Enter}')
    expect(screen.getByRole('button', { name: 'Tag: Launches' })).toBeInTheDocument()
  })
})

describe('editing a workflow', () => {
  it('opens in place of the row and says an open run keeps its steps', async () => {
    const { user, source } = setup()
    await user.click(screen.getByRole('button', { name: 'Edit Post a reel' }))
    const box = within(list()).getByRole('region', { name: 'Edit Post a reel' })
    expect(box).toHaveTextContent('A run is open now. Changes apply from the next run.')
    expect(screen.getByRole('button', { name: 'Add new workflow' })).toBeDisabled()

    const name = within(box).getByLabelText('Name')
    await user.clear(name)
    await user.type(name, 'Daily reel')
    await user.click(within(box).getByRole('button', { name: 'Save changes' }))

    expect(await savedRow('Daily reel')).toBeInTheDocument()
    expect(source.changes()).toEqual([
      expect.objectContaining({
        kind: 'workflow_edited',
        detail: { field: 'name', from: 'Post a reel', to: 'Daily reel' },
      }),
    ])
  })

  it('saving an untouched editor changes nothing, and does not re-ask about short bursts', async () => {
    const { user, source } = setup()
    await user.click(screen.getByRole('button', { name: 'Edit Newsletter' }))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await savedRow('Newsletter')).toBeInTheDocument()
    expect(source.changes()).toEqual([])
  })

  it('asks before discarding changes', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Edit Newsletter' }))
    await user.type(screen.getByLabelText('Name'), ' weekly')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveTextContent('Discard changes?')
    await user.click(within(dialog).getByRole('button', { name: 'Discard' }))
    expect(row('Newsletter')).toBeInTheDocument()
  })

  it('pauses a workflow: it moves below the active ones', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Edit Stats check' }))
    await user.click(screen.getByRole('switch', { name: 'Active' }))
    expect(screen.getByRole('switch', { name: 'Active' })).toHaveTextContent('Paused')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await savedRow('Stats check')).toHaveAttribute('data-paused', 'true')
    expect(rowNames().slice(-2)).toEqual(['Stats check', 'Monthly giveaway'])
  })
})

describe('deleting a workflow', () => {
  async function deleteLookbook(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: 'Edit Weekly lookbook' }))
    await user.click(screen.getByRole('button', { name: 'Delete workflow' }))
    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveTextContent('its history is kept')
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
  }

  it('archives it, and Undo brings it back', async () => {
    const { user, source } = setup()
    await deleteLookbook(user)
    expect(await screen.findByText('“Weekly lookbook” deleted')).toBeInTheDocument()
    expect(
      within(list()).queryByRole('listitem', { name: 'Weekly lookbook' }),
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await savedRow('Weekly lookbook')).toBeInTheDocument()
    expect(kinds(source)).toEqual(['workflow_deleted', 'workflow_restored'])
  })

  it('keeps Undo for its minimum time (10 s in the app), then until the next action', async () => {
    const { user } = setup({ undoMinMs: 50 })
    await deleteLookbook(user)
    const undo = () => screen.queryByText('“Weekly lookbook” deleted')
    expect(await screen.findByText('“Weekly lookbook” deleted')).toBeInTheDocument()

    // An action within the minimum time doesn't dismiss it.
    fireEvent.pointerDown(document.body)
    fireEvent.keyDown(document.body, { key: 'a' })
    expect(undo()).toBeInTheDocument()

    // Past it, Undo waits for the next action...
    await new Promise((done) => setTimeout(done, 80))
    expect(undo()).toBeInTheDocument()

    // ...and goes with it.
    fireEvent.pointerDown(document.body)
    expect(undo()).not.toBeInTheDocument()
  })
})
