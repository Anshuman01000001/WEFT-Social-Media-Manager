/// <reference types="node" />
// Node types are needed here only: the test loads the migration into Node's
// built-in SQLite. The worker itself never imports node:fs or node:sqlite.
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, it } from 'vitest'

// A string path, not a URL: the worker's Cloudflare URL type and Node's URL
// type clash in this tsconfig.
const here = dirname(fileURLToPath(import.meta.url))
const migrationsDir = join(here, '../../migrations')
/** Every migration, in the order wrangler applies them. */
const migrations = readdirSync(migrationsDir)
  .filter((name) => name.endsWith('.sql'))
  .sort()
  .map((name) => readFileSync(join(migrationsDir, name), 'utf8'))

/**
 * D1 is SQLite, so the constraints in the migrations can be checked against
 * an in-memory SQLite database with no Cloudflare runtime at all.
 */
function freshDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON')
  for (const migration of migrations) db.exec(migration)
  return db
}

let db: DatabaseSync

function insertWorkflow(overrides: Record<string, unknown> = {}): void {
  const row = {
    id: 'wf1',
    name: 'Post a reel',
    loop_interval_minutes: 1440,
    next_start_at: 0,
    is_active: 1,
    created_at: 0,
    updated_at: 0,
    ...overrides,
  }
  db.prepare(
    `INSERT INTO workflows (id, name, loop_interval_minutes, next_start_at, is_active, created_at, updated_at)
     VALUES (:id, :name, :loop_interval_minutes, :next_start_at, :is_active, :created_at, :updated_at)`,
  ).run(row as Record<string, string | number>)
}

function insertStep(overrides: Record<string, unknown> = {}): void {
  const row = {
    id: 's1',
    workflow_id: 'wf1',
    position: 1,
    title: 'Film',
    estimate_minutes: 60,
    ...overrides,
  }
  db.prepare(
    `INSERT INTO steps (id, workflow_id, position, title, estimate_minutes)
     VALUES (:id, :workflow_id, :position, :title, :estimate_minutes)`,
  ).run(row as Record<string, string | number>)
}

function insertRun(overrides: Record<string, unknown> = {}): void {
  const row = {
    id: 'r1',
    workflow_id: 'wf1',
    scheduled_start_at: 1000,
    started_at: 1000,
    status: 'running',
    ...overrides,
  }
  db.prepare(
    `INSERT INTO runs (id, workflow_id, scheduled_start_at, started_at, status)
     VALUES (:id, :workflow_id, :scheduled_start_at, :started_at, :status)`,
  ).run(row as Record<string, string | number>)
}

function insertStepRun(overrides: Record<string, unknown> = {}): void {
  const row = {
    id: 'sr1',
    run_id: 'r1',
    step_id: 's1',
    title: 'Film',
    estimate_minutes: 60,
    position: 1,
    due_at: 2000,
    status: 'pending',
    ...overrides,
  }
  db.prepare(
    `INSERT INTO step_runs (id, run_id, step_id, title, estimate_minutes, position, due_at, status)
     VALUES (:id, :run_id, :step_id, :title, :estimate_minutes, :position, :due_at, :status)`,
  ).run(row as Record<string, string | number>)
}

function insertNotification(overrides: Record<string, unknown> = {}): void {
  const row = {
    id: 'n1',
    dedupe_key: 'run_started:r1:email',
    type: 'run_started',
    channel: 'email',
    status: 'pending',
    ...overrides,
  }
  db.prepare(
    `INSERT INTO notification_log (id, dedupe_key, type, channel, status)
     VALUES (:id, :dedupe_key, :type, :channel, :status)`,
  ).run(row as Record<string, string | number>)
}

function count(table: string): number {
  const row = db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }
  return row.n
}

beforeEach(() => {
  db = freshDb()
})

describe('the migration', () => {
  it('creates the eight tables', () => {
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all()
      .map((row) => (row as { name: string }).name)

    expect(tables).toEqual([
      'history_budget',
      'history_retention',
      'notification_log',
      'runs',
      'settings',
      'step_runs',
      'steps',
      'workflow_changes',
      'workflows',
    ])
  })
})

