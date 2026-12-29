import { latestRuns, history } from './usage'
import { workflowRequest } from './workflows'
import type { WorkflowChange } from '@weft/shared'
import {
  classifyCompletion,
  canComplete,
  earlyMinutes,
  isLongAgoDaysValid,
  type StepRun,
  type Step,
  type Workflow,
  type Run,
  type Snapshot,
  type InboxItem,
} from '@weft/shared'
import { clockConfigFrom } from './clock'
import { preferences, flushEmail } from './delivery'
import { gmail } from './gmail'
import { historyStatus, planFor, retention, runCleanup, saveRetention } from './history'
import type { Env } from './env'

const stepQuery = `SELECT id,run_id runId,step_id stepId,title,estimate_minutes estimateMinutes,position,due_at dueAt,
 activated_at activatedAt,completed_at completedAt,status,early_minutes earlyMinutes FROM step_runs`
const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'cache-control': 'no-store' } })
const invalid = () =>
  reply(
    { ok: false, reason: 'rejected', code: 'invalid-request', message: 'Invalid request.' },
    400,
  )

async function snapshot(env: Env, now: number): Promise<Snapshot> {
  const db = env.DB
  async function rows<T>(sql: string) {
    return (await db.prepare(sql).bind().all<T>()).results
  }
  const workflows =
    await rows<Workflow>(`SELECT id,name,color,icon,tag,loop_interval_minutes loopIntervalMinutes,next_start_at nextStartAt,is_active isActive,
 deleted_at deletedAt,created_at createdAt,updated_at updatedAt FROM workflows WHERE deleted_at IS NULL OR id IN (SELECT workflow_id FROM runs WHERE status='running')`)
  const steps =
    await rows<Step>(`SELECT id,workflow_id workflowId,position,title,estimate_minutes estimateMinutes FROM steps
 WHERE workflow_id IN (SELECT id FROM workflows WHERE deleted_at IS NULL UNION SELECT workflow_id FROM runs WHERE status='running') ORDER BY position`)
  const runs =
    await rows<Run>(`SELECT id,workflow_id workflowId,scheduled_start_at scheduledStartAt,started_at startedAt,ended_at endedAt,status,
 recovered_late_ms recoveredLateMs,skipped_slots skippedSlots,pickup_position pickupPosition FROM runs WHERE status='running'`)
  const stepRuns = await rows<StepRun>(
    stepQuery + " WHERE run_id IN (SELECT id FROM runs WHERE status='running') ORDER BY position",
  )
  const notifications = await rows<
    InboxItem & { status: string }
  >(`SELECT n.id,n.run_id runId,n.channel,n.type,n.status,n.created_at createdAt,n.detail,coalesce(w.name,'WEFT') workflow,s.title step
 FROM notification_log n LEFT JOIN runs r ON n.run_id=r.id LEFT JOIN workflows w ON w.id=r.workflow_id LEFT JOIN step_runs s ON n.step_run_id=s.id
 WHERE n.id IN (SELECT id FROM notification_log WHERE channel='os' AND status='pending' ORDER BY created_at LIMIT 50)
 OR n.id IN (SELECT id FROM notification_log WHERE channel='in_app' OR (channel='email' AND status='failed')
 ORDER BY (status='pending') DESC,created_at DESC,rowid DESC LIMIT 100)
 ORDER BY n.created_at DESC,n.rowid DESC`)
  return {
    clock: clockConfigFrom(env),
    latest: await latestRuns(db),
    archived: await rows('SELECT id,name FROM workflows WHERE deleted_at IS NOT NULL'),
    changes: (
      await rows<Omit<WorkflowChange, 'detail'> & { detail: string }>(
        'SELECT id,workflow_id workflowId,at,kind,step_id stepId,detail FROM workflow_changes ORDER BY at,rowid',
      )
    ).map((c) => ({ ...c, detail: JSON.parse(c.detail) })),
    generatedAt: now,
    workflows: workflows.map((w) => ({ ...w, isActive: Boolean(w.isActive) })),
    steps,
    runs,
    stepRuns,
    settings: { ...(await preferences(db)), launchAtLogin: false },
    notifications: notifications.map((n) => ({
      ...n,
      failed: n.status === 'failed',
      pending: n.status === 'pending',
    })),
  }
}

