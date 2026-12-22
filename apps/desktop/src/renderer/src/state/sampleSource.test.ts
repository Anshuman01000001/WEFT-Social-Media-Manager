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

describe('saving, deleting and restoring workflows (as the worker will, KAN-53)', () => {
  function fresh() {
    const source = createSampleSource({ clock: ManualClock.at(T0), latencyMs: 0 })
    return { source, ...watch(source) }
  }

  it('edits only change the next run: an open run keeps its own copy of its steps', async () => {
    const { source, seen } = fresh()
    const reel = seen.state?.workflows.find(
      (wf) => wf.id === 'wf-reel',
    ) as LiveState['workflows'][number]
    const result = await source.saveWorkflow({
      id: reel.id,
      name: reel.name,
      color: reel.color,
      icon: reel.icon,
      tag: reel.tag,
      isActive: true,
      nextStartAt: reel.nextStartAt,
      loopIntervalMinutes: reel.loopIntervalMinutes,
      // Edit renamed, Film removed.
      steps: [
        { id: 'wf-reel-step-2', title: 'Cut', estimateMinutes: 3 },
        { id: 'wf-reel-step-3', title: 'Caption', estimateMinutes: 2 },
        { id: 'wf-reel-step-4', title: 'Publish', estimateMinutes: 3 },
      ],
    })
    expect(result).toEqual({ ok: true, workflowId: 'wf-reel' })
    const titles = (seen.state?.steps ?? [])
      .filter((s) => s.workflowId === 'wf-reel')
      .map((s) => s.title)
    expect(titles).toEqual(['Cut', 'Caption', 'Publish'])
    // The open run still has Film and Edit.
    const runRow = buildRows(seen.state as LiveState, T0).find(
      (r) => r.workflowName === 'Post a reel',
    )
    expect(runRow?.steps.map((s) => s.title)).toEqual(['Film', 'Edit', 'Caption', 'Publish'])
    expect(source.changes().map((c) => c.kind)).toEqual(['step_removed', 'step_renamed'])
  })

  it('refuses a draft the shared rules refuse, and changes nothing', async () => {
    const { source, seen } = fresh()
    const before = seen.states
    const result = await source.saveWorkflow({
      id: null,
      name: 'Too tight',
      color: '#e11d48',
      icon: 'calendar',
      tag: null,
      isActive: true,
      nextStartAt: T0 + 60 * MINUTE_MS,
      loopIntervalMinutes: 30,
      steps: [{ id: null, title: 'Long step', estimateMinutes: 45 }],
    })
    expect(result).toMatchObject({ ok: false, reason: 'rejected' })
    expect(seen.states).toBe(before)
    expect(source.changes()).toEqual([])
  })

  it('a delete archives: hidden from the list, but a run already open stays on Live until it ends', async () => {
    const { source, seen } = fresh()
    await source.deleteWorkflow('wf-stats')
    expect(seen.state?.workflows.some((wf) => wf.id === 'wf-stats')).toBe(false)

    // Post a reel has an open run: it stays in the snapshot, marked deleted.
    await source.deleteWorkflow('wf-reel')
    const reel = seen.state?.workflows.find((wf) => wf.id === 'wf-reel')
    expect(reel?.deletedAt).toBe(T0)
    expect(
      buildRows(seen.state as LiveState, T0).some((r) => r.workflowName === 'Post a reel'),
    ).toBe(true)

    await source.restoreWorkflow('wf-stats')
    expect(seen.state?.workflows.find((wf) => wf.id === 'wf-stats')?.deletedAt).toBeNull()
    expect(source.changes().map((c) => c.kind)).toEqual([
      'workflow_deleted',
      'workflow_deleted',
      'workflow_restored',
    ])
  })
})