describe('workflows - tag and archive', () => {
  it('takes one optional tag of 1 to 30 characters', () => {
    insertWorkflow({ id: 'none' })
    db.prepare("UPDATE workflows SET tag = 'Social media' WHERE id = 'none'").run()
    expect(() => db.prepare("UPDATE workflows SET tag = '  ' WHERE id = 'none'").run()).toThrow(
      /CHECK/,
    )
    expect(() =>
      db.prepare(`UPDATE workflows SET tag = '${'x'.repeat(31)}' WHERE id = 'none'`).run(),
    ).toThrow(/CHECK/)
  })

  it('archives on delete: the row stays, with deleted_at set', () => {
    insertWorkflow()
    db.prepare("UPDATE workflows SET deleted_at = 5 WHERE id = 'wf1'").run()
    expect(count('workflows')).toBe(1)
  })
})

describe('step_runs keep their own copy of the step', () => {
  beforeEach(() => {
    insertWorkflow()
    insertStep()
    insertRun()
  })

  it('survives the step being removed from the workflow', () => {
    insertStepRun()
    db.prepare("DELETE FROM steps WHERE id = 's1'").run()
    expect(db.prepare('SELECT step_id, title, estimate_minutes FROM step_runs').get()).toEqual({
      step_id: null,
      title: 'Film',
      estimate_minutes: 60,
    })
  })

  it('needs a title and an estimate above zero', () => {
    expect(() => insertStepRun({ title: '' })).toThrow(/CHECK/)
    expect(() => insertStepRun({ estimate_minutes: 0 })).toThrow(/CHECK/)
  })
})

describe('workflow_changes', () => {
  beforeEach(() => insertWorkflow())

  function insertChange(kind: string, detail = '{}'): void {
    db.prepare(
      `INSERT INTO workflow_changes (id, workflow_id, at, kind, step_id, detail)
       VALUES (:id, 'wf1', 1, :kind, NULL, :detail)`,
    ).run({ id: `c-${count('workflow_changes')}`, kind, detail })
  }

  it.each([
    'workflow_created',
    'workflow_edited',
    'workflow_paused',
    'workflow_resumed',
    'workflow_deleted',
    'workflow_restored',
    'step_added',
    'step_removed',
    'step_renamed',
    'step_retimed',
    'step_moved',
  ])('accepts kind %s', (kind) => {
    insertChange(kind)
    expect(count('workflow_changes')).toBe(1)
  })

  it('refuses an unknown kind, and detail that is not JSON', () => {
    expect(() => insertChange('step_deleted')).toThrow(/CHECK/)
    expect(() => insertChange('step_added', 'not json')).toThrow(/CHECK/)
  })
})

describe('workflows', () => {
  it('accepts is_active of 0 and 1 only', () => {
    insertWorkflow({ id: 'on', is_active: 1 })
    insertWorkflow({ id: 'off', is_active: 0 })
    expect(() => insertWorkflow({ id: 'bad', is_active: 2 })).toThrow(/CHECK/)
  })

  it('refuses a loop interval of zero or less', () => {
    expect(() => insertWorkflow({ loop_interval_minutes: 0 })).toThrow(/CHECK/)
    expect(() => insertWorkflow({ loop_interval_minutes: -60 })).toThrow(/CHECK/)
  })
})

describe('steps', () => {
  beforeEach(() => insertWorkflow())

  it('refuses an estimate of zero or less', () => {
    expect(() => insertStep({ estimate_minutes: 0 })).toThrow(/CHECK/)
  })

  it('refuses two steps at the same position in one workflow', () => {
    insertStep()
    expect(() => insertStep({ id: 's2' })).toThrow(/UNIQUE/)
  })
})

