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
