import type { MailSettings } from '@weft/shared'
import type { Env } from './env'

export async function preferences(db: D1Database): Promise<MailSettings> {
  const row = await db
    .prepare('SELECT value FROM settings WHERE key=?')
    .bind('mail')
    .first<{ value: string }>()
  return row ? JSON.parse(row.value) : { recipientEmail: '', rewardThresholdRatio: 0.3 }
}
interface Letter {
  id: string
  recipient: string | null
  type: string
  workflow: string | null
  step: string | null
  deadline: number | null
  attempts: number
}
/**
 * The App Password as Gmail expects it: sixteen characters, no spaces.
 *
 * Google shows an App Password as four groups of four with spaces between
 * them, and people paste it exactly as shown. The spaces are only there to
 * be read, so they are removed before the password is used.
 */
export function appPassword(value: string): string {
  return value.replace(/\s+/g, '')
}

/**
 * Why a delivery failed, in one line.
 *
 * The whole message matters: Gmail says "535-5.7.8 Username and Password
 * not accepted" for a wrong App Password, and something different again for
 * an account that has none. Without it, every failure looks the same.
 */
export function errorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err)
  return message.length > 200 ? message.slice(0, 200) : message
}

/**
 * How the mailer reaches Gmail.
 *
 * Port 587 with STARTTLS, not port 465 with implicit TLS. The Workers
 * runtime refuses an implicit TLS connection to a resolved address - it
 * fails with "proxy request failed, cannot connect to the specified
 * address" before the handshake - while an explicit STARTTLS upgrade goes
 * through. Gmail offers both.
 */
export function transportOptions(env: Env, type = 'notification') {
  return {
    host: 'smtp.gmail.com',
    port: 587,
    secure: false,
    requireTLS: true,
    auth: { user: env.SMTP_USER, pass: appPassword(env.SMTP_APP_PASSWORD) },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    // The SMTP conversation, in the Worker logs. It shows which step the
    // connection reached, which is the only way to tell a broken handshake
    // from a refused password. nodemailer hides the credentials; the message
    // text is not hidden, so it is logged for a test mail and for whatever
    // SMTP_DEBUG asks for, and not otherwise.
    logger: Boolean(env.SMTP_DEBUG) || type === 'test',
  }
}

export function smtp(env: Env) {
  return async (letter: Letter) => {
    if (env.DEMO_TIME_SCALE || !env.SMTP_USER || !env.SMTP_APP_PASSWORD || !letter.recipient)
      throw new Error('Mail unavailable')
    const { createTransport } = await import('nodemailer')
    const transport = createTransport(transportOptions(env, letter.type))
    const title =
      letter.type === 'test'
        ? 'Test email'
        : letter.type === 'run_started'
          ? 'Workflow started'
          : 'Step overdue'
    const text = [
      title,
      letter.workflow,
      letter.step,
      letter.deadline ? new Date(letter.deadline).toISOString() : null,
    ]
      .filter(Boolean)
      .join('\n')
    await transport.sendMail({
      from: env.SMTP_USER,
      to: letter.recipient,
      messageId: '<weft-' + letter.id + '@weft.local>',
      subject: 'WEFT · ' + title,
      text,
    })
  }
}

// Claim before network I/O. The attempt number fences stale senders after a crash.
export async function flushEmail(
  db: D1Database,
  now: number,
  send: (letter: Letter) => Promise<void>,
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
      await send({ ...letter, recipient })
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
