/**
 * Everything the worker has: its bindings and its secrets, in one type.
 *
 * `Env` is the sum of the bindings declared in `wrangler.toml` and the
 * values set with `wrangler secret put`. Keep it in step with both - if the
 * typecheck passes, the two agree.
 */
export interface Env {
  /** The D1 database. The source of truth for the whole app. */
  DB: D1Database
  /** Shared secret the desktop app presents as a bearer token. */
  API_KEY: string
  /** The Gmail account that sends the notification email. */
  SMTP_USER: string
  /** The Gmail App Password for that account. */
  SMTP_APP_PASSWORD: string
}
