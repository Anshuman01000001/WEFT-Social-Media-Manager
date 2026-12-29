import type { Env } from './env'

/**
 * Sending mail through the Gmail API.
 *
 * The Worker cannot open a raw SMTP connection to Gmail: the runtime drops
 * the socket as soon as TLS is involved, before the server sends anything.
 * The Gmail API is plain HTTPS, so it works from a Worker the way any other
 * request does.
 */

/** One letter to send. */
export interface Letter {
  id: string
  recipient: string | null
  type: string
  workflow: string | null
  step: string | null
  deadline: number | null
  attempts: number
}

/** The subject, and the heading of the body. */
export function messageTitle(type: string): string {
  if (type === 'test') return 'Test email'
  if (type === 'run_started') return 'Workflow started'
  return 'Step overdue'
}

/** The body of the letter. */
export function messageBody(letter: Letter): string {
  return [
    messageTitle(letter.type),
    letter.workflow,
    letter.step,
    letter.deadline ? new Date(letter.deadline).toISOString() : null,
  ]
    .filter(Boolean)
    .join('\n')
}

/** base64url, which is how the Gmail API wants a raw message. */
export function base64url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** The message as Gmail wants it: raw RFC 822, base64url encoded. */
export function rawMessage(from: string, letter: Letter): string {
  const lines = [
    `To: ${letter.recipient}`,
    `From: ${from}`,
    `Subject: WEFT · ${messageTitle(letter.type)}`,
    `Message-ID: <weft-${letter.id}@weft.local>`,
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    messageBody(letter),
  ]
  return base64url(new TextEncoder().encode(lines.join('\r\n')))
}

interface Token {
  value: string
  expiresAt: number
}

let cachedToken: Token | null = null

/** Forget the access token, so the next letter fetches a new one. */
export function resetToken(): void {
  cachedToken = null
}

/**
 * An access token for the Gmail API, made from the refresh token.
 *
 * The token is kept for as long as it lasts, so a burst of letters costs
 * one refresh rather than one each.
 */
export async function accessToken(env: Env, now: number): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > now + 60_000) return cachedToken.value
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      // These three are copied by hand out of the Google Cloud console, and
      // a stray newline in a client id is answered with "The OAuth client
      // was not found", which looks like a wrong credential and is not.
      refresh_token: env.GMAIL_REFRESH_TOKEN.trim(),
      client_id: env.GMAIL_CLIENT_ID.trim(),
      client_secret: env.GMAIL_CLIENT_SECRET.trim(),
    }),
  })
  if (!response.ok) throw new Error('Gmail refused the refresh token: ' + (await response.text()))
  const body = (await response.json()) as { access_token: string; expires_in: number }
  cachedToken = { value: body.access_token, expiresAt: now + body.expires_in * 1000 }
  return body.access_token
}

/**
 * The mailer: a function the outbox calls with one letter.
 *
 * It throws when the message cannot be sent, and the outbox records why.
 */
export function gmail(env: Env) {
  return async (letter: Letter, now: number): Promise<void> => {
    if (env.DEMO_TIME_SCALE || !env.GMAIL_REFRESH_TOKEN || !env.MAIL_FROM || !letter.recipient)
      throw new Error('Mail unavailable')
    const access = await accessToken(env, now)
    const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + access, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw: rawMessage(env.MAIL_FROM.trim(), letter) }),
    })
    if (!response.ok)
      throw new Error(
        'Gmail refused the message: ' + response.status + ' ' + (await response.text()),
      )
  }
}
