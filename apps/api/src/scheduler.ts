import {
  dueSlot,
  recoveryFor,
  recoveryGraceFor,
  runEndedAt,
  runOutcome,
  stepDeadlines,
  stepStatus,
} from '@weft/shared'

interface DueStep {
  workflowId: string
  nextStart: number
  updated: number
  interval: number
  id: string
  estimate: number
  position: number
  title: string
}
interface ActiveStep {
  runId: string
  id: string
  dueAt: number
  completedAt: number | null
  status: string
}

function groupSteps<T>(steps: T[], key: (step: T) => string) {
  const groups = new Map<string, T[]>()
  for (const step of steps) {
    const id = key(step)
    const group = groups.get(id)
    if (group) group.push(step)
    else groups.set(id, [step])
  }
  return groups
}

/** Read a single ordered snapshot per query. Every write is guarded against a
 * second tick, an edit, or a completion between the read and the D1 batch.
 *
 * When the history budget is blocked, no new run is opened (KAN-68): the
 * runs already open still finish, but no new history is written. */
export async function tick(
  db: D1Database,
  now: number,
  scale: number,
  blocked = false,
): Promise<void> {
  const pending: D1PreparedStatement[] = []
  function queue(sql: string, ...values: (string | number | null)[]) {
    pending.push(db.prepare(sql).bind(...values))
  }
  function notify(runId: string, stepId: string | null) {
    const event = stepId === null ? 'run_started' : 'step_overdue'
    queue(
      `INSERT INTO notification_log(id,dedupe_key,type,channel,run_id,step_run_id,status,created_at)
 SELECT lower(hex(randomblob(16))), ? || channel, ?, channel, ?, ?, 'pending', ?
 FROM (SELECT 'email' channel UNION ALL SELECT 'os' UNION ALL SELECT 'in_app')
 WHERE EXISTS(SELECT 1 FROM runs WHERE id=?)
 AND (? IS NULL OR EXISTS(SELECT 1 FROM step_runs WHERE id=? AND status='overdue'))
 ON CONFLICT(dedupe_key) DO NOTHING`,
      event + ':' + (stepId ?? runId) + ':',
      event,
      runId,
      stepId,
      now,
      runId,
      stepId,
      stepId,
    )
  }

  function ended(runId: string, outcome: string) {
    if (outcome === 'running') return
    queue(
      `INSERT INTO notification_log(id,dedupe_key,type,channel,run_id,status,created_at)
    SELECT lower(hex(randomblob(16))), 'end:'||id, ?, 'in_app',id,'pending',? FROM runs WHERE id=? AND status=?
    ON CONFLICT(dedupe_key) DO NOTHING`,
      'run_' + outcome,
      now,
      runId,
      outcome,
    )
  }

  const current = await db
    .prepare(
      `SELECT r.id runId,s.id,s.due_at dueAt,s.completed_at completedAt,s.status
 FROM runs r JOIN step_runs s ON r.id=s.run_id WHERE r.status='running' AND r.started_at<=?
 ORDER BY r.id,s.position`,
    )
    .bind(now)
    .all<ActiveStep>()
  for (const [runId, steps] of groupSteps(current.results, (s) => s.runId)) {
    steps.forEach((step, i) => {
      if (step.completedAt !== null) return
      const status = stepStatus(steps, i, now)
      if (status === step.status) return
      queue(
        `UPDATE step_runs SET status=?,activated_at=coalesce(activated_at,?)
 WHERE id=? AND status=? AND completed_at IS NULL AND EXISTS(SELECT 1 FROM runs WHERE id=? AND status='running')`,
        status,
        now,
        step.id,
        step.status,
        runId,
      )
      if (status === 'overdue') notify(runId, step.id)
    })
    const outcome = runOutcome(steps, now)
    if (outcome !== 'running') {
      queue(
        `UPDATE runs SET status=?,ended_at=? WHERE id=? AND status='running'
 AND (SELECT completed_at FROM step_runs WHERE run_id=? ORDER BY position DESC LIMIT 1) IS ?`,
        outcome,
        runEndedAt(steps, now),
        runId,
        runId,
        steps.at(-1)?.completedAt ?? null,
      )
      ended(runId, outcome)
    }
  }

  // When the budget is blocked, no new run is opened (KAN-68). The runs
  // already open still finish: only new history stops.
  const due = blocked
    ? { results: [] as DueStep[] }
    : await db
        .prepare(
          `SELECT w.id workflowId,w.next_start_at nextStart,w.updated_at updated,
 w.loop_interval_minutes interval,s.id,s.title,s.position,s.estimate_minutes estimate
 FROM workflows w JOIN steps s ON s.workflow_id=w.id
 WHERE w.is_active=1 AND w.deleted_at IS NULL AND w.next_start_at<=?
 ORDER BY w.id,s.position`,
        )
        .bind(now)
        .all<DueStep>()
  for (const [workflowId, steps] of groupSteps(due.results, (s) => s.workflowId)) {
    const workflow = steps[0]
    if (!workflow) continue
    const slot = dueSlot(workflow.nextStart, workflow.interval, now)
    if (!slot) continue
    const deadlines = stepDeadlines(
      slot.slot,
      steps.map((s) => s.estimate),
    )
    const progress = deadlines.map((dueAt) => ({ dueAt, completedAt: null }))
    const recovery = recoveryFor({
      ...slot,
      openedAt: now,
      deadlines,
      graceMs: recoveryGraceFor(scale),
    })
    const runId = crypto.randomUUID()
    // A fresh ID lets every subsequent statement safely do nothing if another
    // invocation already claimed this slot. An open run defers pickup.
    queue(
      `INSERT INTO runs(id,workflow_id,scheduled_start_at,started_at,status,ended_at,recovered_late_ms,skipped_slots,pickup_position)
 SELECT ?,id,?,?,?,?,?,?,? FROM workflows WHERE id=? AND next_start_at=? AND updated_at=?
 AND is_active=1 AND deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM runs WHERE workflow_id=? AND status='running')
 ON CONFLICT(workflow_id,scheduled_start_at) DO NOTHING`,
      runId,
      slot.slot,
      now,
      runOutcome(progress, now),
      runEndedAt(progress, now),
      recovery?.lateByMs ?? null,
      recovery?.skippedSlots ?? null,
      !recovery || recovery.pickupIndex === null ? null : recovery.pickupIndex + 1,
      workflowId,
      workflow.nextStart,
      workflow.updated,
      workflowId,
    )
    notify(runId, null)
    ended(runId, runOutcome(progress, now))
    progress.forEach(({ dueAt }, i) => {
      const step = steps[i]
      if (!step) throw new Error('Missing scheduled step')
      const id = crypto.randomUUID()
      const status = stepStatus(progress, i, now)
      queue(
        `INSERT INTO step_runs(id,run_id,step_id,title,estimate_minutes,position,due_at,activated_at,status)
 SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM runs WHERE id=?)`,
        id,
        runId,
        step.id,
        step.title,
        step.estimate,
        step.position,
        dueAt,
        status === 'pending' ? null : now,
        status,
        runId,
      )
      if (status === 'overdue') notify(runId, id)
    })
    queue(
      'UPDATE workflows SET next_start_at=? WHERE id=? AND EXISTS(SELECT 1 FROM runs WHERE id=?)',
      slot.nextStartAt,
      workflowId,
      runId,
    )
  }
  if (pending.length) await db.batch(pending)
}
