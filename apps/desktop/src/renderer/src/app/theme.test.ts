import { afterEach, describe, expect, it } from 'vitest'
import { followSystemTheme } from './theme'

/** A stand-in for the OS dark-mode setting that tests can flip. */
function fakeSystem(dark: boolean) {
  const listeners = new Set<(e: { matches: boolean }) => void>()
  const query = {
    matches: dark,
    addEventListener: (_: 'change', fn: (e: { matches: boolean }) => void) => listeners.add(fn),
    removeEventListener: (_: 'change', fn: (e: { matches: boolean }) => void) =>
      listeners.delete(fn),
  }
  return {
    matchMedia: () => query as unknown as MediaQueryList,
    flip(next: boolean) {
      query.matches = next
      for (const fn of listeners) fn({ matches: next })
    },
    listenerCount: () => listeners.size,
  }
}

const root = document.documentElement

afterEach(() => root.classList.remove('dark'))

describe('followSystemTheme', () => {
  it('goes dark when the system is dark', () => {
    followSystemTheme(fakeSystem(true).matchMedia, root)
    expect(root).toHaveClass('dark')
  })

  it('stays light when the system is light', () => {
    followSystemTheme(fakeSystem(false).matchMedia, root)
    expect(root).not.toHaveClass('dark')
  })

  it('follows the system when it changes while the app is open', () => {
    const system = fakeSystem(false)
    followSystemTheme(system.matchMedia, root)
    system.flip(true)
    expect(root).toHaveClass('dark')
    system.flip(false)
    expect(root).not.toHaveClass('dark')
  })

  it('stops following when asked (KAN-20 will add a manual choice)', () => {
    const system = fakeSystem(false)
    const stop = followSystemTheme(system.matchMedia, root)
    stop()
    expect(system.listenerCount()).toBe(0)
  })
})
