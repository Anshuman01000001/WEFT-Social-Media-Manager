import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { TopBar } from '../components/TopBar'
import { formatNextStart } from '../screens/setup/model'
import { useTimeFormat, clockTime, displayDate } from './timeFormat'

it('changes local wall times and remembers the preference', async () => {
  const at = new Date(2026, 5, 1, 14, 5).getTime()
  render(<TopBar title="Live workflows" />)
  expect(clockTime(at, '24')).toBe('14:05')
  await userEvent.click(screen.getByRole('button', { name: /Use 12-hour/ }))
  expect(formatNextStart(at, at, useTimeFormat.getState().format)).toMatch(/2:05\s*PM/i)
  expect(localStorage.getItem('weft-time')).toContain('"12"')
  await userEvent.click(screen.getByRole('button', { name: /Use 24-hour/ }))
})

it('renders dates in the selected zone and order without moving the instant', () => {
  const instant = Date.UTC(2026, 0, 2, 2, 5)
  useTimeFormat.setState({ zone: 'America/Toronto', order: 'DMY' })
  expect(clockTime(instant)).toBe('21:05')
  expect(displayDate(instant)).toBe('01/01/2026')
  useTimeFormat.setState({ zone: 'UTC', order: 'MDY' })
  expect(displayDate(instant)).toBe('01/02/2026')
})
