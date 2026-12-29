import { it, expect } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { SQLInputValue } from 'node:sqlite'
import { api } from '../api'
import type { Env } from '../env'

/**
 * How the Worker refuses a write.
 *
 * It answers with a code, not with a sentence: it does not know the user's
 * language, the app does. These tests cover that the code is there.
 */

function fixture() {
  const db = new DatabaseSync(':memory:')
  const dir = join(dirname(fileURLToPath(import.meta.url)), '../../migrations')
  for (const name of ['0001_init', '0002_schema_v2', '0003_delivery', '0004_history_budget'])
    db.exec(readFileSync(join(dir, name + '.sql'), 'utf8'))
  const adapter = {
    prepare(sql: string) {
      const statement = db.prepare(sql)
      return {
        bind(...args: SQLInputValue[]) {
          return {
            all: async () => ({ results: statement.all(...args) }),
            run: () => ({ meta: statement.run(...args) }),
            first: async () => statement.get(...args) ?? null,
          }
        },
      }
    },
    async batch(statements: { run: () => void }[]) {
      db.exec('BEGIN')
      try {
        const result = statements.map((s) => s.run())
        db.exec('COMMIT')
        return result
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
  } as unknown as D1Database
  return adapter
}

const draft = {
  id: null,
  name: 'Film',
  color: '#112233',
  icon: 'Camera',
  tag: null,
  isActive: true,
  nextStartAt: 60000,
  loopIntervalMinutes: 60,
  steps: [{ id: null, title: 'Cut', estimateMinutes: 5 }],
}

function call(adapter: D1Database, method: string, path: string, body?: unknown) {
  return api(
    new Request('https://example.test' + path, {
      method,
      headers: { authorization: 'Bearer test', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    { DB: adapter, API_KEY: 'test' } as Env,
    0,
  )
}

it('answers a refused edit with a code the app can translate', async () => {
  const adapter = fixture()
  const response = await call(adapter, 'PUT', '/workflows/missing', { ...draft, id: 'missing' })
  expect(response.status).toBe(409)
  expect(await response.json()).toMatchObject({
    ok: false,
    reason: 'rejected',
    code: 'workflow-conflict',
  })
})

it('answers a refused draft with a code the app can translate', async () => {
  const adapter = fixture()
  const response = await call(adapter, 'POST', '/workflows', { id: null, name: 'Film' })
  expect(response.status).toBe(400)
  expect(await response.json()).toMatchObject({
    ok: false,
    reason: 'rejected',
    code: 'invalid-draft',
  })
})
