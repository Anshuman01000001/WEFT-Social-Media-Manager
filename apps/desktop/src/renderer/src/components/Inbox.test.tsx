import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { it, expect, vi } from 'vitest'
import { Inbox } from './Inbox'
import { useLiveStore } from '../state/liveStore'
import { createSampleSource } from '../state/sampleSource'
import { connectSource } from '../state/liveStore'

it('acknowledges in-app delivery and marks failures and new items seen on opening', async () => {
  const ack = vi.fn().mockResolvedValue(true)
  const original = window.weft
  const previous = useLiveStore.getState()
  const stop = connectSource(createSampleSource())
  try {
    window.weft = { ack } as unknown as Window['weft']
    const state = useLiveStore.getState().state
    if (!state) throw new Error('No sample')
    const item = {
      id: 'a',
      type: 'run_started',
      workflow: 'Film',
      step: null,
      channel: 'in_app' as const,
      pending: true,
      failed: false,
      createdAt: 1,
    }
    useLiveStore.setState({
      state: {
        ...state,
        notifications: [
          item,
          { ...item, id: 'b', channel: 'email', failed: true, pending: false, createdAt: 2 },
          { ...item, id: 'c', channel: 'os' },
        ],
      },
    })
    render(<Inbox />)
    expect(ack).toHaveBeenCalledWith(['a'])
    const button = screen.getByRole('button', { name: 'Notifications' })
    expect(button).toHaveTextContent('2')
    await userEvent.click(button)
    expect(screen.getByText('Email delivery failed').parentElement).toHaveClass('text-red-600')
    expect(button).toHaveTextContent('')
  } finally {
    stop()
    useLiveStore.setState(previous)
    window.weft = original
  }
})