async function complete(db: D1Database, id: string, now: number) {
  const { results } = await db
    .prepare(
      stepQuery + ' WHERE run_id IN (SELECT run_id FROM step_runs WHERE id=?) ORDER BY position',
    )
    .bind(id)
    .all<StepRun>()
  const index = results.findIndex((s) => s.id === id)
  const step = results[index]
  const conflict = () =>
    reply(
      {
        ok: false,
        reason: 'rejected',
        code: 'step-unavailable',
        message: 'This step is no longer available.',
      },
      409,
    )
  if (!step || !canComplete(results, index, now)) return conflict()
  const threshold = (await preferences(db)).rewardThresholdRatio
  const reward = earlyMinutes(now, step.dueAt, step.estimateMinutes, threshold)
  const writes = [
    db
      .prepare(
        `UPDATE step_runs SET status='completed',completed_at=?,early_minutes=? WHERE id=? AND completed_at IS NULL
 AND run_id IN (SELECT id FROM runs WHERE status='running')`,
      )
      .bind(now, reward, id),
  ]
  if (classifyCompletion(now, step.dueAt, step.estimateMinutes, threshold) === 'early')
    writes.push(
      db
        .prepare(
          `INSERT INTO notification_log(id,dedupe_key,type,channel,run_id,step_run_id,status,created_at)
 SELECT ?,?,'early_completion','in_app',?,?,'pending',? WHERE changes()=1 ON CONFLICT(dedupe_key) DO NOTHING`,
        )
        .bind(crypto.randomUUID(), 'early:' + id, step.runId, id, now),
    )
  const [result] = await db.batch(writes)
  if (!result?.meta.changes) return conflict()
  return reply({
    ok: true,
    stepRun: { ...step, completedAt: now, status: 'completed', earlyMinutes: reward },
  })
}

export async function api(request: Request, env: Env, now: number) {
  const path = new URL(request.url).pathname
  if (!env.API_KEY || request.headers.get('Authorization') !== 'Bearer ' + env.API_KEY)
    return reply({ ok: false }, 401)
  if (request.method === 'GET' && path === '/state') return reply(await snapshot(env, now))
  // The history budget and its settings (KAN-68, KAN-69).
  if (path === '/history/retention') {
    if (request.method === 'GET') return reply(await historyStatus(env.DB))
    if (request.method === 'PUT') {
      const data = await request.json<Record<string, unknown>>().catch(() => null)
      if (!data || !isLongAgoDaysValid(data['longAgoDays'] as number)) return invalid()
      const saved = await saveRetention(env.DB, {
        longAgoDays: data['longAgoDays'] as number,
        cleanupOrder: data['cleanupOrder'],
        protectedWorkflowIds: data['protectedWorkflowIds'],
      })
      return reply({ ok: true, retention: saved })
    }
    return invalid()
  }
  if (path === '/history/cleanup/preview' && request.method === 'POST') {
    const settings = await retention(env.DB)
    const plan = await planFor(env.DB, settings, now)
    return reply({ ok: true, items: plan.items, bytes: plan.bytes, blocked: plan.blocked })
  }
  if (path === '/history/cleanup' && request.method === 'POST') {
    const settings = await retention(env.DB)
    const plan = await planFor(env.DB, settings, now)
    await runCleanup(env.DB, plan)
    return reply({ ok: true, removed: plan.items.length, bytes: plan.bytes })
  }
  if (request.method === 'GET' && path.startsWith('/history/'))
    return reply(
      await history(env.DB, decodeURIComponent(path.slice(9)), new URL(request.url).searchParams),
    )
  if (path.startsWith('/workflows')) return workflowRequest(request, env.DB, now)
  if (request.method !== 'POST') return invalid()
  const db = env.DB
  const match = /^\/step-runs\/([^/]+)\/complete$/.exec(path)
  if (match?.[1]) return complete(db, decodeURIComponent(match[1]), now)
  const data = await request.json<Record<string, unknown>>().catch(() => null)
  if (!data) return invalid()
  if (path === '/notifications/ack') {
    const ids = data.ids
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 100 ||
      !ids.every((id) => typeof id === 'string')
    )
      return invalid()
    await db
      .prepare(
        `UPDATE notification_log SET status='delivered',sent_at=? WHERE channel IN ('os','in_app') AND status='pending' AND id IN (SELECT value FROM json_each(?))`,
      )
      .bind(now, JSON.stringify(ids))
      .run()
    return reply({ ok: true })
  }
  const { recipientEmail, rewardThresholdRatio } = data
  if (
    typeof recipientEmail !== 'string' ||
    recipientEmail.length > 254 ||
    (recipientEmail !== '' && !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(recipientEmail))
  )
    return invalid()
  if (path === '/settings') {
    if (
      typeof rewardThresholdRatio !== 'number' ||
      rewardThresholdRatio < 0 ||
      rewardThresholdRatio > 1
    )
      return invalid()
    await db
      .prepare(
        "INSERT INTO settings(key,value) VALUES('mail',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      )
      .bind(JSON.stringify({ recipientEmail, rewardThresholdRatio }))
      .run()
    return reply({ ok: true })
  }
  if (path === '/test-email' && recipientEmail) {
    if (env.DEMO_TIME_SCALE || !env.MAIL_FROM || !env.GMAIL_REFRESH_TOKEN)
      return reply({ ok: false }, 503)
    const id = crypto.randomUUID()
    await db
      .prepare(
        "INSERT INTO notification_log(id,dedupe_key,type,channel,status,created_at,recipient) VALUES(?,?,'test','email','pending',?,?)",
      )
      .bind(id, 'test:' + id, now, recipientEmail)
      .run()
    return reply({ ok: await flushEmail(db, now, gmail(env), id) })
  }
  return invalid()
}
