import { it, expect } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { SQLInputValue } from 'node:sqlite'
import {
  budgetCheck,
  evaluateBudget,
  cleanupItems,
  historyBlocked,
  historyStatus,
  planFor,
  retention,
  runCleanup,
  saveRetention,
} from '../history'
import { HISTORY_BUDGET_BYTES } from '@weft/shared'
import { api } from '../api'
import type { Env } from '../env'

/**
 * The history budget and its cleanup (KAN-68, KAN-69).
 *
 * These tests cover the half that touches the database: what the history
 * weighs, what a pass would remove, and that removing it really removes it.
 */

const DAY_MS = 24 * 60 * 60 * 1000
const NOW = 1_800_000_000_000

function fixture() {
  const db = new DatabaseSync(':memory:')
  const dir = join(dirname(fileURLToPath(import.meta.url)), '../../migrations')
  for (const name of ['0001_init', '0002_schema_v2', '0003_delivery', '0004_history_budget'])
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
        // D1 allows a statement with no arguments to be used directly.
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

/** A deleted workflow, and an active one with a finished run. */
function seed(db: DatabaseSync): void {
  db.exec(`
    INSERT INTO workflows(id,name,loop_interval_minutes,next_start_at,created_at,updated_at,deleted_at)
      VALUES ('old','Old Film',60,0,0,0,${NOW - 120 * DAY_MS}),
             ('new','New Film',60,0,0,0,${NOW - 10 * DAY_MS}),
             ('live','Live Film',60,0,0,0,NULL);
    INSERT INTO steps(id,workflow_id,position,title,estimate_minutes)
      VALUES ('sa','old',1,'Cut',1),('sb','new',1,'Cut',1),('sc','live',1,'Cut',1);
    INSERT INTO runs(id,workflow_id,scheduled_start_at,started_at,ended_at,status)
      VALUES ('ra','old',0,0,${NOW},'completed'),
             ('rb','new',0,0,${NOW},'completed'),
             ('rc','live',0,0,${NOW},'completed');
    INSERT INTO step_runs(id,run_id,step_id,position,title,estimate_minutes,due_at,status,completed_at)
      VALUES ('sra','ra','sa',1,'Cut',1,1,'completed',1),
             ('srb','rb','sb',1,'Cut',1,1,'completed',1),
             ('src','rc','sc',1,'Cut',1,1,'completed',1);
    INSERT INTO workflow_changes(id,workflow_id,at,kind,step_id,detail)
      VALUES ('ca','old',0,'workflow_created',NULL,'{"name":"Old Film"}');
  `)
}

it('starts with the defaults', async () => {
  const { adapter } = fixture()
  expect(await retention(adapter)).toEqual({
    longAgoDays: 90,
    cleanupOrder: ['deleted-long-ago', 'deleted', 'active'],
    protectedWorkflowIds: [],
  })
})

it('saves and reads back the retention settings', async () => {
  const { adapter } = fixture()
  await saveRetention(adapter, {
    longAgoDays: 45,
    cleanupOrder: ['active', 'deleted', 'deleted-long-ago'],
    protectedWorkflowIds: ['live'],
  })
  expect(await retention(adapter)).toEqual({
    longAgoDays: 45,
    cleanupOrder: ['active', 'deleted', 'deleted-long-ago'],
    protectedWorkflowIds: ['live'],
  })
})

it('lets the database reject a day count outside the range', async () => {
  const { adapter } = fixture()
  await expect(
    saveRetention(adapter, {
      longAgoDays: 200,
      cleanupOrder: ['deleted-long-ago', 'deleted', 'active'],
      protectedWorkflowIds: [],
    }),
  ).rejects.toThrow()
  expect((await retention(adapter)).longAgoDays).toBe(90)
})

it('puts a deleted workflow in the right group', async () => {
  const { db, adapter } = fixture()
  seed(db)
  const settings = await retention(adapter)
  const items = await cleanupItems(adapter, settings, NOW)
  const byId = new Map(items.map((i) => [i.workflowId, i]))
  expect(byId.get('old')?.group).toBe('deleted-long-ago')
  expect(byId.get('new')?.group).toBe('deleted')
  expect(byId.get('live')?.group).toBe('active')
})

it('never offers a protected workflow', async () => {
  const { db, adapter } = fixture()
  seed(db)
  await saveRetention(adapter, {
    longAgoDays: 90,
    cleanupOrder: ['deleted-long-ago', 'deleted', 'active'],
    protectedWorkflowIds: ['old', 'live'],
  })
  const plan = await planFor(adapter, await retention(adapter), NOW)
  const chosen = plan.items.map((i) => i.workflowId)
  expect(chosen).not.toContain('old')
  expect(chosen).not.toContain('live')
  expect(chosen).toContain('new')
})

it('removes a deleted workflow and everything under it', async () => {
  const { db, adapter } = fixture()
  seed(db)
  // Only the long-ago workflow may go, so the counts are exact.
  await saveRetention(adapter, {
    longAgoDays: 90,
    cleanupOrder: ['deleted-long-ago', 'deleted', 'active'],
    protectedWorkflowIds: ['new', 'live'],
  })
  const plan = await planFor(adapter, await retention(adapter), NOW)
  await runCleanup(adapter, plan)
  const rows = db.prepare('SELECT id FROM workflows ORDER BY id').all() as { id: string }[]
  expect(rows.map((r) => r.id)).not.toContain('old')
  expect(rows.map((r) => r.id)).toContain('new')
  // Its step runs and its change log went with it.
  expect(db.prepare('SELECT count(*) c FROM step_runs').get()).toEqual({ c: 2 })
  expect(db.prepare('SELECT count(*) c FROM workflow_changes').get()).toEqual({ c: 0 })
})

it('keeps an active workflow, losing only the run it named', async () => {
  const { db, adapter } = fixture()
  seed(db)
  await saveRetention(adapter, {
    longAgoDays: 90,
    cleanupOrder: ['active', 'deleted', 'deleted-long-ago'],
    protectedWorkflowIds: ['old', 'new'],
  })
  const plan = await planFor(adapter, await retention(adapter), NOW)
  await runCleanup(adapter, plan)
  const workflows = db.prepare('SELECT id FROM workflows ORDER BY id').all() as { id: string }[]
  expect(workflows.map((r) => r.id)).toContain('live')
  // The run the plan named is gone; the workflow itself stays.
  expect(db.prepare("SELECT count(*) c FROM runs WHERE id='rc'").get()).toEqual({ c: 0 })
  expect(db.prepare("SELECT count(*) c FROM runs WHERE id='rb'").get()).toEqual({ c: 1 })
})

it('measures the history and says how full it is', async () => {
  const { db, adapter } = fixture()
  seed(db)
  const status = await historyStatus(adapter)
  expect(status.budgetBytes).toBe(HISTORY_BUDGET_BYTES)
  expect(status.usedBytes).toBeGreaterThan(0)
  expect(status.state).toBe('under')
  expect(status.blocked).toBe(false)
})

it('does not warn while the history is under the budget', async () => {
  const { db, adapter } = fixture()
  seed(db)
  await budgetCheck(adapter, NOW)
  const warnings = db
    .prepare("SELECT count(*) c FROM notification_log WHERE type='history_warning'")
    .get() as { c: number }
  expect(warnings.c).toBe(0)
})

it('stops writing history when nothing can be freed', async () => {
  const { db, adapter } = fixture()
  seed(db)
  await saveRetention(adapter, {
    longAgoDays: 90,
    cleanupOrder: ['deleted-long-ago', 'deleted', 'active'],
    protectedWorkflowIds: ['old', 'new', 'live'],
  })
  const settings = await retention(adapter)
  await evaluateBudget(adapter, NOW, HISTORY_BUDGET_BYTES, settings)
  expect(await historyBlocked(adapter)).toBe(true)
  const blocked = db
    .prepare("SELECT count(*) c FROM notification_log WHERE type='history_blocked'")
    .get() as { c: number }
  expect(blocked.c).toBe(1)
})

it('warns once when the history passes 80% of the budget', async () => {
  const { db, adapter } = fixture()
  seed(db)
  const settings = await retention(adapter)
  await evaluateBudget(adapter, NOW, HISTORY_BUDGET_BYTES * 0.85, settings)
  const warnings = db
    .prepare("SELECT count(*) c FROM notification_log WHERE type='history_warning'")
    .get() as { c: number }
  expect(warnings.c).toBe(1)
  // The second check does not warn again.
  await evaluateBudget(adapter, NOW + 1000, HISTORY_BUDGET_BYTES * 0.85, settings)
  const again = db
    .prepare("SELECT count(*) c FROM notification_log WHERE type='history_warning'")
    .get() as { c: number }
  expect(again.c).toBe(1)
})

it('cleans up when the history is full and something can be freed', async () => {
  const { db, adapter } = fixture()
  seed(db)
  const settings = await retention(adapter)
  await evaluateBudget(adapter, NOW, HISTORY_BUDGET_BYTES, settings)
  const workflows = db.prepare('SELECT id FROM workflows ORDER BY id').all() as { id: string }[]
  expect(workflows.map((r) => r.id)).not.toContain('old')
  const cleaned = db
    .prepare("SELECT count(*) c FROM notification_log WHERE type='history_cleanup'")
    .get() as { c: number }
  expect(cleaned.c).toBe(1)
})

it('refuses a retention value the range does not allow', async () => {
  const { adapter } = fixture()
  const response = await api(
    new Request('https://example.test/history/retention', {
      method: 'PUT',
      headers: { authorization: 'Bearer test', 'content-type': 'application/json' },
      body: JSON.stringify({
        longAgoDays: 200,
        cleanupOrder: ['deleted-long-ago', 'deleted', 'active'],
        protectedWorkflowIds: [],
      }),
    }),
    { DB: adapter, API_KEY: 'test' } as Env,
    NOW,
  )
  expect(response.status).toBe(400)
  expect(await response.json()).toMatchObject({ ok: false, code: 'invalid-request' })
})

it('previews what a cleanup pass would remove', async () => {
  const { db, adapter } = fixture()
  seed(db)
  const response = await api(
    new Request('https://example.test/history/cleanup/preview', {
      method: 'POST',
      headers: { authorization: 'Bearer test' },
    }),
    { DB: adapter, API_KEY: 'test' } as Env,
    NOW,
  )
  expect(response.status).toBe(200)
  const body = (await response.json()) as { ok: boolean; bytes: number; items: unknown[] }
  expect(body.ok).toBe(true)
  expect(body.bytes).toBeGreaterThan(0)
  expect(body.items.length).toBeGreaterThan(0)
})
