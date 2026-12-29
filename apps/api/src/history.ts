import {
  DEFAULT_RETENTION,
  HISTORY_BUDGET_BYTES,
  budgetState,
  formatBytes,
  groupForDeletion,
  isCleanupOrderValid,
  isLongAgoDaysValid,
  planCleanup,
  type CleanupItem,
  type CleanupPlan,
  type HistoryRetention,
  type HistoryStatus,
} from '@weft/shared'

/**
 * The history budget and its cleanup (KAN-68, KAN-69).
 *
 * This is the half that touches the database: what the history weighs, what a
 * cleanup pass would remove, and removing it. The rules themselves live in
 * `@weft/shared`, so the app and the worker cannot disagree about what a
 * pass would do.
 *
 * The size is the history's own bytes, not the whole D1 file: D1 cannot
 * report its file size from inside the Worker (`PRAGMA page_count` is not
 * supported), and what cleanup frees is exactly this.
 */

const DAY_MS = 24 * 60 * 60 * 1000
/** How often the budget is measured. The size query reads every history row. */
const CHECK_INTERVAL_MS = 60 * 60 * 1000

interface RetentionRow {
  longAgoDays: number
  cleanupOrder: string
  protectedWorkflows: string
}

interface BudgetRow {
  usedBytes: number
  state: string
  warned: string
  blocked: number
  checkedAt: number
  blockedAt: number
}

/** The retention settings, or the defaults when the row is missing or odd. */
export async function retention(db: D1Database): Promise<HistoryRetention> {
  const row = await db
    .prepare(
      'SELECT long_ago_days longAgoDays,cleanup_order cleanupOrder,protected_workflows protectedWorkflows FROM history_retention WHERE id=1',
    )
    .first<RetentionRow>()
  if (!row) return { ...DEFAULT_RETENTION, cleanupOrder: [...DEFAULT_RETENTION.cleanupOrder] }
  let order: unknown
  let protectedIds: unknown
  try {
    order = JSON.parse(row.cleanupOrder)
  } catch {
    order = []
  }
  try {
    protectedIds = JSON.parse(row.protectedWorkflows)
  } catch {
    protectedIds = []
  }
  return {
    longAgoDays: isLongAgoDaysValid(row.longAgoDays)
      ? row.longAgoDays
      : DEFAULT_RETENTION.longAgoDays,
    cleanupOrder: isCleanupOrderValid(order) ? order : [...DEFAULT_RETENTION.cleanupOrder],
    protectedWorkflowIds: Array.isArray(protectedIds)
      ? protectedIds.filter((id): id is string => typeof id === 'string')
      : [],
  }
}

/**
 * Write the retention settings.
 *
 * The database has the last word on the day count: the CHECK constraint
 * rejects anything outside 30 to 180, so the worker cannot store one either.
 */
export async function saveRetention(
  db: D1Database,
  value: { longAgoDays: number; cleanupOrder: unknown; protectedWorkflowIds: unknown },
): Promise<HistoryRetention> {
  const order = isCleanupOrderValid(value.cleanupOrder) ? value.cleanupOrder : []
  const protectedIds = Array.isArray(value.protectedWorkflowIds)
    ? value.protectedWorkflowIds.filter((id): id is string => typeof id === 'string')
    : []
  await db
    .prepare(
      'UPDATE history_retention SET long_ago_days=?,cleanup_order=?,protected_workflows=? WHERE id=1',
    )
    .bind(value.longAgoDays, JSON.stringify(order), JSON.stringify(protectedIds))
    .run()
  return retention(db)
}

/** What the history weighs, in bytes. */
export async function historyBytes(db: D1Database): Promise<number> {
  const row = await db
    .prepare(
      `SELECT
         (SELECT coalesce(sum(length(title)+length(status)+length(CAST(estimate_minutes AS TEXT))
           +length(CAST(due_at AS TEXT))+length(coalesce(completed_at||'',''))
           +length(coalesce(activated_at||'',''))),0) FROM step_runs)
       + (SELECT coalesce(sum(length(status)+length(CAST(scheduled_start_at AS TEXT))
           +length(CAST(started_at AS TEXT))+length(coalesce(ended_at||'',''))),0) FROM runs)
       + (SELECT coalesce(sum(length(kind)+length(detail)),0) FROM workflow_changes) AS bytes`,
    )
    .first<{ bytes: number }>()
  return row?.bytes ?? 0
}

