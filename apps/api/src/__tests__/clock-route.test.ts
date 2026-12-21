import { describe, expect, it } from 'vitest'
import type { Env } from '../env'
import worker from '../index'

const origin = 1_766_000_000_000

function get(env: Partial<Env>): Promise<Response> {
  return worker.fetch(new Request('https://weft.test/clock'), env as Env)
}

describe('GET /clock - the clock the app draws countdowns on', () => {
  it('reports real time when demo mode is off', async () => {
    const before = Date.now()
    const body = (await (await get({})).json()) as { scale: number; origin: number; now: number }
    expect(body.scale).toBe(1)
    expect(body.origin).toBe(0)
    expect(body.now).toBeGreaterThanOrEqual(before)
    expect(body.now).toBeLessThanOrEqual(Date.now())
  })

  it('reports the scale, the origin and the demo time in demo mode', async () => {
    const response = await get({ DEMO_TIME_SCALE: '60', DEMO_ORIGIN: String(origin) })
    expect(response.status).toBe(200)
    const body = (await response.json()) as { scale: number; origin: number; now: number }
    expect(body.scale).toBe(60)
    expect(body.origin).toBe(origin)
    // Demo time runs 60 times faster than real time since the origin.
    expect(body.now).toBeGreaterThan(Date.now())
  })

  it('is never cached', async () => {
    expect((await get({})).headers.get('cache-control')).toBe('no-store')
  })
})
