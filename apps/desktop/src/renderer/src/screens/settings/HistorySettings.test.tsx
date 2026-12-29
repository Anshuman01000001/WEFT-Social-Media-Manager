import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import type { CleanupGroup, HistoryStatus } from '@weft/shared'
import { HistorySettings } from './HistorySettings'
import { resetLiveStore } from '../../state/liveStore'

/**
 * The history section of the settings screen (KAN-69).
 *
 * The budget is shown and cannot be changed. The order, the day count and
 * the protected workflows can.
 */

afterEach(() => resetLiveStore())

const status: HistoryStatus = {
  budgetBytes: 100 * 1024 * 1024,
  usedBytes: 37 * 1024 * 1024,
  state: 'under',
  retention: {
    longAgoDays: 90,
    cleanupOrder: ['deleted-long-ago', 'deleted', 'active'] as CleanupGroup[],
    protectedWorkflowIds: [],
  },
  blocked: false,
}

function stub(save = vi.fn().mockResolvedValue(true)) {
  const before = window.weft
  window.weft = {
    historyRetention: async () => status,
    saveHistoryRetention: save,
  } as unknown as Window['weft']
  return { save, restore: () => (window.weft = before) }
}

it('shows the budget and the current use, and offers no way to change them', async () => {
  const { restore } = stub()
  try {
    render(<HistorySettings />)
    expect(await screen.findByText(/37\.0 MB of 100\.0 MB/)).toBeInTheDocument()
    // The limit is fixed: there is no input for it.
    expect(screen.queryByLabelText(/budget/i)).not.toBeInTheDocument()
  } finally {
    restore()
  }
})

it('refuses a day count outside the range and saves nothing', async () => {
  const { save, restore } = stub()
  try {
    render(<HistorySettings />)
    const input = await screen.findByLabelText(/A long time/)
    await userEvent.clear(input)
    await userEvent.type(input, '200')
    await userEvent.click(screen.getByRole('button', { name: 'Save history settings' }))
    expect(await screen.findByRole('status')).toHaveTextContent(/between 30 and 180/)
    expect(save).not.toHaveBeenCalled()
  } finally {
    restore()
  }
})

it('saves a day count inside the range', async () => {
  const { save, restore } = stub()
  try {
    render(<HistorySettings />)
    const input = await screen.findByLabelText(/A long time/)
    await userEvent.clear(input)
    await userEvent.type(input, '45')
    await userEvent.click(screen.getByRole('button', { name: 'Save history settings' }))
    expect(await screen.findByRole('status')).toHaveTextContent(/Saved/)
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ longAgoDays: 45 }))
  } finally {
    restore()
  }
})

it('moves a group up the cleanup order', async () => {
  const { save, restore } = stub()
  try {
    render(<HistorySettings />)
    await screen.findByText(/37\.0 MB of 100\.0 MB/)
    const ups = screen.getAllByRole('button', { name: 'Move up' })
    const second = ups[1]
    if (!second) throw Error('the second group is missing')
    await userEvent.click(second)
    await userEvent.click(screen.getByRole('button', { name: 'Save history settings' }))
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        cleanupOrder: ['deleted', 'deleted-long-ago', 'active'],
      }),
    )
  } finally {
    restore()
  }
})
