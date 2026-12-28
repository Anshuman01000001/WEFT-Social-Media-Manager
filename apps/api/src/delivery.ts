import type { MailSettings } from '@weft/shared'
import type { Letter } from './gmail'

export async function preferences(db: D1Database): Promise<MailSettings> {
  const row = await db
    .prepare('SELECT value FROM settings WHERE key=?')
    .bind('mail')
    .first<{ value: string }>()
  return row ? JSON.parse(row.value) : { recipientEmail: '', rewardThresholdRatio: 0.3 }
}

/**
 * Why a delivery failed, in one line.
 *
 * The whole message matters: Gmail says one thing for a bad recipient and
 * another for a revoked token, and without it every failure looks the same.
 */
export function errorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err)
  return message.length > 200 ? message.slice(0, 200) : message
}

// Claim before network I/O. The attempt number fences stale senders after a crash.
export async function flushEmail(
  db: D1Database,
  now: number,
  send: (letter: Letter, now: number) => Promise<void>,
  onlyId: string | null = null,
) {
  const { results } = await db
    .prepare(
      `SELECT n.id,n.recipient,n.type,n.attempts,w.name workflow,s.title step,coalesce(s.due_at,r.scheduled_start_at) deadline
 FROM notification_log n LEFT JOIN runs r ON n.run_id=r.id LEFT JOIN workflows w ON w.id=r.workflow_id LEFT JOIN step_runs s ON n.step_run_id=s.id
 WHERE n.channel='email' AND n.status='pending' AND n.next_attempt_at<=? AND (? IS NULL OR n.id=?) ORDER BY n.next_attempt_at,n.created_at LIMIT 10`,
    )
    .bind(now, onlyId, onlyId)
    .all<Letter>()
  if (!results.length) return false
  const settings = await preferences(db)
  let sent = false
  for (const letter of results) {
    const attempt = letter.attempts + 1
    const recipient = letter.recipient ?? settings.recipientEmail
    const claim = await db
      .prepare(
        `UPDATE notification_log SET attempts=?,next_attempt_at=?,recipient=?
 WHERE id=? AND attempts=? AND status='pending' AND next_attempt_at<=?`,
      )
      .bind(attempt, now + 120000, recipient || null, letter.id, letter.attempts, now)
      .run()
    if (!claim.meta.changes) continue
    try {
      await send({ ...letter, recipient }, now)
    } catch (err) {
      await db
        .prepare(
          'UPDATE notification_log SET status=?,error=?,next_attempt_at=? WHERE id=? AND attempts=?',
        )
        .bind(
          attempt >= 3 ? 'failed' : 'pending',
          errorMessage(err),
          now + 60000 * 2 ** (attempt - 1),
          letter.id,
          attempt,
        )
        .run()
      continue
    }
    await db
      .prepare(
        "UPDATE notification_log SET status='sent',sent_at=?,error=NULL WHERE id=? AND attempts=?",
      )
      .bind(now, letter.id, attempt)
      .run()
    sent = true
  }
  return sent
}
