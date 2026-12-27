/**
 * The one seam every time-dependent decision goes through.
 *
 * Nothing in this package may call `Date.now()` or `new Date()` directly.
 * Rules ask the clock instead, which is what makes them testable, and what
 * makes the demo mode possible.
 */

/** A source of the current time, in milliseconds since the Unix epoch (UTC). */
export interface Clock {
  now(): number
}

/** The real wall clock. Used in production. */
export const systemClock: Clock = {
  now: () => Date.now(),
}

/**
 * A clock driven by hand.
 *
 * Tests and the demo mode use this instead of the wall clock: advancing it
 * never touches real time, so a test can jump a whole day forward in a
 * millisecond and get the same answer every run.
 *
 * It is immutable - `advance` returns a new clock and leaves the old one
 * alone - so a clock can be passed around without anyone being able to
 * change it behind your back:
 *
 * ```ts
 * let clock = ManualClock.at(0)
 * clock = clock.advance(60_000)
 * ```
 */
export class ManualClock implements Clock {
  private constructor(private readonly current: number) {}

  /** A clock reading the given time, in epoch milliseconds. */
  static at(ms: number): ManualClock {
    return new ManualClock(ms)
  }

  /** The current time, in epoch milliseconds. */
  now(): number {
    return this.current
  }

  /** A clock reading `ms` milliseconds later. This clock is unchanged. */
  advance(ms: number): ManualClock {
    return ManualClock.at(this.current + ms)
  }
}

/**
 * A clock that runs faster than the one underneath it. Demo mode only.
 *
 * At scale 60, one real minute reads as one hour, so a whole run - start,
 * a step going overdue, a time-out - plays out inside a meeting. It reads
 * `origin` at the moment the base clock reads `origin`, and every real
 * millisecond after that counts as `scale` milliseconds.
 *
 * The origin must be the same everywhere the clock is built (worker and
 * app), or the two will read different times. Development environment
 * only: production always uses `systemClock`.
 */
export class ScaledClock implements Clock {
  private constructor(
    private readonly base: Clock,
    private readonly origin: number,
    private readonly scale: number,
  ) {}

  /** A clock running `scale` times faster than `base`, counted from `origin`. */
  static from(base: Clock, origin: number, scale: number): ScaledClock {
    if (!Number.isFinite(scale) || scale <= 0) {
      throw new RangeError(`ScaledClock scale must be a positive number, got ${scale}`)
    }
    return new ScaledClock(base, origin, scale)
  }

  /** The scaled time, in whole epoch milliseconds. */
  now(): number {
    return Math.round(this.origin + (this.base.now() - this.origin) * this.scale)
  }
}

/**
 * Which clock to run on, as two plain numbers that can travel over HTTP.
 *
 * The worker builds its clock from this, and publishes the same numbers on
 * `GET /clock`, so the app can build the identical clock and draw countdowns
 * that agree with the worker to the millisecond.
 */
export interface ClockConfig {
  /** How many times faster than real time. 1 is real time. */
  scale: number
  /** The epoch millisecond at which demo time and real time agree. Ignored at scale 1. */
  origin: number
}

/** Real time: production, and any environment without demo mode. */
export const REAL_TIME: ClockConfig = Object.freeze({ scale: 1, origin: 0 })

/** The clock a config describes: `base` itself in real time, a `ScaledClock` otherwise. */
export function clockFromConfig(config: ClockConfig, base: Clock = systemClock): Clock {
  if (config.scale === 1) return base
  return ScaledClock.from(base, config.origin, config.scale)
}
