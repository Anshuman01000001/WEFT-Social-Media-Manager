import { describe, expect, it } from 'vitest'
import type { Env } from '../env'
import worker from '../index'

/** The handlers under test never touch a binding, so an empty Env is enough. */
const env = {} as Env

describe('GET /health', () => {
  it('reports that the worker is up', async () => {
    const response = await worker.fetch(new Request('https://weft.test/health'), env)

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ ok: true, service: 'weft-worker' })
  })
})

describe('unknown routes', () => {
  it('answers 404', async () => {
    const response = await worker.fetch(new Request('https://weft.test/nope'), env)

    expect(response.status).toBe(404)
  })
})