/**
 * Everything a cleanup pass could remove.
 *
 * A deleted workflow is one candidate: removing it takes its steps, its runs
 * and its change log with it, because those cascade. An active workflow's
 * oldest finished run is one candidate each.
 */
export async function cleanupItems(
  db: D1Database,
  settings: HistoryRetention,
  now: number,
): Promise<CleanupItem[]> {
  const items: CleanupItem[] = []
  const deleted = await db
    .prepare(
      `SELECT w.id workflowId,w.name workflowName,w.deleted_at deletedAt,
         (SELECT count(*) FROM runs r WHERE r.workflow_id=w.id) runCount,
         (SELECT min(r.scheduled_start_at) FROM runs r WHERE r.workflow_id=w.id) oldestAt,
         (SELECT coalesce(sum(length(s.title)+length(s.status)),0) FROM step_runs s
            JOIN runs r ON r.id=s.run_id WHERE r.workflow_id=w.id) stepBytes,
         (SELECT coalesce(sum(length(r.status)+length(CAST(r.scheduled_start_at AS TEXT))),0)
            FROM runs r WHERE r.workflow_id=w.id) runBytes,
         (SELECT coalesce(sum(length(c.kind)+length(c.detail)),0) FROM workflow_changes c
            WHERE c.workflow_id=w.id) changeBytes
       FROM workflows w WHERE w.deleted_at IS NOT NULL`,
    )
    .bind()
    .all<{
      workflowId: string
      workflowName: string
      deletedAt: number
      runCount: number
      oldestAt: number | null
      stepBytes: number
      runBytes: number
      changeBytes: number
    }>()
  for (const row of deleted.results) {
    items.push({
      group: groupForDeletion(row.deletedAt, now, settings.longAgoDays),
      label: row.workflowName,
      workflowId: row.workflowId,
      oldestAt: row.oldestAt ?? row.deletedAt,
      bytes: row.stepBytes + row.runBytes + row.changeBytes,
      runIds: [],
    })
  }
  const active = await db
    .prepare(
      `SELECT r.id runId,r.workflow_id workflowId,w.name workflowName,r.scheduled_start_at oldestAt,
         (SELECT coalesce(sum(length(s.title)+length(s.status)),0) FROM step_runs s WHERE s.run_id=r.id) bytes
         FROM runs r JOIN workflows w ON w.id=r.workflow_id
        WHERE w.deleted_at IS NULL AND r.status<>'running'`,
    )
    .bind()
    .all<{
      runId: string
      workflowId: string
      workflowName: string
      oldestAt: number
      bytes: number
    }>()
  for (const row of active.results) {
    items.push({
      group: 'active',
      label: `${row.workflowName} · ${new Date(row.oldestAt).toISOString().slice(0, 10)}`,
      workflowId: row.workflowId,
      oldestAt: row.oldestAt,
      bytes: row.bytes,
      runIds: [row.runId],
    })
  }
  return items
}

/** What one cleanup pass would remove, right now. */
export async function planFor(
  db: D1Database,
  settings: HistoryRetention,
  now: number,
): Promise<CleanupPlan> {
  const items = await cleanupItems(db, settings, now)
  return planCleanup(items, settings.cleanupOrder, settings.protectedWorkflowIds)
}

/**
 * Remove what the plan says.
 *
 * A deleted workflow goes whole, and its history cascades with it. An active
 * workflow loses only the runs the plan named, so the workflow itself keeps
 * working.
 */
export async function runCleanup(db: D1Database, plan: CleanupPlan): Promise<void> {
  const statements: D1PreparedStatement[] = []
  for (const item of plan.items) {
    if (item.group === 'active') {
      for (const runId of item.runIds)
        statements.push(db.prepare('DELETE FROM runs WHERE id=?').bind(runId))
    } else {
      statements.push(db.prepare('DELETE FROM workflows WHERE id=?').bind(item.workflowId))
    }
  }
  if (statements.length) await db.batch(statements)
}

