import { it, expect, vi, beforeEach, afterEach } from 'vitest'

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

vi.mock('./storage', () => ({
  credentials: (origin: string, key: string) => ({ origin, key }),
  readCache: () => null,
  writeCache: (...args: unknown[]) => mocks.writeCache(...args),
}))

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
  vi.unstubAllGlobals()
  vi.clearAllMocks()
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
