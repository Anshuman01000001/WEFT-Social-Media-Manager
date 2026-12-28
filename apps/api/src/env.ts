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
  /** The Gmail account the messages are sent from. */
  MAIL_FROM: string
  /** The OAuth client id of the Google Cloud project. */
  GMAIL_CLIENT_ID: string
  /** The OAuth client secret of the Google Cloud project. */
  GMAIL_CLIENT_SECRET: string
  /** The long-lived token that lets the Worker act as that account. */
  GMAIL_REFRESH_TOKEN: string
  /**
   * Demo mode only: how many times faster than real time the clock runs.
   * Set under `[env.demo]` in wrangler.toml and nowhere else, so the
   * deployed worker never has it and always runs on real time.
   */
  DEMO_TIME_SCALE?: string
  /**
   * Demo mode only: the epoch millisecond demo time starts from. Passed by
   * `pnpm dev:demo` as the moment you start it.
   */
  DEMO_ORIGIN?: string
}
