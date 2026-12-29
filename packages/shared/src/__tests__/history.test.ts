import { describe, expect, it } from 'vitest'
import {
  BUDGET_WARNING_RATIO,
  CLEANUP_PASS_BYTES,
  DEFAULT_CLEANUP_ORDER,
  DEFAULT_LONG_AGO_DAYS,
  HISTORY_BUDGET_BYTES,
  LONG_AGO_MAX_DAYS,
  LONG_AGO_MIN_DAYS,
  budgetState,
  formatBytes,
  isLongAgoDaysValid,
  planCleanup,
  summariseCleanup,
  type CleanupItem,
} from '../history'

const item = (over: Partial<CleanupItem> = {}): CleanupItem => ({
  group: 'deleted',
  label: 'Film',
  workflowId: 'w1',
  oldestAt: 1,
  bytes: 100,
  runIds: ['r1'],
  ...over,
})

describe('the history budget', () => {
  it('is 100 MB, and a pass frees 10 MB', () => {
    expect(HISTORY_BUDGET_BYTES).toBe(100 * 1024 * 1024)
    expect(CLEANUP_PASS_BYTES).toBe(10 * 1024 * 1024)
  })

  it('warns at 80% and 90%, and is full at 100%', () => {
    expect(budgetState(0)).toBe('under')
    expect(budgetState(HISTORY_BUDGET_BYTES * 0.79)).toBe('under')
    expect(budgetState(HISTORY_BUDGET_BYTES * BUDGET_WARNING_RATIO)).toBe('warning')
    expect(budgetState(HISTORY_BUDGET_BYTES * 0.89)).toBe('warning')
    expect(budgetState(HISTORY_BUDGET_BYTES * 0.9)).toBe('critical')
    expect(budgetState(HISTORY_BUDGET_BYTES * 0.99)).toBe('critical')
    expect(budgetState(HISTORY_BUDGET_BYTES)).toBe('full')
    expect(budgetState(HISTORY_BUDGET_BYTES + 1)).toBe('full')
  })
})

describe('"a long time" ago', () => {
  it('defaults to 90 days and allows 30 to 180', () => {
    expect(DEFAULT_LONG_AGO_DAYS).toBe(90)
    expect(LONG_AGO_MIN_DAYS).toBe(30)
    expect(LONG_AGO_MAX_DAYS).toBe(180)
  })

  it('accepts only whole days inside the range', () => {
    expect(isLongAgoDaysValid(30)).toBe(true)
    expect(isLongAgoDaysValid(90)).toBe(true)
    expect(isLongAgoDaysValid(180)).toBe(true)
    expect(isLongAgoDaysValid(29)).toBe(false)
    expect(isLongAgoDaysValid(181)).toBe(false)
    expect(isLongAgoDaysValid(90.5)).toBe(false)
    expect(isLongAgoDaysValid(Number.NaN)).toBe(false)
  })
})

describe('planning a cleanup pass', () => {
  it('takes the groups in the order it is given', () => {
    const plan = planCleanup(
      [
        item({ group: 'active', label: 'old run', bytes: 5 }),
        item({ group: 'deleted-long-ago', label: 'long ago', bytes: 5 }),
        item({ group: 'deleted', label: 'recent', bytes: 5 }),
      ],
      DEFAULT_CLEANUP_ORDER,
    )
    expect(plan.items.map((i) => i.label)).toEqual(['long ago', 'recent', 'old run'])
  })

  it('takes the oldest first inside a group', () => {
    const plan = planCleanup(
      [
        item({ label: 'newer', oldestAt: 20 }),
        item({ label: 'older', oldestAt: 10 }),
        item({ label: 'oldest', oldestAt: 5 }),
      ],
      DEFAULT_CLEANUP_ORDER,
    )
    expect(plan.items.map((i) => i.label)).toEqual(['oldest', 'older', 'newer'])
  })

  it('stops once 10 MB are freed, and may leave a group half empty', () => {
    const plan = planCleanup(
      [
        item({ label: 'a', bytes: 4 * 1024 * 1024 }),
        item({ label: 'b', bytes: 4 * 1024 * 1024 }),
        item({ label: 'c', bytes: 4 * 1024 * 1024 }),
      ],
      DEFAULT_CLEANUP_ORDER,
    )
    expect(plan.items.map((i) => i.label)).toEqual(['a', 'b', 'c'])
    expect(plan.bytes).toBe(12 * 1024 * 1024)
  })

  it('goes to the next group when the first cannot free enough', () => {
    const plan = planCleanup(
      [
        item({ group: 'deleted-long-ago', label: 'a', bytes: 1024 }),
        item({ group: 'active', label: 'b', bytes: 1024 }),
      ],
      DEFAULT_CLEANUP_ORDER,
      [],
      1024 * 1024,
    )
    expect(plan.items.map((i) => i.label)).toEqual(['a', 'b'])
  })

  it('never touches a protected workflow', () => {
    const plan = planCleanup(
      [
        item({ label: 'protected', workflowId: 'w1', bytes: 100 }),
        item({ label: 'open', workflowId: 'w2', bytes: 100 }),
      ],
      DEFAULT_CLEANUP_ORDER,
      ['w1'],
    )
    expect(plan.items.map((i) => i.label)).toEqual(['open'])
  })

  it('is blocked when there is nothing it may remove', () => {
    const plan = planCleanup([item({ workflowId: 'w1', bytes: 100 })], DEFAULT_CLEANUP_ORDER, [
      'w1',
    ])
    expect(plan.items).toEqual([])
    expect(plan.bytes).toBe(0)
    expect(plan.blocked).toBe(true)
  })

  it('is not blocked when it can remove something', () => {
    const plan = planCleanup([item()], DEFAULT_CLEANUP_ORDER)
    expect(plan.blocked).toBe(false)
  })
})

describe('summarising a plan', () => {
  it('counts and measures each group', () => {
    const summary = summariseCleanup([
      item({ group: 'deleted-long-ago', bytes: 100 }),
      item({ group: 'deleted-long-ago', bytes: 50 }),
      item({ group: 'active', bytes: 25 }),
    ])
    expect(summary).toEqual([
      { group: 'deleted-long-ago', count: 2, bytes: 150 },
      { group: 'active', count: 1, bytes: 25 },
    ])
  })
})

describe('measuring bytes', () => {
  it('reads in bytes, kilobytes and megabytes', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2.0 KB')
    expect(formatBytes(4.2 * 1024 * 1024)).toBe('4.2 MB')
  })
})
