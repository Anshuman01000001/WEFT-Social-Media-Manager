import { it, expect } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { SQLInputValue } from 'node:sqlite'
import { errorMessage, flushEmail } from '../delivery'

it('keeps the whole error, so one failure can be told from another', () => {
  expect(errorMessage(new Error('Gmail refused the message: 400 Invalid recipient'))).toBe(
    'Gmail refused the message: 400 Invalid recipient',
  )
  expect(errorMessage('a plain string')).toBe('a plain string')
})

it('caps a very long error so one row cannot hold a whole stack trace', () => {
  expect(errorMessage(new Error('x'.repeat(500))).length).toBe(200)
})

function fixture() {
  const db = new DatabaseSync(':memory:')
  const dir = join(dirname(fileURLToPath(import.meta.url)), '../../migrations')
  for (const name of [
    '0001_init',
    '0002_schema_v2',
    '0003_delivery',
    '0004_history_budget',
  ])
    db.exec(readFileSync(join(dir, name + '.sql'), 'utf8'))
  const adapter = {
    prepare(sql: string) {
      const statement = db.prepare(sql)
      const withArgs = (args: SQLInputValue[]) => ({
        all: async () => ({ results: statement.all(...args) }),
        run: () => ({ meta: statement.run(...args) }),
        first: async () => statement.get(...args) ?? null,
      })
      return {
        bind: (...args: SQLInputValue[]) => withArgs(args),
        all: async () => ({ results: statement.all() }),
        run: () => ({ meta: statement.run() }),
        first: async () => statement.get() ?? null,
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
  return { db, adapter }
}

function pendingLetter(db: DatabaseSync, id: string): void {
  db.exec(
    `INSERT INTO notification_log(id,dedupe_key,type,channel,status,created_at,next_attempt_at,recipient)
     VALUES('${id}','key-${id}','run_started','email','pending',0,0,'me@example.com')`,
  )
}

function rowOf(db: DatabaseSync, id: string) {
  return db
    .prepare('SELECT status, attempts, error, sent_at FROM notification_log WHERE id=?')
    .get(id) as { status: string; attempts: number; error: string | null; sent_at: number | null }
}

it('marks a letter sent, so the same letter is never sent twice', async () => {
  const { db, adapter } = fixture()
  pendingLetter(db, 'm1')
  const sent: string[] = []
  const deliver = async (letter: { id: string }) => {
    sent.push(letter.id)
  }

  await flushEmail(adapter, 1000, deliver)
  expect(sent).toEqual(['m1'])
  expect(rowOf(db, 'm1')).toMatchObject({ status: 'sent', attempts: 1 })

  // The outbox tries again after the lease. The letter is already sent, so
  // nothing goes out a second time.
  await flushEmail(adapter, 200000, deliver)
  expect(sent).toEqual(['m1'])
  expect(rowOf(db, 'm1')).toMatchObject({ status: 'sent', attempts: 1 })
})

it('records why a letter failed, and gives up after three attempts', async () => {
  const { db, adapter } = fixture()
  pendingLetter(db, 'm2')
  const fail = async () => {
    throw new Error('Gmail refused the message: 400 Invalid recipient')
  }

  await flushEmail(adapter, 1000, fail)
  expect(rowOf(db, 'm2')).toMatchObject({ status: 'pending', attempts: 1 })
  expect(rowOf(db, 'm2').error).toContain('Gmail refused')

  await flushEmail(adapter, 70000, fail)
  expect(rowOf(db, 'm2')).toMatchObject({ status: 'pending', attempts: 2 })

  await flushEmail(adapter, 200000, fail)
  expect(rowOf(db, 'm2')).toMatchObject({ status: 'failed', attempts: 3 })
  expect(rowOf(db, 'm2').error).toContain('Gmail refused')
})
