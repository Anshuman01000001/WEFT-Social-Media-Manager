import { api } from './api'
import { flushEmail } from './delivery'
import { gmail } from './gmail'
import { clockConfigFrom, clockFor } from './clock'
import { tick } from './scheduler'
import { budgetCheck, historyBlocked } from './history'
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
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (request.method === 'GET' && url.pathname === '/health') {
      return Response.json({ ok: true, service: 'weft-worker' })
    }

    // The clock the worker runs on, so the app draws countdowns on the same
    // one: { scale, origin, now }. Real time unless demo mode is on.
    if (request.method === 'GET' && url.pathname === '/clock') {
      const config = clockConfigFrom(env)
      const now = clockFor(env).now()
      return Response.json({ ...config, now }, { headers: { 'cache-control': 'no-store' } })
    }

    if (
      ['/state', '/notifications/ack', '/settings', '/test-email'].includes(url.pathname) ||
      url.pathname.startsWith('/step-runs/') ||
      url.pathname.startsWith('/workflows') ||
      url.pathname.startsWith('/history/')
    )
      return api(request, env, clockFor(env).now())
    return new Response('Not found', { status: 404 })
  },

  async scheduled(
    _controller: ScheduledController,
    env: Env,
    _ctx: ExecutionContext,
  ): Promise<void> {
    const now = clockFor(env).now()
    // The history budget is measured hourly; the tick honours what it found.
    await budgetCheck(env.DB, now)
    await tick(env.DB, now, clockConfigFrom(env).scale, await historyBlocked(env.DB))
    if (!env.DEMO_TIME_SCALE) await flushEmail(env.DB, now, gmail(env))
  },
} satisfies ExportedHandler<Env>
