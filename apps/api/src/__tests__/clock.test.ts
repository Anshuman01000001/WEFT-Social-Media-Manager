import { describe, expect, it } from 'vitest'
import { ManualClock, REAL_TIME, systemClock } from '@weft/shared'
import { clockConfigFrom, clockFor } from '../clock'

const origin = 1_766_000_000_000

describe('clockConfigFrom - reading demo mode from the environment', () => {
  it('is real time when no demo variable is set (production)', () => {
    expect(clockConfigFrom({})).toEqual(REAL_TIME)
  })

  it('is real time when the scale is an empty string', () => {
    expect(clockConfigFrom({ DEMO_TIME_SCALE: '', DEMO_ORIGIN: '' })).toEqual(REAL_TIME)
  })

  it('reads the scale and the origin in demo mode', () => {
    expect(clockConfigFrom({ DEMO_TIME_SCALE: '60', DEMO_ORIGIN: String(origin) })).toEqual({
      scale: 60,
      origin,
    })
  })

  it('fails loudly when the scale is not a positive number', () => {
    for (const bad of ['0', '-60', 'fast', 'Infinity']) {
      expect(() => clockConfigFrom({ DEMO_TIME_SCALE: bad, DEMO_ORIGIN: String(origin) })).toThrow(
        /DEMO_TIME_SCALE/,
      )
    }
  })

  it('fails loudly when demo mode has no usable origin', () => {
    expect(() => clockConfigFrom({ DEMO_TIME_SCALE: '60' })).toThrow(/DEMO_ORIGIN/)
    expect(() => clockConfigFrom({ DEMO_TIME_SCALE: '60', DEMO_ORIGIN: 'now' })).toThrow(
      /DEMO_ORIGIN/,
    )
    expect(() => clockConfigFrom({ DEMO_TIME_SCALE: '60', DEMO_ORIGIN: '-1' })).toThrow(
      /DEMO_ORIGIN/,
    )
  })
})

describe('clockFor - the clock the worker runs on', () => {
  it('is the real clock in production', () => {
    expect(clockFor({})).toBe(systemClock)
  })

  it('turns one real minute into one hour in demo mode', () => {
    const real = ManualClock.at(origin).advance(60_000)
    const clock = clockFor({ DEMO_TIME_SCALE: '60', DEMO_ORIGIN: String(origin) }, real)
    expect(clock.now()).toBe(origin + 60 * 60_000)
  })
})
