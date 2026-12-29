import { it, expect, vi, beforeEach, afterEach } from 'vitest'
import type * as Storage from './storage'

const mocks = vi.hoisted(() => ({
  loadConnection: vi.fn(),
  remember: vi.fn(),
  writeCache: vi.fn(),
}))

vi.mock('electron', () => ({
  app: {
    getPath: () => '/tmp/weft-cloud-test',
    on: vi.fn(),
    once: vi.fn(),
    isPackaged: false,
  },
  Notification: { isSupported: () => false },
  powerMonitor: { on: vi.fn() },
}))

vi.mock('./credentials', () => ({
  loadConnection: () => mocks.loadConnection(),
  remember: (pair: unknown) => mocks.remember(pair),
}))

vi.mock('./tray', () => ({ setCount: vi.fn(), notificationsPaused: () => false }))

vi.mock('./storage', async () => {
  // The real `credentials()` so the rules it enforces are the ones under test.
  const actual = await vi.importActual<typeof Storage>('./storage')
  return {
    ...actual,
    readCache: () => null,
    writeCache: (...args: unknown[]) => mocks.writeCache(...args),
  }
})

import { connectCloud } from './cloud'

const snapshot = {
  clock: { scale: 1, origin: 0 },
  latest: [],
  archived: [],
  changes: [],
  generatedAt: 1,
  workflows: [],
  steps: [],
  runs: [],
  stepRuns: [],
  settings: { launchAtLogin: false, recipientEmail: '', rewardThresholdRatio: 0.3 },
  notifications: [],
}

function bridge() {
  return { publishState: vi.fn(), publishConnection: vi.fn() }
}

beforeEach(() => {
  // The Worker polls every fifteen seconds; fake timers keep that timer from
  // outliving the test.
  vi.useFakeTimers()
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify(snapshot), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    ),
  )
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('asks the Worker for the run history of one workflow', async () => {
  const page = {
    stats: { total: 1, passed: 1, failed: 0, average: 60000 },
    runs: [],
    more: false,
  }
  const fetchMock = vi.fn(
    async () =>
      new Response(JSON.stringify(page), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  )
  vi.stubGlobal('fetch', fetchMock)
  mocks.loadConnection.mockReturnValue({
    pair: { origin: 'https://worker.example', key: 'k' },
    pinned: false,
  })
  const cloud = connectCloud(bridge(), vi.fn())

  expect(await cloud.history('w 1', 'completed', 50)).toEqual(page)
  expect(fetchMock).toHaveBeenCalledWith(
    new URL('https://worker.example/history/w%201?status=completed&offset=50'),
    expect.objectContaining({ method: 'GET' }),
  )
})

it('refuses to point the app somewhere else while the environment pinned the Worker', async () => {
  mocks.loadConnection.mockReturnValue({
    pair: { origin: 'https://pinned.example', key: 'k' },
    pinned: true,
  })
  const cloud = connectCloud(bridge(), vi.fn())

  expect(await cloud.setup('https://other.example', 'other-key')).toBe('pinned')
  expect(mocks.remember).not.toHaveBeenCalled()
  expect(cloud.target()).toEqual({ origin: 'https://pinned.example', pinned: true })
})

it('switches to the Worker entered in the app when nothing pinned it', async () => {
  mocks.loadConnection.mockReturnValue({ pair: null, pinned: false })
  mocks.remember.mockReturnValue(true)
  const cloud = connectCloud(bridge(), vi.fn())

  expect(await cloud.setup('https://other.example', 'other-key')).toBe('connected')
  expect(mocks.remember).toHaveBeenCalled()
  expect(cloud.target()).toEqual({ origin: 'https://other.example', pinned: false })
})

it('reports no Worker when there is no connection at all', () => {
  mocks.loadConnection.mockReturnValue({ pair: null, pinned: false })
  const cloud = connectCloud(bridge(), vi.fn())

  expect(cloud.target()).toEqual({ origin: null, pinned: false })
})

it('rejects a Worker URL the rules do not allow', async () => {
  mocks.loadConnection.mockReturnValue({ pair: null, pinned: false })
  const cloud = connectCloud(bridge(), vi.fn())

  expect(await cloud.setup('http://example.org', 'k')).toBe('invalid')
  expect(mocks.remember).not.toHaveBeenCalled()
})

it('reports that the keychain is locked rather than losing the connection', async () => {
  mocks.loadConnection.mockReturnValue({ pair: null, pinned: false })
  mocks.remember.mockReturnValue(false)
  const cloud = connectCloud(bridge(), vi.fn())

  expect(await cloud.setup('https://other.example', 'other-key')).toBe('locked')
  expect(cloud.target()).toEqual({ origin: null, pinned: false })
})
