import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { Shell } from './Shell'
import { resetNavigation } from './navigation'

beforeEach(() => resetNavigation())

function setup() {
  // Radix makes the page behind an open menu unclickable; the user can
  // still click it to dismiss the menu, so the check is switched off.
  const user = userEvent.setup({ pointerEventsCheck: 0 })
  render(<Shell />)
  const button = screen.getByRole('button', { name: 'Open menu' })
  return { user, button }
}

describe('the top bar', () => {
  it('shows the WEFT name and the current screen', () => {
    setup()
    const bar = screen.getByRole('banner')
    expect(within(bar).getByText('WEFT')).toBeInTheDocument()
    expect(within(bar).getByText('Live workflows')).toBeInTheDocument()
  })

  it('opens on the Live workflows screen', () => {
    setup()
    expect(screen.getByRole('heading', { level: 1, name: 'Live workflows' })).toBeInTheDocument()
  })
})

describe('the hamburger menu', () => {
  it('is closed until the button is pressed', async () => {
    const { user, button } = setup()
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    await user.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('menu')).toBeInTheDocument()
  })

  it('lists the four destinations, labels only, and ticks the current one', async () => {
    const { user, button } = setup()
    await user.click(button)

    const items = screen.getAllByRole('menuitemradio')
    expect(items.map((item) => item.textContent)).toEqual([
      'Live workflows',
      'Workflow setup',
      'History & usage',
      'ReportsSoon',
    ])
    expect(items[0]).toHaveAttribute('aria-checked', 'true')
    expect(items[1]).toHaveAttribute('aria-checked', 'false')
  })

  it('switches screen and closes when an item is picked', async () => {
    const { user, button } = setup()
    await user.click(button)
    await user.click(screen.getByRole('menuitemradio', { name: 'Workflow setup' }))

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Workflow setup' })).toBeInTheDocument()
    expect(within(screen.getByRole('banner')).getByText('Workflow setup')).toBeInTheDocument()
  })

  it('shows Reports greyed out with a Soon tag, and ignores a click on it', async () => {
    const { user, button } = setup()
    await user.click(button)
    const reports = screen.getByRole('menuitemradio', { name: /Reports/ })

    expect(reports).toHaveAttribute('aria-disabled', 'true')
    expect(within(reports).getByText('Soon')).toBeInTheDocument()
    await user.click(reports)
    // The menu stays open and the screen behind it is unchanged. (Radix hides
    // the page from assistive tech while the menu is open, hence `hidden`.)
    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 1, name: 'Live workflows', hidden: true }),
    ).toBeInTheDocument()
  })

  it('closes on Esc and hands focus back to the button', async () => {
    const { user, button } = setup()
    await user.click(button)
    await user.keyboard('{Escape}')

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(button).toHaveFocus()
  })

  it('closes on a click outside, without changing screen', async () => {
    const { user, button } = setup()
    await user.click(button)
    await user.click(screen.getByRole('main', { hidden: true }))

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Live workflows' })).toBeInTheDocument()
  })

  it('works from the keyboard alone', async () => {
    const { user, button } = setup()
    await user.tab()
    expect(button).toHaveFocus()

    await user.keyboard('{Enter}')
    expect(screen.getByRole('menu')).toBeInTheDocument()
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')

    expect(screen.getByRole('heading', { level: 1, name: 'History & usage' })).toBeInTheDocument()
  })
})

it('opens general settings and returns to Live via the desktop shortcut', async () => {
  let shortcut = () => {}
  const original = window.weft
  window.weft = {
    onLive: (listener: () => void) => {
      shortcut = listener
      return () => {}
    },
  } as Window['weft']
  const { user } = setup()
  window.weft = original
  await user.click(screen.getByRole('button', { name: 'General settings' }))
  expect(screen.getByLabelText(/Early reward/)).toHaveValue(30)
  expect(screen.getByRole('button', { name: 'Send test email' })).toBeDisabled()
  act(() => shortcut())
  expect(await screen.findByRole('heading', { name: 'Live workflows' })).toBeInTheDocument()
})

