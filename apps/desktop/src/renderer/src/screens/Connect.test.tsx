import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { it, expect, vi, beforeEach } from 'vitest'
import { Connect } from './Connect'
import { useTargetStore } from '../state/targetStore'

beforeEach(() => {
  useTargetStore.setState({ target: null })
})

it('shows which Worker the app is talking to', async () => {
  const original = window.weft
  try {
    window.weft = {
      state: {
        target: async () => ({
          origin: 'https://weft-worker.example.workers.dev',
          pinned: false,
        }),
      },
    } as unknown as Window['weft']
    render(<Connect />)
    expect(await screen.findByText('https://weft-worker.example.workers.dev')).toBeInTheDocument()
  } finally {
    window.weft = original
  }
})

it('will not be pointed somewhere else while the environment pins the Worker', async () => {
  const original = window.weft
  const connect = vi.fn()
  try {
    window.weft = {
      state: {
        target: async () => ({ origin: 'http://127.0.0.1:8787', pinned: true }),
      },
      connect,
    } as unknown as Window['weft']
    render(<Connect />)
    expect(await screen.findByText(/WEFT_API_URL/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /connect/i })).toBeDisabled()
    expect(screen.getByLabelText(/worker url/i)).toBeDisabled()
  } finally {
    window.weft = original
  }
})

it('reports that the Worker is pinned instead of switching to the one entered', async () => {
  const original = window.weft
  try {
    window.weft = {
      // Not pinned yet: the form is open, and the main process refuses.
      state: { target: async () => ({ origin: 'http://127.0.0.1:8787', pinned: false }) },
      connect: async () => 'pinned',
    } as unknown as Window['weft']
    render(<Connect />)
    await screen.findByText('http://127.0.0.1:8787')
    await userEvent.type(screen.getByLabelText(/worker url/i), 'https://other.example')
    await userEvent.type(screen.getByLabelText(/api key/i), 'k')
    await userEvent.click(screen.getByRole('button', { name: /connect/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('WEFT_API_URL')
  } finally {
    window.weft = original
  }
})
