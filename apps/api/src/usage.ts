import type { UsagePage, UsageRun } from '@weft/shared'

const fields = `r.workflow_id workflowId,r.started_at startedAt,r.ended_at endedAt,
 r.scheduled_start_at scheduledStartAt,r.status,
 (SELECT max(due_at) FROM step_runs s WHERE s.run_id=r.id)-r.scheduled_start_at duration`

export async function latestRuns(db: D1Database) {
  return (
    await db
      .prepare(
        `SELECT ${fields} FROM workflows w JOIN runs r ON r.id=(
 SELECT id FROM runs WHERE workflow_id=w.id ORDER BY scheduled_start_at DESC LIMIT 1)`,
      )
      .bind()
      .all<UsageRun>()
  ).results
}

export async function history(
  db: D1Database,
  id: string,
  params: URLSearchParams,
): Promise<UsagePage> {
  const status = params.get('status') || 'all'
  const offset = Number(params.get('offset'))
  const stats = await db
    .prepare(
      `SELECT count(*) total,count(CASE WHEN status='completed' THEN 1 END) passed,
 count(CASE WHEN status='timed_out' THEN 1 END) failed,avg(ended_at-started_at) average FROM runs WHERE workflow_id=?`,
    )
    .bind(id)
    .first<UsagePage['stats']>()
  if (!stats) throw Error('No run summary')
  const { results } = await db
    .prepare(
      `WITH ordered AS (
 SELECT r.*,row_number() OVER (ORDER BY scheduled_start_at) sequence FROM runs r WHERE workflow_id=?
 ) SELECT ${fields},r.sequence FROM ordered r WHERE (?='all' OR r.status=?) ORDER BY r.sequence DESC LIMIT 51 OFFSET ?`,
    )
    .bind(id, status, status, Number.isSafeInteger(offset) && offset >= 0 ? offset : 0)
    .all<UsagePage['runs'][number]>()
  return { stats, runs: results.slice(0, 50), more: results.length > 50 }
}