import {
  useLiveStore,
  resetLiveStore,
  connectSource,
  saveWorkflow,
  deleteWorkflow,
} from '../state/liveStore'
import { createSampleSource } from '../state/sampleSource'
import { vi, afterEach } from 'vitest'
afterEach(() => resetLiveStore())
it('requires a connection before opening a new cloud profile', async () => {
  useLiveStore.setState({
    connection: { status: 'offline', reason: 'needs-setup', lastSyncAt: null },
  })
  const before = window.weft
  const connect = vi.fn().mockResolvedValue('locked')
  window.weft = { connect } as unknown as Window['weft']
  try {
    render(<Shell />)
    expect(screen.queryByLabelText('Open menu')).toBeNull()
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Worker URL'), 'https://example.org')
    await user.type(screen.getByLabelText('API key'), 'test')
    await user.click(screen.getByRole('button', { name: 'Connect' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/keychain/)
    expect(connect).toHaveBeenCalledWith('https://example.org', 'test')
  } finally {
    window.weft = before
  }
})
it('restores a removed step and archived workflow through History', async () => {
  const stop = connectSource(createSampleSource({ latencyMs: 0 }))
  const draft = {
    id: null,
    name: 'History test',
    tag: null,
    isActive: true,
    color: '#112233',
    icon: 'Camera',
    nextStartAt: 4102444800000,
    loopIntervalMinutes: 60,
    steps: [
      { id: null, title: 'Cut', estimateMinutes: 1 },
      { id: null, title: 'Publish', estimateMinutes: 1 },
    ],
  }
  const result = await saveWorkflow(draft)
  if (!result.ok) throw Error(result.message)
  const id = result.workflowId
  const steps = () => useLiveStore.getState().state!.steps.filter((s) => s.workflowId === id)
  await saveWorkflow({ ...draft, id, steps: steps().slice(1) })
  await deleteWorkflow(id)
  const { user, button } = setup()
  await user.click(button)
  await user.click(screen.getByRole('menuitemradio', { name: 'History & usage' }))
  await user.click(await screen.findByRole('button', { name: 'Workflow schema' }))
  await user.click(await screen.findByRole('button', { name: 'Restore workflow' }))
  await user.click(await screen.findByRole('button', { name: 'Restore step' }))
  await vi.waitFor(() => expect(steps().map((s) => s.title)).toEqual(['Cut', 'Publish']))
  stop()
})

it('opens the specific running workflow from an OS notification', async () => {
  const stop = connectSource(createSampleSource())
  const state = useLiveStore.getState().state!
  const run = state.runs.find(
    (r) => state.workflows.find((w) => w.id === r.workflowId)?.name === 'Newsletter',
  )!
  const before = window.weft
  let notify: (id: string) => void = () => {}
  window.weft = {
    onLive: (listener: (id: string) => void) => {
      notify = listener
      return () => {}
    },
  } as unknown as Window['weft']
  try {
    setup()
    act(() => notify(run.id))
    expect(await screen.findByRole('region', { name: 'Focused workflow' })).toHaveTextContent(
      'Newsletter',
    )
  } finally {
    window.weft = before
    stop()
  }
})

import { useTimeFormat } from './timeFormat'
it('uses Portuguese navigation and offers a manual dark theme', async () => {
  const { user } = setup()
  await user.click(screen.getByRole('button', { name: 'General settings' }))
  await user.selectOptions(screen.getByLabelText('Appearance'), 'dark')
  expect(localStorage.getItem('weft-time')).toContain('"dark"')
  await user.selectOptions(screen.getByLabelText('Language'), 'pt')
  expect(screen.getByLabelText('Aparência')).toHaveValue('dark')
  await user.click(screen.getByRole('button', { name: 'Abrir menu' }))
  expect(screen.getByText('Histórico e uso')).toBeInTheDocument()
  act(() => useTimeFormat.setState({ language: 'en', theme: 'system' }))
})

it('opens the usage timeline and filters without altering the total', async () => {
  const stop = connectSource(createSampleSource())
  const { user, button } = setup()
  await user.click(button)
  await user.click(screen.getByRole('menuitemradio', { name: 'History & usage' }))
  await user.click(await screen.findByRole('button', { name: 'Newsletter' }))
  expect(await screen.findByText(/Newsletter #1/)).toBeInTheDocument()
  await user.selectOptions(screen.getByLabelText('Run status'), 'timed_out')
  expect(screen.getByText('No matching runs.')).toBeInTheDocument()
  expect(screen.getByText('Total runs')).toBeInTheDocument()
  stop()
})

it('shows which version is running, so a problem can be reported', async () => {
  const before = window.weft
  window.weft = { version: async () => '0.1.0' } as unknown as Window['weft']
  try {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'General settings' }))
    expect(await screen.findByText(/v0\.1\.0/)).toBeInTheDocument()
  } finally {
    window.weft = before
  }
})
