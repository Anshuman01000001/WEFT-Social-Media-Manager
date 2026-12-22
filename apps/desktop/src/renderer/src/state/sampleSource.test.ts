import { ManualClock, MINUTE_MS, type Connection, type LiveState } from '@weft/shared'
import { describe, expect, it } from 'vitest'
import { buildRows } from '../screens/live/model'
import { createSampleSource } from './sampleSource'

const T0 = 1_766_000_000_000

/** Subscribe and keep the latest values. */
function watch(source: ReturnType<typeof createSampleSource>) {
  const seen: { state: LiveState | null; connection: Connection | null; states: number } = {
    state: null,
    connection: null,
    states: 0,
  }
  const stop = source.subscribe({
    onState: (state) => {
      seen.state = state
      seen.states += 1
    },
    onConnection: (connection) => {
      seen.connection = connection
    },
  })
  return { seen, stop }
}

describe('the sample source', () => {
  it('hands over a snapshot and a live connection as soon as you subscribe', () => {
    const { seen } = watch(createSampleSource({ clock: ManualClock.at(T0), latencyMs: 0 }))
    expect(seen.state?.runs.length).toBeGreaterThan(0)
    expect(seen.connection).toEqual({ status: 'live', lastSyncAt: T0 })
  })

  it('shows every state a run can be in, within the first couple of minutes', () => {
    const { seen } = watch(createSampleSource({ clock: ManualClock.at(T0), latencyMs: 0 }))
    const rows = buildRows(seen.state as LiveState, T0)
    expect(rows.length).toBeGreaterThanOrEqual(4)
    expect(rows.some((r) => r.overdueCount > 0)).toBe(true)
    expect(rows.some((r) => r.current.cue === 'early')).toBe(true)
    expect(rows.some((r) => r.current.cue === 'on_time')).toBe(true)
    expect(rows.some((r) => r.bankedMinutes > 0)).toBe(true)
    // One run times out within two minutes, so you can watch it leave the screen.
    expect(rows.some((r) => r.endsAt - T0 <= 2 * MINUTE_MS)).toBe(true)
    // Every step state shows up in some run's dropdown.
    const states = new Set(rows.flatMap((r) => r.steps.map((s) => s.state)))
    expect([...states].sort()).toEqual(['current', 'done', 'locked', 'overdue'])
    // An upcoming workflow with no run yet, for the empty screen.
    expect(seen.state?.workflows.some((wf) => wf.nextStartAt > T0)).toBe(true)
  })

  it('completes a step: stamps the time, banks early minutes, and sends a new snapshot', async () => {
    const source = createSampleSource({ clock: ManualClock.at(T0), latencyMs: 0 })
    const { seen } = watch(source)
    const row = buildRows(seen.state as LiveState, T0).find((r) => r.current.cue === 'early')
    const id = row?.current.stepRunId as string

    const result = await source.completeStep(id)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.stepRun.completedAt).toBe(T0)
      expect(result.stepRun.earlyMinutes).toBeGreaterThanOrEqual(0)
      expect(result.stepRun.status).toBe('completed')
    }
    expect(seen.states).toBe(2)
    expect(seen.state?.stepRuns.find((sr) => sr.id === id)?.completedAt).toBe(T0)
  })

  it('refuses a step that is already done, or unknown, and changes nothing', async () => {
    const source = createSampleSource({ clock: ManualClock.at(T0), latencyMs: 0 })
    const { seen } = watch(source)
    const id = buildRows(seen.state as LiveState, T0)[0]?.current.stepRunId as string
    await source.completeStep(id)

    const again = await source.completeStep(id)
    expect(again).toMatchObject({ ok: false, reason: 'rejected' })
    expect(await source.completeStep('nope')).toMatchObject({ ok: false, reason: 'rejected' })
    expect(seen.states).toBe(2)
  })

  it('stops sending after unsubscribe', async () => {
    const source = createSampleSource({ clock: ManualClock.at(T0), latencyMs: 0 })
    const { seen, stop } = watch(source)
    stop()
    const id = seen.state?.stepRuns.find((sr) => sr.completedAt === null)?.id as string
    await source.completeStep(id)
    expect(seen.states).toBe(1)
  })
})
