import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

describe('window keyboard events for workflow switching', () => {
  it('window receives a dispatched keydown', () => {
    const spy = vi.fn()
    window.addEventListener('keydown', spy, { once: true })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '2' }))
    expect(spy).toHaveBeenCalled()
  })

  it('userEvent keyboard reaches window', async () => {
    const spy = vi.fn()
    window.addEventListener('keydown', spy, { once: true })
    const user = userEvent.setup()
    await user.keyboard('2')
    expect(spy).toHaveBeenCalled()
    expect(spy.mock.calls[0]?.[0]?.key).toBe('2')
  })
})