/** The budget as it stands: the size, the state and the settings. */
export async function historyStatus(db: D1Database): Promise<HistoryStatus> {
  const [usedBytes, settings, budget] = await Promise.all([
    historyBytes(db),
    retention(db),
    budgetRow(db),
  ])
  return {
    budgetBytes: HISTORY_BUDGET_BYTES,
    usedBytes,
    state: budgetState(usedBytes),
    retention: settings,
    blocked: Boolean(budget?.blocked),
  }
}

async function budgetRow(db: D1Database): Promise<BudgetRow | null> {
  return db
    .prepare(
      'SELECT used_bytes usedBytes,state,warned,blocked,checked_at checkedAt,blocked_at blockedAt FROM history_budget WHERE id=1',
    )
    .first<BudgetRow>()
}

/** A row in the notification centre, for the bell to show. */
async function notify(
  db: D1Database,
  now: number,
  type: string,
  detail: string,
  dedupeKey: string,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO notification_log(id,dedupe_key,type,channel,status,created_at,detail)
       VALUES(?,?,?,'in_app','pending',?,?) ON CONFLICT(dedupe_key) DO NOTHING`,
    )
    .bind(crypto.randomUUID(), dedupeKey, type, now, detail)
    .run()
}

/**
 * The scheduled check (KAN-68).
 *
 * It measures the history, warns once at 80% and once at 90%, and at 100% it
 * runs a cleanup pass. When nothing can be freed the worker stops writing
 * new history and says so, once a day, until it is resolved.
 */
export async function budgetCheck(db: D1Database, now: number): Promise<void> {
  const row = await budgetRow(db)
  if (!row) return
  if (now - row.checkedAt < CHECK_INTERVAL_MS) return
  const settings = await retention(db)
  await evaluateBudget(db, now, await historyBytes(db), settings)
}

/**
 * What to do about a history of a known size.
 *
 * Kept apart from the measuring, so the decision can be exercised without
 * a hundred megabytes of history in the test.
 */
export async function evaluateBudget(
  db: D1Database,
  now: number,
  usedBytes: number,
  settings: HistoryRetention,
): Promise<void> {
  const row = await budgetRow(db)
  if (!row) return
  const state = budgetState(usedBytes)
  const warned: string[] = JSON.parse(row.warned || '[]')

  if (state === 'full') {
    const plan = await planFor(db, settings, now)
    if (plan.blocked) {
      // Nothing can be freed. Say so once a day, and stop writing history.
      if (now - row.blockedAt >= DAY_MS) {
        await notify(
          db,
          now,
          'history_blocked',
          'History is full and nothing can be cleaned up. Protect fewer workflows, or change the cleanup order.',
          `history_blocked:${Math.floor(now / DAY_MS)}`,
        )
        await db
          .prepare(
            'UPDATE history_budget SET used_bytes=?,state=?,blocked=1,checked_at=?,blocked_at=? WHERE id=1',
          )
          .bind(usedBytes, state, now, now)
          .run()
        return
      }
      await db
        .prepare('UPDATE history_budget SET used_bytes=?,state=?,blocked=1,checked_at=? WHERE id=1')
        .bind(usedBytes, state, now)
        .run()
      return
    }
    await runCleanup(db, plan)
    const removed = plan.items.map((item) => item.label).join(', ')
    await notify(
      db,
      now,
      'history_cleanup',
      `Freed ${formatBytes(plan.bytes)} of history: ${removed}`,
      `history_cleanup:${now}`,
    )
    await db
      .prepare('UPDATE history_budget SET used_bytes=?,state=?,blocked=0,checked_at=? WHERE id=1')
      .bind(usedBytes, state, now)
      .run()
    return
  }

  if ((state === 'warning' || state === 'critical') && !warned.includes(state)) {
    await notify(
      db,
      now,
      'history_warning',
      `History is at ${formatBytes(usedBytes)} of ${formatBytes(HISTORY_BUDGET_BYTES)}.`,
      `history_warning:${state}`,
    )
    warned.push(state)
  }
  await db
    .prepare(
      'UPDATE history_budget SET used_bytes=?,state=?,warned=?,blocked=0,checked_at=? WHERE id=1',
    )
    .bind(usedBytes, state, JSON.stringify(warned), now)
    .run()
}

/** Whether new history may be written right now. */
export async function historyBlocked(db: D1Database): Promise<boolean> {
  const row = await budgetRow(db)
  return Boolean(row?.blocked)
}
