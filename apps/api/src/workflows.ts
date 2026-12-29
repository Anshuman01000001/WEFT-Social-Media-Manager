import {
  checkDraft,
  describeChanges,
  type WorkflowDraft,
  type Workflow,
  type Step,
  type ChangeEntry,
  type RejectionCode,
} from '@weft/shared'

function valid(value: unknown): value is WorkflowDraft {
  if (!value || typeof value !== 'object') return false
  const d = value as Partial<WorkflowDraft>
  return (
    (d.id === null || typeof d.id === 'string') &&
    typeof d.name === 'string' &&
    typeof d.color === 'string' &&
    /^#[\da-f]{6}$/i.test(d.color) &&
    typeof d.icon === 'string' &&
    (d.tag === null || typeof d.tag === 'string') &&
    typeof d.isActive === 'boolean' &&
    Number.isSafeInteger(d.nextStartAt) &&
    Number.isSafeInteger(d.loopIntervalMinutes) &&
    Array.isArray(d.steps) &&
    d.steps.every(
      (s) =>
        s &&
        typeof s.title === 'string' &&
        (s.id === null || typeof s.id === 'string') &&
        Number.isSafeInteger(s.estimateMinutes),
    )
  )
}
const reject = (code: RejectionCode, message: string, status = 400) =>
  Response.json({ ok: false, reason: 'rejected', code, message }, { status })
const conflict = () =>
  reject('workflow-conflict', 'Workflow changed or unavailable. Refresh and try again.', 409)

