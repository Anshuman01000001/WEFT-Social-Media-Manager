import { notificationsPaused, setCount } from './tray'
import { text } from './text'
import { loadConnection, remember } from './credentials'
import { credentials, readCache, writeCache } from './storage'
import type {
  CleanupPlan,
  HistoryRetention,
  HistoryStatus,
  SaveWorkflowResult,
  UsagePage,
  WorkflowDraft,
  WriteResult,
  CompleteStepResult,
  MailSettings,
  Snapshot,
} from '@weft/shared'
import { Notification, app, powerMonitor } from 'electron'
import type { StateBridge } from './stateBridge'

export function connectCloud(bridge: StateBridge, showLive: (runId?: string) => void) {
  const dir = app.getPath('userData')
  const { pair: initial, pinned } = loadConnection()
  let pair = initial
  const cached = pair ? readCache(dir, pair) : null
  let lastSyncAt = cached?.lastSyncAt ?? null
  if (cached) bridge.publishState(cached.state)
  async function request<T>(
    path: string,
    body?: unknown,
    method = body ? 'POST' : 'GET',
    account = pair,
  ): Promise<T> {
    if (!account) throw new Error('Worker unavailable')
    const response = await fetch(new URL(path, account.origin), {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
      headers: { Authorization: 'Bearer ' + account.key, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : null,
    })
    if (!response.ok && ![409, 400].includes(response.status)) throw new Error('Request failed')
    return (await response.json()) as T
  }
  // A dropped acknowledgement should retry the write without another OS toast.
  const awaitingShow = new Set<string>()
  const shown = new Set<string>()
  const ack = async (ids: string[]) => {
    if (ids.length) await request('/notifications/ack', { ids })
  }
  function showOS(snapshot: Snapshot) {
    setCount(snapshot.runs.length)
    if (notificationsPaused() || !Notification.isSupported()) return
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
        body: item.step ? text().overdue(item.step) : text().started,
      })
      note.on('click', () => showLive(item.runId))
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
    if (!pair) return
    const account = pair
    if (polling) {
      again = true
      return
    }
    polling = true
    try {
      const snapshot = await request<Snapshot>('/state')
      if (account !== pair) return
      if (!Array.isArray(snapshot.notifications) || !Array.isArray(snapshot.runs))
        throw new Error('Invalid snapshot')
      lastSyncAt = Date.now()
      writeCache(dir, account, { state: snapshot, lastSyncAt })
      bridge.publishState(snapshot)
      bridge.publishConnection({ status: 'live', lastSyncAt })
      showOS(snapshot)
    } catch {
      if (account !== pair) return
      bridge.publishConnection({
        status: 'offline',
        lastSyncAt,
        reason: 'sync-failed',
      })
    } finally {
      polling = false
      if (again) {
        again = false
        void poll()
      }
    }
  }
  if (pair) void poll()
  else
    bridge.publishConnection({
      status: 'offline',
      lastSyncAt: null,
      reason: 'needs-setup',
    })

  const timer = setInterval(() => void poll(), 15000)
  app.on('browser-window-focus', poll)
  powerMonitor.on('resume', poll)
  app.once('will-quit', () => clearInterval(timer))
  async function write<T>(path: string, method: string, body?: unknown) {
    const result = await request<T>(path, body, method)
    await poll()
    return result
  }
  return {
    history: (id: string, status: string, offset: number) =>
      request<UsagePage>(
        '/history/' +
          encodeURIComponent(id) +
          '?' +
          new URLSearchParams({ status, offset: String(offset) }),
      ),
    async setup(base: string, key: string) {
      // The environment pinned the Worker this app was launched with. A
      // connection made here cannot replace it without silently ignoring
      // the address the app was started with.
      if (pinned) return 'pinned'
      const candidate = credentials(base, key, app.isPackaged)
      if (!candidate) return 'invalid'
      const state = await request<Snapshot>('/state', undefined, 'GET', candidate)
      if (!Array.isArray(state?.workflows) || !Array.isArray(state?.notifications)) return 'invalid'
      if (!remember(candidate)) return 'locked'
      pair = candidate
      lastSyncAt = Date.now()
      writeCache(dir, candidate, { lastSyncAt, state })
      bridge.publishState(state)
      bridge.publishConnection({ status: 'live', lastSyncAt })
      showOS(state)
      return 'connected'
    },
    /** Which Worker the app is talking to, for the settings screen. */
    target: () => ({ origin: pair?.origin ?? null, pinned }),
    historyStatus: () => request<HistoryStatus>('/history/retention'),
    saveHistoryRetention: (value: HistoryRetention) =>
      request<{ ok: boolean }>('/history/retention', value, 'PUT'),
    cleanupHistory: (mode: 'preview' | 'run') =>
      request<CleanupPlan>(
        '/history/cleanup' + (mode === 'preview' ? '/preview' : ''),
        mode === 'run' ? {} : undefined,
      ),
    save: (draft: WorkflowDraft) =>
      write<SaveWorkflowResult>(
        draft.id ? '/workflows/' + encodeURIComponent(draft.id) : '/workflows',
        draft.id ? 'PUT' : 'POST',
        draft,
      ),
    archive: (id: string, restore: boolean) =>
      write<WriteResult>(
        '/workflows/' + encodeURIComponent(id) + (restore ? '/restore' : ''),
        restore ? 'POST' : 'DELETE',
      ),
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
