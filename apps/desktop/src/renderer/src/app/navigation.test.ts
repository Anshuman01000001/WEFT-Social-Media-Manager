import { beforeEach, describe, expect, it } from 'vitest'
import { SCREENS, resetNavigation, useNavigation } from './navigation'

beforeEach(() => resetNavigation())

describe('navigation', () => {
  it('lists the four destinations in menu order, with their labels', () => {
    expect(SCREENS.map((s) => s.label)).toEqual([
      'Live workflows',
      'Workflow setup',
      'History & usage',
      'Reports',
    ])
  })

  it('opens on Live workflows', () => {
    expect(useNavigation.getState().screen).toBe('live')
  })

  it('switches to another screen', () => {
    useNavigation.getState().go('setup')
    expect(useNavigation.getState().screen).toBe('setup')
  })

  it('marks Reports as coming soon, and will not switch to it', () => {
    expect(SCREENS.find((s) => s.id === 'reports')?.soon).toBe(true)
    useNavigation.getState().go('reports')
    expect(useNavigation.getState().screen).toBe('live')
  })
})
