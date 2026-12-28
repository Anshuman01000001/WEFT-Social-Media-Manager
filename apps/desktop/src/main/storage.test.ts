import { it, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readCache, writeCache, credentials } from './storage'
import type { Snapshot } from '@weft/shared'
it('allows only HTTPS or development loopback and binds the cache to one credential pair', () => {
  const dir = mkdtempSync(join(tmpdir(), 'weft-test-'))
  expect(credentials('http://localhost:8787', 'test', true)).toBeNull()
  expect(credentials('http://example.org', 'test', false)).toBeNull()
  const pair = credentials('http://localhost:8787', 'test', false)!
  expect(pair.origin).toBe('http://localhost:8787')
  writeCache(dir, pair, {
    lastSyncAt: 123,
    state: {
      generatedAt: 44,
      workflows: [],
      clock: { scale: 1, origin: 0 },
      runs: [],
      stepRuns: [],
      steps: [],
      notifications: [],
      settings: { launchAtLogin: false, recipientEmail: '', rewardThresholdRatio: 0.3 },
    } satisfies Snapshot,
  })
  expect(readCache(dir, pair)?.lastSyncAt).toBe(123)
  expect(readCache(dir, { ...pair, key: 'other' })).toBeNull()
})
