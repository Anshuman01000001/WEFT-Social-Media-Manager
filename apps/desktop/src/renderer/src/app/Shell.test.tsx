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
