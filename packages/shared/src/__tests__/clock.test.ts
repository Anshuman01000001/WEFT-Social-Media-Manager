import { describe, expect, it } from 'vitest'
import { ManualClock, REAL_TIME, ScaledClock, clockFromConfig, systemClock } from '../clock'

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

describe('ScaledClock - demo mode', () => {
  const origin = 1_000_000

  it('reads the origin at the moment it starts', () => {
    expect(ScaledClock.from(ManualClock.at(origin), origin, 60).now()).toBe(origin)
  })

  it('turns one real minute into one hour at scale 60', () => {
    const real = ManualClock.at(origin).advance(60_000)
    expect(ScaledClock.from(real, origin, 60).now()).toBe(origin + 60 * 60_000)
  })

  it('runs at normal speed at scale 1', () => {
    const real = ManualClock.at(origin).advance(12_345)
    expect(ScaledClock.from(real, origin, 1).now()).toBe(origin + 12_345)
  })

  it('reads whole milliseconds at a fractional scale', () => {
    const real = ManualClock.at(origin).advance(1)
    expect(Number.isInteger(ScaledClock.from(real, origin, 1.5).now())).toBe(true)
  })

  it('refuses a scale that is not a positive number', () => {
    expect(() => ScaledClock.from(systemClock, origin, 0)).toThrow(RangeError)
    expect(() => ScaledClock.from(systemClock, origin, -60)).toThrow(RangeError)
    expect(() => ScaledClock.from(systemClock, origin, Number.POSITIVE_INFINITY)).toThrow(
      RangeError,
    )
  })
})

describe('clockFromConfig - one recipe for the worker and the app', () => {
  const origin = 1_000_000

  it('gives back the base clock untouched in real time', () => {
    const base = ManualClock.at(origin).advance(5_000)
    expect(clockFromConfig(REAL_TIME, base)).toBe(base)
  })

  it('uses the system clock when no base is given', () => {
    expect(clockFromConfig(REAL_TIME)).toBe(systemClock)
  })

  it('builds a scaled clock that matches the worker reading for reading', () => {
    const real = ManualClock.at(origin).advance(60_000)
    const app = clockFromConfig({ scale: 60, origin }, real)
    const worker = ScaledClock.from(real, origin, 60)
    expect(app.now()).toBe(worker.now())
    expect(app.now()).toBe(origin + 60 * 60_000)
  })

  it('refuses a scale that is not a positive number', () => {
    expect(() => clockFromConfig({ scale: 0, origin })).toThrow(RangeError)
    expect(() => clockFromConfig({ scale: Number.NaN, origin })).toThrow(RangeError)
  })
})
