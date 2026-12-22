import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNow } from './useNow'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
})
afterEach(() => vi.useRealTimers())

describe('useNow - the time the countdowns draw from', () => {
  it('reads real time and refreshes on its own', () => {
    const { result } = renderHook(() => useNow(undefined))
    expect(result.current).toBe(1_000_000)
    act(() => vi.advanceTimersByTime(1_000))
    expect(result.current).toBe(1_001_000)
  })

  it('runs on the demo clock when the worker does', () => {
    const { result } = renderHook(() => useNow({ scale: 60, origin: 1_000_000 }))
    act(() => vi.advanceTimersByTime(1_000))
    // One real second is one demo minute.
    expect(result.current).toBe(1_000_000 + 60_000)
  })
})
