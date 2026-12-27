import type { CompleteStepResult, MailSettings, Snapshot } from '@weft/shared'
import { Notification, app, powerMonitor } from 'electron'
import type { StateBridge } from './stateBridge'

export function connectCloud(bridge: StateBridge) {
  const base = process.env['WEFT_API_URL']
  const key = process.env['WEFT_API_KEY']
  const url = base ? URL.parse(base) : null
  const local =
    !app.isPackaged &&
    url?.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  const configured = url && key && (url.protocol === 'https:' || local)
  let lastSyncAt: number | null = null
  async function request<T>(path: string, body?: unknown): Promise<T> {
    if (!configured || !url) throw new Error('Worker unavailable')
    const response = await fetch(new URL(path, url.origin), {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : null,
    })
    if (!response.ok && response.status !== 409) throw new Error('Request failed')
    return (await response.json()) as T
  }
  // A dropped acknowledgement should retry the write without another OS toast.
  const awaitingShow = new Set<string>()
  const shown = new Set<string>()
  const ack = async (ids: string[]) => {
    if (ids.length) await request('/notifications/ack', { ids })
  }
  function showOS(snapshot: Snapshot) {
    if (!Notification.isSupported()) return
    const pending = new Set(
      snapshot.notifications.filter((n) => n.channel === 'os' && n.pending).map((n) => n.id),
    )
    for (const id of shown) if (!pending.has(id)) shown.delete(id)
    if (shown.size) void ack([...shown]).catch(() => undefined)
    for (const item of snapshot.notifications) {
      if (item.channel !== 'os' || !item.pending) continue
      if (shown.has(item.id) || awaitingShow.has(item.id)) continue
      awaitingShow.add(item.id)
      const note = new Notification({
        title: item.workflow,
        body: item.step ? item.step + ' is overdue.' : 'Workflow started.',
      })
      note.once('failed', () => awaitingShow.delete(item.id))
      note.once('show', () => {
        awaitingShow.delete(item.id)
        shown.add(item.id)
        void ack([item.id]).catch(() => undefined)
      })
      note.show()
    }
  }
  let polling = false
  let again = false
  async function poll() {
    if (polling) {
      again = true
      return
    }
    polling = true
    try {
      const snapshot = await request<Snapshot>('/state')
      if (!Array.isArray(snapshot.notifications) || !Array.isArray(snapshot.runs))
        throw new Error('Invalid snapshot')
      lastSyncAt = Date.now()
      bridge.publishState(snapshot)
      bridge.publishConnection({ status: 'live', lastSyncAt })
      showOS(snapshot)
    } catch {
      bridge.publishConnection({
        status: 'offline',
        lastSyncAt,
        message: configured
          ? 'Unable to sync. Retrying automatically.'
          : 'Set WEFT_API_URL and WEFT_API_KEY in the desktop environment.',
      })
    } finally {
      polling = false
      if (again) {
        again = false
        void poll()
      }
    }
  }
  void poll()
  if (configured) {
    const timer = setInterval(() => void poll(), 15000)
    app.on('browser-window-focus', poll)
    powerMonitor.on('resume', poll)
    app.once('will-quit', () => clearInterval(timer))
  }
  return {
    ack,
    async complete(id: string) {
      const result = await request<CompleteStepResult>(
        '/step-runs/' + encodeURIComponent(id) + '/complete',
        {},
      )
      void poll()
      return result
    },
    async settings(value: MailSettings, test: boolean) {
      const { ok } = await request<{ ok: boolean }>(test ? '/test-email' : '/settings', value)
      if (!test) await poll()
      return ok
    },
  }
}