describe('runs', () => {
  beforeEach(() => insertWorkflow())

  it.each(['running', 'completed', 'timed_out'])('accepts status %s', (status) => {
    insertRun({ status })
    expect(count('runs')).toBe(1)
  })

  it.each(['open', 'missed', 'done', ''])('refuses status %j', (status) => {
    expect(() => insertRun({ status })).toThrow(/CHECK/)
  })

  it('refuses a second run for the same workflow slot', () => {
    insertRun()
    expect(() => insertRun({ id: 'r2' })).toThrow(/UNIQUE/)
  })
})

describe('runs - the network recovery mark', () => {
  beforeEach(() => insertWorkflow())

  /** A run with the three recovery columns set (null means "not set"). */
  function insertRecovered(lateMs: number | null, skipped: number | null, pickup: number | null) {
    db.prepare(
      `INSERT INTO runs (id, workflow_id, scheduled_start_at, started_at, status,
                         recovered_late_ms, skipped_slots, pickup_position)
       VALUES ('r1', 'wf1', 1000, 1000, 'running', :late, :skipped, :pickup)`,
    ).run({ late: lateMs, skipped, pickup })
  }

  it('leaves all three empty on a run that opened on time', () => {
    insertRun()
    expect(
      db.prepare('SELECT recovered_late_ms, skipped_slots, pickup_position FROM runs').get(),
    ).toEqual({ recovered_late_ms: null, skipped_slots: null, pickup_position: null })
  })

  it('stores a recovery: how late, how many slots skipped, which step it picked up at', () => {
    insertRecovered(90 * 60_000, 2, 3)
    expect(count('runs')).toBe(1)
  })

  it('stores a recovery where every deadline had already passed (no pickup step)', () => {
    insertRecovered(5 * 60 * 60_000, 0, null)
    expect(count('runs')).toBe(1)
  })

  it('refuses negative lateness, negative skipped slots or a pickup position below 1', () => {
    expect(() => insertRecovered(-1, 0, 1)).toThrow(/CHECK/)
    expect(() => insertRecovered(1, -1, 1)).toThrow(/CHECK/)
    expect(() => insertRecovered(1, 0, 0)).toThrow(/CHECK/)
  })

  it('refuses half a mark: lateness and skipped slots are set together', () => {
    expect(() => insertRecovered(60_000, null, null)).toThrow(/CHECK/)
    expect(() => insertRecovered(null, 1, null)).toThrow(/CHECK/)
  })

  it('refuses a pickup step on a run that was not recovered', () => {
    expect(() => insertRecovered(null, null, 2)).toThrow(/CHECK/)
  })
})

describe('step_runs', () => {
  beforeEach(() => {
    insertWorkflow()
    insertStep()
    insertRun()
  })

  it.each(['pending', 'active', 'overdue', 'completed'])('accepts status %s', (status) => {
    insertStepRun({ status })
    expect(count('step_runs')).toBe(1)
  })

  it.each(['late', 'done', ''])('refuses status %j', (status) => {
    expect(() => insertStepRun({ status })).toThrow(/CHECK/)
  })
})

describe('notification_log', () => {
  it.each(['email', 'os', 'in_app'])('accepts channel %s', (channel) => {
    insertNotification({ channel })
    expect(count('notification_log')).toBe(1)
  })

  it.each(['sms', 'push', ''])('refuses channel %j', (channel) => {
    expect(() => insertNotification({ channel })).toThrow(/CHECK/)
  })

  it.each(['pending', 'sent', 'delivered', 'failed'])('accepts status %s', (status) => {
    insertNotification({ status })
    expect(count('notification_log')).toBe(1)
  })

  it('refuses an unknown status', () => {
    expect(() => insertNotification({ status: 'queued' })).toThrow(/CHECK/)
  })

  it('refuses a second row with the same dedupe key', () => {
    insertNotification()
    expect(() => insertNotification({ id: 'n2' })).toThrow(/UNIQUE/)
  })
})

describe('deleting a workflow', () => {
  it('removes its steps, runs and step runs', () => {
    insertWorkflow()
    insertStep()
    insertRun()
    insertStepRun()

    db.prepare("DELETE FROM workflows WHERE id = 'wf1'").run()

    expect([count('steps'), count('runs'), count('step_runs')]).toEqual([0, 0, 0])
  })
})
