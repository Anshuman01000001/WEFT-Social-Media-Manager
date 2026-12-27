import { REAL_TIME, clockFromConfig, systemClock } from '@weft/shared'
import type { Clock, ClockConfig } from '@weft/shared'
import type { Env } from './env'

/**
 * The clock the worker runs on.
 *
 * Real time unless `DEMO_TIME_SCALE` is set, which only happens under
 * `[env.demo]` in wrangler.toml, on a developer's machine. A demo setting
 * that is present but wrong stops the worker with a clear error instead of
 * quietly running on the wrong clock.
 */
export function clockConfigFrom(env: Pick<Env, 'DEMO_TIME_SCALE' | 'DEMO_ORIGIN'>): ClockConfig {
  const rawScale = env.DEMO_TIME_SCALE?.trim()
  if (!rawScale) return REAL_TIME

  const scale = Number(rawScale)
  if (!Number.isFinite(scale) || scale <= 0) {
    throw new Error(`DEMO_TIME_SCALE must be a positive number, got "${env.DEMO_TIME_SCALE}"`)
  }

  const origin = Number(env.DEMO_ORIGIN?.trim() || Number.NaN)
  if (!Number.isSafeInteger(origin) || origin < 0) {
    throw new Error(
      `DEMO_ORIGIN must be an epoch millisecond when DEMO_TIME_SCALE is set, got "${env.DEMO_ORIGIN}". Start demo mode with "pnpm dev:demo".`,
    )
  }

  return { scale, origin }
}

/**
 * The worker's clock. The scheduler tick should read the time from this and
 * nowhere else, so demo mode reaches every rule it applies.
 */
export function clockFor(
  env: Pick<Env, 'DEMO_TIME_SCALE' | 'DEMO_ORIGIN'>,
  base: Clock = systemClock,
): Clock {
  return clockFromConfig(clockConfigFrom(env), base)
}
