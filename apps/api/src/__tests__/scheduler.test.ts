/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { flushEmail } from '../delivery'
import { api } from '../api'
import type { Env } from '../env'
import { it, expect, vi } from 'vitest'
import { tick } from '../scheduler'

function fixture() {
  const db = new DatabaseSync(':memory:')
  const dir = join(dirname(fileURLToPath(import.meta.url)), '../../migrations')
  for (const name of ['0001_init', '0002_schema_v2', '0003_delivery', '0004_history_budget'])
    db.exec(readFileSync(join(dir, name + '.sql'), 'utf8'))
  db.exec(`INSERT INTO workflows(id,name,loop_interval_minutes,next_start_at,created_at,updated_at) VALUES ('w','Film',10,0,0,0);
 INSERT INTO steps VALUES ('a','w',1,'Film',1),('b','w',2,'Post',2);`)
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
  return {
    db,
    adapter,
    run: (now: number) => tick(adapter, now, 1),
    rows: (sql: string) => db.prepare(sql).all(),
  }
}

it('opens once, snapshots steps, advances after the deadline and queues each channel once', async () => {
  const { rows, run, db } = fixture()
  await Promise.all([run(0), run(0)])
  expect(rows('select next_start_at from workflows')).toEqual([{ next_start_at: 600000 }])
  expect(rows('select * from runs')).toHaveLength(1)
  expect(rows('select * from notification_log')).toHaveLength(3)
  db.exec("UPDATE steps SET title='New'")
  await run(60000)
  expect(rows('select status from step_runs order by position')).toEqual([
    { status: 'active' },
    { status: 'pending' },
  ])
  await run(60001)
  await run(60002)
  expect(rows('select title,status from step_runs order by position')).toEqual([
    { title: 'Film', status: 'overdue' },
    { title: 'Post', status: 'active' },
  ])
  expect(rows('select * from notification_log')).toHaveLength(6)
  await run(180001)
  expect(rows('select status,ended_at from runs')).toEqual([
    { status: 'timed_out', ended_at: 180000 },
  ])
})

it('recovers only the latest slot on the original grid', async () => {
  const { run, rows } = fixture()
  await run(1260001)
  expect(rows('select scheduled_start_at, skipped_slots,pickup_position from runs')).toEqual([
    { scheduled_start_at: 1200000, skipped_slots: 2, pickup_position: 2 },
  ])
})
it('skips paused and deleted workflows', async () => {
  const { db, run, rows } = fixture()
  db.exec('UPDATE workflows SET is_active=0')
  await run(1)
  db.exec('UPDATE workflows SET is_active=1, deleted_at=1')
  await run(2)
  expect(rows('select * from runs')).toHaveLength(0)
})

it('rolls back the entire tick when the outbox fails', async () => {
  const { db, run, rows } = fixture()
  db.exec(
    "CREATE TRIGGER reject_event BEFORE INSERT ON notification_log BEGIN SELECT raise(ABORT,'test failure'); END",
  )
  await expect(run(0)).rejects.toThrow('test failure')
  expect(rows('select * from runs')).toHaveLength(0)
  expect(rows('select next_start_at from workflows')).toEqual([{ next_start_at: 0 }])
})

it('closes a completed run at the final completion and never reopens its slot', async () => {
  const { db, run, rows } = fixture()
  await run(0)
  db.exec("UPDATE step_runs SET status='completed',completed_at=5000 WHERE position=2")
  await run(60001)
  expect(rows('select status,ended_at from runs')).toEqual([
    { status: 'completed', ended_at: 5000 },
  ])
  await run(600000)
  expect(rows('select * from runs')).toHaveLength(2)
})

it('claims a pending email once, retries after backoff and records terminal failure', async () => {
  const { adapter, run, rows, db } = fixture()
  await run(0)
  const send = vi.fn().mockRejectedValue(new Error('private details'))
  await Promise.all([flushEmail(adapter, 0, send), flushEmail(adapter, 0, send)])
  await flushEmail(adapter, 59999, send)
  expect(send).toHaveBeenCalledTimes(1)
  await flushEmail(adapter, 60000, send)
  await flushEmail(adapter, 180000, send)
  expect(rows("select status,attempts from notification_log where channel='email'")).toEqual([
    { status: 'failed', attempts: 3 },
  ])
  db.close()
})
it('sends once, queues an in-app timeout and ignores a completed step', async () => {
  const { adapter, run, rows, db } = fixture()
  await run(0)
  const send = vi.fn().mockResolvedValue(undefined)
  await flushEmail(adapter, 0, send)
  await flushEmail(adapter, 60000, send)
  expect(send).toHaveBeenCalledTimes(1)
  db.exec("UPDATE step_runs SET completed_at=123,status='completed' WHERE position=1")
  await run(180001)
  await run(180002)
  expect(rows("select channel from notification_log where type='run_timed_out'")).toEqual([
    { channel: 'in_app' },
  ])
  expect(rows("select * from notification_log where type='step_overdue'")).toHaveLength(3)
})
it('authenticates preferences, applies the threshold, saves completion and acknowledges only app channels', async () => {
  const { adapter, run, rows } = fixture()
  const env = { DB: adapter, API_KEY: 'test' } as Env
  const request = (path: string, body?: unknown, token = 'test') =>
    api(
      new Request('https://example.test/' + path, {
        method: body ? 'POST' : 'GET',
        headers: { authorization: 'Bearer ' + token },
        body: body ? JSON.stringify(body) : null,
      }),
      env,
      1000,
    )
  expect((await request('state', undefined, 'wrong')).status).toBe(401)
  expect(
    (await request('settings', { recipientEmail: 'bad', rewardThresholdRatio: 0.3 })).status,
  ).toBe(400)
  await request('settings', { recipientEmail: 'a@example.org', rewardThresholdRatio: 0.4 })
  await run(0)
  const state = (await (await request('state')).json()) as {
    settings: { rewardThresholdRatio: number }
    stepRuns: { id: string }[]
    notifications: { id: string }[]
  }
  expect(state.settings.rewardThresholdRatio).toBe(0.4)
  expect(state.notifications).toHaveLength(2)
  await request('notifications/ack', {
    ids: rows('select id from notification_log').map((r) => r.id),
  })
  expect(rows("select channel from notification_log where status='pending'")).toEqual([
    { channel: 'email' },
  ])
  const path = 'step-runs/' + state.stepRuns[0]?.id + '/complete'
  expect((await request(path, {})).status).toBe(200)
  expect((await request(path, {})).status).toBe(409)
  expect(rows("select * from notification_log where type='early_completion'")).toHaveLength(1)
})

