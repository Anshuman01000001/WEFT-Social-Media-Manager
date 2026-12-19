import type { Env } from './env'

/**
 * The worker's entry point.
 *
 * Two kinds of event arrive here:
 *   - `fetch`     the desktop app asking for state, or sending a command
 *   - `scheduled` the Cron Trigger firing once a minute
 *
 * The worker is the only writer. The desktop app is a client.
 */
export default {
  async fetch(request: Request, _env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (request.method === 'GET' && url.pathname === '/health') {
      return Response.json({ ok: true, service: 'weft-worker' })
    }

    return new Response('Not found', { status: 404 })
  },

  async scheduled(
    _controller: ScheduledController,
    _env: Env,
    _ctx: ExecutionContext,
  ): Promise<void> {
    // The tick goes here, in one transaction:
    //   1. open every run that is due, and advance the schedule
    //   2. mark overdue steps and activate the next one
    //   3. flush the notification outbox
    //
    // The unique keys on runs and notification_log are what make a repeated
    // tick harmless.
  },
} satisfies ExportedHandler<Env>
