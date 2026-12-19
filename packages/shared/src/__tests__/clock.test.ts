import { describe, expect, it } from 'vitest'
import { ManualClock, systemClock } from '../clock'

describe('ManualClock', () => {
  it('reads the time it was given', () => {
    expect(ManualClock.at(1_000).now()).toBe(1_000)
  })

  it('advances to a later time', () => {
    expect(ManualClock.at(1_000).advance(500).now()).toBe(1_500)
  })

  it('leaves the clock it was advanced from unchanged', () => {
    const before = ManualClock.at(1_000)
    const after = before.advance(500)

    expect(after.now()).toBe(1_500)
    expect(before.now()).toBe(1_000)
  })

  it('can be moved backwards', () => {
    expect(ManualClock.at(1_000).advance(-400).now()).toBe(600)
  })
})

describe('systemClock', () => {
  it('reports a plausible epoch time in milliseconds', () => {
    const now = systemClock.now()

    // After 1 Jan 2020 and before 1 Jan 2100. Wide enough to allow for a
    // slow machine, tight enough to catch seconds being used instead of
    // milliseconds.
    expect(now).toBeGreaterThan(1_577_836_800_000)
    expect(now).toBeLessThan(4_102_444_800_000)
  })
})