export async function workflowRequest(req: Request, db: D1Database, now: number) {
  const path = new URL(req.url).pathname
  const match = /^\/workflows(?:\/([\w-]+)(\/restore)?)?$/.exec(path)
  if (!match) return reject('invalid-request', 'Invalid workflow.')
  const [, id, restore] = match
  const archive = req.method === 'DELETE'
  if (req.method !== (restore || !id ? 'POST' : archive ? 'DELETE' : 'PUT'))
    return reject('invalid-request', 'Invalid workflow.')
  const raw = id
    ? await db
        .prepare(
          `SELECT id,name,color,icon,tag,is_active isActive,next_start_at nextStartAt,loop_interval_minutes loopIntervalMinutes,
 created_at createdAt,updated_at updatedAt,deleted_at deletedAt FROM workflows WHERE id=?`,
        )
        .bind(id)
        .first<Workflow>()
    : null
  const before = raw ? { ...raw, isActive: Boolean(raw.isActive) } : null
  if (id && (!before || Boolean(restore) !== (before.deletedAt !== null))) return conflict()
  const workflowId = id ?? crypto.randomUUID()
  const updatedAt = Math.max(now, (before?.updatedAt ?? 0) + 1)
  const writes: D1PreparedStatement[] = []
  const queue = (sql: string, ...args: unknown[]) => writes.push(db.prepare(sql).bind(...args))
  let entries: ChangeEntry[]
  let steps: Step[] | undefined
  if ((archive || restore) && before) {
    queue(
      'UPDATE workflows SET deleted_at=?,updated_at=? WHERE id=? AND updated_at=?',
      archive ? now : null,
      updatedAt,
      workflowId,
      before.updatedAt,
    )
    entries = [
      {
        kind: archive ? 'workflow_deleted' : 'workflow_restored',
        detail: { name: before.name },
        stepId: null,
      },
    ]
  } else {
    const draft = await req.json().catch(() => null)
    if (!valid(draft) || draft.id !== (id ?? null))
      return reject('invalid-draft', 'Invalid workflow.')
    const problem = checkDraft(draft, { now, savedNextStartAt: before?.nextStartAt }).problems[0]
    if (problem) return reject('invalid-draft', problem.message)
    const old = before
      ? (
          await db
            .prepare(
              'SELECT id,workflow_id workflowId,position,title,estimate_minutes estimateMinutes FROM steps WHERE workflow_id=? ORDER BY position',
            )
            .bind(id)
            .all<Step>()
        ).results
      : []
    const existing = new Set(old.map((s) => s.id))
    const ids = draft.steps.flatMap((s) => (s.id === null ? [] : [s.id]))
    if (new Set(ids).size !== ids.length) return reject('invalid-draft', 'Invalid workflow.')
    const restored = ids.filter((key) => !existing.has(key))
    if (restored.length) {
      const allowed = await db
        .prepare(
          "SELECT DISTINCT step_id FROM workflow_changes WHERE workflow_id=? AND kind='step_removed' AND step_id IN (SELECT value FROM json_each(?))",
        )
        .bind(workflowId, JSON.stringify(restored))
        .all()
      if (allowed.results.length !== restored.length)
        return reject('invalid-draft', 'Invalid workflow.')
    }
    const workflow: Workflow = {
      ...draft,
      id: workflowId,
      name: draft.name.trim(),
      tag: draft.tag?.trim() ?? null,
      deletedAt: null,
      createdAt: before?.createdAt ?? now,
      updatedAt,
    }
    steps = draft.steps.map((s, i) => ({
      ...s,
      id: s.id ?? crypto.randomUUID(),
      workflowId,
      title: s.title.trim(),
      position: i + 1,
    }))
    entries = describeChanges(before ? { workflow: before, steps: old } : null, { workflow, steps })
    for (const entry of entries)
      if (entry.kind === 'step_added' && entry.stepId && restored.includes(entry.stepId))
        entry.detail.restored = true
    if (!entries.length) return Response.json({ ok: true, workflowId })
    const fields = [
      workflow.name,
      workflow.color,
      workflow.icon,
      workflow.tag,
      Number(workflow.isActive),
      workflow.nextStartAt,
      workflow.loopIntervalMinutes,
      updatedAt,
      workflowId,
    ]
    if (before)
      queue(
        `UPDATE workflows SET name=?,color=?,icon=?,tag=?,is_active=?,next_start_at=?,loop_interval_minutes=?,updated_at=?
 WHERE id=? AND updated_at=? AND next_start_at=?`,
        ...fields,
        before.updatedAt,
        before.nextStartAt,
      )
    else
      queue(
        'INSERT INTO workflows(name,color,icon,tag,is_active,next_start_at,loop_interval_minutes,updated_at,id,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        ...fields,
        now,
      )
  }
  // Only the winning edit records a log. Its unique ID guards the rest of this atomic batch.
  const changes = entries.map((entry) => ({ ...entry, id: crypto.randomUUID() }))
  queue(
    `INSERT INTO workflow_changes(id,workflow_id,at,kind,step_id,detail)
 SELECT value->>'id',?,?,value->>'kind',value->>'stepId',value->'detail' FROM json_each(?) WHERE changes()=1`,
    workflowId,
    now,
    JSON.stringify(changes),
  )
  if (steps) {
    const guard = 'EXISTS(SELECT 1 FROM workflow_changes WHERE id=?)'
    const token = changes[0]?.id
    // Move existing positions aside so swaps preserve step IDs and run references.
    queue('UPDATE steps SET position=-position WHERE workflow_id=? AND ' + guard, workflowId, token)
    queue(
      `INSERT INTO steps(id,workflow_id,position,title,estimate_minutes)
 SELECT value->>'id',?,value->>'position',value->>'title',value->>'estimateMinutes' FROM json_each(?) WHERE ${guard}
 ON CONFLICT(id) DO UPDATE SET position=excluded.position,title=excluded.title,estimate_minutes=excluded.estimate_minutes WHERE steps.workflow_id=excluded.workflow_id`,
      workflowId,
      JSON.stringify(steps),
      token,
    )
    queue('DELETE FROM steps WHERE workflow_id=? AND position<0 AND ' + guard, workflowId, token)
  }
  const [result] = await db.batch(writes)
  return result?.meta.changes ? Response.json({ ok: true, workflowId }) : conflict()
}