it('sends a test through the same outbox and never returns the credentials', async () => {
  const { adapter, rows } = fixture()
  const sent: string[] = []
  const fetchMock = vi.fn(async (url: string) => {
    if (String(url).includes('oauth2')) {
      return new Response(JSON.stringify({ access_token: 'access-1', expires_in: 3600 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    sent.push(String(url))
    return new Response(JSON.stringify({ id: 'sent-1' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  })
  vi.stubGlobal('fetch', fetchMock)
  try {
    const env = {
      DB: adapter,
      API_KEY: 'test',
      MAIL_FROM: 'fake@example.org',
      GMAIL_CLIENT_ID: 'client-id',
      GMAIL_CLIENT_SECRET: 'client-secret',
      GMAIL_REFRESH_TOKEN: 'not-real',
    } as Env
    const req = () =>
      new Request('https://example.test/test-email', {
        method: 'POST',
        headers: { authorization: 'Bearer test' },
        body: JSON.stringify({ recipientEmail: 'a@example.org' }),
      })
    expect((await api(req(), { ...env, DEMO_TIME_SCALE: '60' }, 1)).status).toBe(503)
    const response = await api(req(), env, 1)
    expect(await response.json()).toEqual({ ok: true })
    expect(sent).toEqual(['https://gmail.googleapis.com/gmail/v1/users/me/messages/send'])
    expect(rows('select status, attempts from notification_log')).toEqual([
      { status: 'sent', attempts: 1 },
    ])
  } finally {
    vi.unstubAllGlobals()
  }
})

it('creates, edits, archives and restores a workflow without changing its running snapshot', async () => {
  const { adapter, rows, run } = fixture()
  const call = (method: string, path: string, data?: unknown) =>
    api(
      new Request('https://example.test/' + path, {
        method,
        headers: { authorization: 'Bearer test' },
        body: JSON.stringify(data),
      }),
      { DB: adapter, API_KEY: 'test' } as Env,
      1000,
    )
  const draft = {
    id: null,
    name: 'Shoot',
    icon: 'Camera',
    color: '#336699',
    isActive: true,
    tag: null,
    nextStartAt: 600000,
    loopIntervalMinutes: 60,
    steps: [
      { id: null, title: 'Draft', estimateMinutes: 5 },
      { id: null, title: 'Post', estimateMinutes: 10 },
    ],
  }
  expect((await call('POST', 'workflows', { ...draft, steps: [] })).status).toBe(400)
  const { workflowId: id } = (await (await call('POST', 'workflows', draft)).json()) as {
    workflowId: string
  }
  expect(id).toBeTruthy()
  const path = 'workflows/' + id
  await run(600000)
  const [one, two] = rows("select id from steps where workflow_id!='w' order by position")
  const edit = {
    ...draft,
    id,
    nextStartAt: 4200000,
    steps: [{ ...draft.steps[1], id: two?.id, title: 'Publish' }],
  }
  expect(
    (await call('PUT', path, { ...edit, steps: [{ ...edit.steps[0], id: 'a' }] })).status,
  ).toBe(400)
  expect((await call('PUT', path, edit)).status).toBe(200)
  expect(
    rows(
      "select title from step_runs where run_id in (select id from runs where workflow_id!='w') order by position",
    ),
  ).toEqual([{ title: 'Draft' }, { title: 'Post' }])
  expect((await call('DELETE', path)).status).toBe(200)
  expect((await call('PUT', path, edit)).status).toBe(409)
  expect((await call('POST', path + '/restore')).status).toBe(200)
  expect(
    (
      await call('PUT', path, {
        ...edit,
        steps: [{ ...draft.steps[0], id: one?.id }, ...edit.steps],
      })
    ).status,
  ).toBe(200)
  const state = (await (await call('GET', 'state')).json()) as {
    changes: { kind: string; detail: { restored?: boolean } }[]
  }
  expect(state.changes.map((c) => c.kind)).toContain('workflow_restored')
  expect(state.changes.some((c) => c.detail.restored)).toBe(true)
})

it('keeps timed-out runs in the usage average and numbers filtered runs consistently', async () => {
  const { adapter, run, db } = fixture()
  await run(0)
  await run(600000)
  db.exec(
    "UPDATE step_runs SET completed_at=660000,status='completed' WHERE position=2 AND due_at>600000",
  )
  await run(660000)
  const res = await api(
    new Request('https://example.test/history/w?status=completed', {
      headers: { authorization: 'Bearer test' },
    }),
    { DB: adapter, API_KEY: 'test' } as Env,
    660000,
  )
  expect(await res.json()).toMatchObject({
    stats: { total: 2, passed: 1, failed: 1, average: 120000 },
    runs: [{ sequence: 2, status: 'completed', duration: 180000 }],
  })
})
