import type { LiveState, Run, Step, StepRun, Workflow } from '@weft/shared'
import { describe, expect, it } from 'vitest'
import { buildRows, formatBanked, formatCountdown, formatMinutes, nextStart } from './model'

const MIN = 60_000
const HOUR = 60 * MIN

describe('formatCountdown - 2h05 · 42m · 0:45', () => {
  it.each([
    [2 * HOUR + 5 * MIN, '2h05'],
    [HOUR, '1h00'],
    [HOUR - 1, '59m'],
    [42 * MIN + 59_000, '42m'],
    [60_000, '1m'],
    [59_999, '0:59'],
    [45_000, '0:45'],
    [0, '0:00'],
  ])('%i ms left reads %s', (ms, text) => {
    expect(formatCountdown(ms)).toBe(text)
  })

  it.each([
    [-25 * MIN, '-25m'],
    [-30_000, '-0:30'],
    [-(HOUR + 2 * MIN), '-1h02'],
  ])('%i ms (overdue) reads %s', (ms, text) => {
    expect(formatCountdown(ms)).toBe(text)
  })
})

describe('formatMinutes', () => {
  it('reads minutes under an hour, hours above', () => {
    expect(formatMinutes(3)).toBe('3 min')
    expect(formatMinutes(90)).toBe('1h30')
  })
})

describe('formatBanked', () => {
  it('reads minutes under an hour, hours above', () => {
    expect(formatBanked(12)).toBe('+12 min banked')
    expect(formatBanked(65)).toBe('+1h05 banked')
  })
})

// --- A small world to build rows from --------------------------------------

function workflow(id: string, name: string, extra: Partial<Workflow> = {}): Workflow {
  return {
    id,
    name,
    color: '#0ea5e9',
    icon: '',
    loopIntervalMinutes: 1440,
    nextStartAt: 0,
    isActive: true,
    tag: null,
    deletedAt: null,
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  }
}

/** A run of `estimates` (minutes) that started at `start`, with some steps completed. */
function runOf(
  id: string,
  workflowId: string,
  start: number,
  estimates: number[],
  completed: Record<number, number> = {},
) {
  const steps: Step[] = estimates.map((estimateMinutes, i) => ({
    id: `${id}-s${i + 1}`,
    workflowId,
    position: i + 1,
    title: `Step ${i + 1} of ${id}`,
    estimateMinutes,
  }))
  let due = start
  const stepRuns: StepRun[] = estimates.map((estimate, i) => {
    due += estimate * MIN
    return {
      id: `${id}-sr${i + 1}`,
      runId: id,
      stepId: `${id}-s${i + 1}`,
      title: `Step ${i + 1} of ${id}`,
      estimateMinutes: estimate,
      position: i + 1,
      dueAt: due,
      activatedAt: null,
      completedAt: completed[i] ?? null,
      status: 'pending',
      earlyMinutes: 0,
    }
  })
  const run: Run = {
    id,
    workflowId,
    scheduledStartAt: start,
    startedAt: start,
    endedAt: null,
    status: 'running',
    recoveredLateMs: null,
    skippedSlots: null,
    pickupPosition: null,
  }
  return { steps, stepRuns, run }
}

function stateOf(workflows: Workflow[], parts: ReturnType<typeof runOf>[]): LiveState {
  return {
    clock: { scale: 1, origin: 0 },
    generatedAt: 0,
    workflows,
    steps: parts.flatMap((p) => p.steps),
    runs: parts.map((p) => p.run),
    stepRuns: parts.flatMap((p) => p.stepRuns),
    settings: { recipientEmail: '', rewardThresholdRatio: 0.3, launchAtLogin: false },
  }
}

describe('buildRows - one row per open run', () => {
  const reel = workflow('wf-reel', 'Post a reel', { color: '#e11d48' })
  const news = workflow('wf-news', 'Newsletter')

  it('shows the current step, its place in the run, and the time left', () => {
    const state = stateOf([reel], [runOf('r1', 'wf-reel', 0, [60, 30, 30, 30])])
    const [row] = buildRows(state, 10 * MIN)
    expect(row?.workflowName).toBe('Post a reel')
    expect(row?.color).toBe('#e11d48')
    expect(row?.current.title).toBe('Step 1 of r1')
    expect(row?.current.position).toBe(1)
    expect(row?.stepCount).toBe(4)
    expect(row?.current.remainingMs).toBe(50 * MIN)
  })

  it('moves to the next step once one is completed', () => {
    const state = stateOf([reel], [runOf('r1', 'wf-reel', 0, [60, 30], { 0: 20 * MIN })])
    expect(buildRows(state, 25 * MIN)[0]?.current.position).toBe(2)
  })

  it('cues green while done-now would be early, amber in the last 30%, at the exact edge', () => {
    // 60-minute step due at 60m: early while 18m or more are left.
    const state = stateOf([reel], [runOf('r1', 'wf-reel', 0, [60, 30])])
    expect(buildRows(state, 42 * MIN)[0]?.current.cue).toBe('early')
    expect(buildRows(state, 42 * MIN + 1)[0]?.current.cue).toBe('on_time')
    expect(buildRows(state, 60 * MIN)[0]?.current.cue).toBe('on_time')
  })

  it('fills the ring with the share of the step still left, never more than full', () => {
    const state = stateOf([reel], [runOf('r1', 'wf-reel', 0, [60, 30])])
    expect(buildRows(state, 15 * MIN)[0]?.current.fractionLeft).toBeCloseTo(0.75)
    // Step 2 became workable early (step 1 done at 5m): 85m left of a 30m step.
    const early = stateOf([reel], [runOf('r1', 'wf-reel', 0, [60, 30], { 0: 5 * MIN })])
    expect(buildRows(early, 5 * MIN)[0]?.current.fractionLeft).toBe(1)
  })

  it('counts a step as overdue 1 ms past its deadline, not at it, without blocking the next', () => {
    const state = stateOf([reel], [runOf('r1', 'wf-reel', 0, [60, 30])])
    expect(buildRows(state, 60 * MIN)[0]?.overdueCount).toBe(0)
    const [row] = buildRows(state, 60 * MIN + 1)
    expect(row?.overdueCount).toBe(1)
    expect(row?.steps[0]?.state).toBe('overdue')
    expect(row?.current.position).toBe(2)
  })

  it('marks every step: done (when, and how), current, overdue, locked (and when it opens)', () => {
    // 4 steps of 60/30/30/30; step 1 done early at 20m; step 2 overdue at 91m; step 3 current.
    const state = stateOf([reel], [runOf('r1', 'wf-reel', 0, [60, 30, 30, 30], { 0: 20 * MIN })])
    const steps = buildRows(state, 91 * MIN)[0]?.steps ?? []

    expect(steps.map((s) => s.state)).toEqual(['done', 'overdue', 'current', 'locked'])
    expect(steps[0]).toMatchObject({ completedAt: 20 * MIN, timing: 'early', bankedMinutes: 40 })
    expect(steps[1]).toMatchObject({ remainingMs: -MIN, canComplete: true })
    expect(steps[2]).toMatchObject({ remainingMs: 29 * MIN, canComplete: true, isLast: false })
    expect(steps[3]).toMatchObject({
      opensAt: 120 * MIN,
      previousTitle: 'Step 3 of r1',
      canComplete: false,
      isLast: true,
    })
  })

  it('gives the early window of the current step', () => {
    // 60-minute step due at 60m: early until 42m.
    const state = stateOf([reel], [runOf('r1', 'wf-reel', 0, [60, 30])])
    expect(buildRows(state, 0)[0]?.steps[0]?.earlyUntil).toBe(42 * MIN)
  })

  it('names the steps that will be missed if the last step is done now', () => {
    // Step 1 overdue, step 2 (last) current.
    const state = stateOf([reel], [runOf('r1', 'wf-reel', 0, [60, 30])])
    expect(buildRows(state, 61 * MIN)[0]?.steps[1]?.wouldMiss).toEqual(['Step 1 of r1'])
    expect(buildRows(state, 61 * MIN)[0]?.steps[0]?.wouldMiss).toEqual([])
  })

  it('drops the run the moment its last step is done, even with an earlier step open', () => {
    const state = stateOf([reel], [runOf('r1', 'wf-reel', 0, [60, 30], { 1: 70 * MIN })])
    expect(buildRows(state, 70 * MIN)).toEqual([])
  })

  it('adds up the banked minutes of the steps done early', () => {
    // Step 1 (60m, due 60m) done at 20m: 40 min banked.
    const state = stateOf([reel], [runOf('r1', 'wf-reel', 0, [60, 30], { 0: 20 * MIN })])
    expect(buildRows(state, 25 * MIN)[0]?.bankedMinutes).toBe(40)
  })

  it('drops a run the moment it ends: last step done, or 1 ms past its last deadline', () => {
    const done = stateOf([reel], [runOf('r1', 'wf-reel', 0, [60], { 0: 10 * MIN })])
    expect(buildRows(done, 11 * MIN)).toEqual([])
    const late = stateOf([reel], [runOf('r1', 'wf-reel', 0, [60])])
    expect(buildRows(late, 60 * MIN)).toHaveLength(1)
    expect(buildRows(late, 60 * MIN + 1)).toEqual([])
  })

  it('sorts by the nearest deadline', () => {
    const state = stateOf(
      [reel, news],
      [runOf('r1', 'wf-reel', 0, [120]), runOf('r2', 'wf-news', 0, [30])],
    )
    expect(buildRows(state, 0).map((r) => r.workflowName)).toEqual(['Newsletter', 'Post a reel'])
  })
})

describe('nextStart - for the empty screen', () => {
  it('is the soonest active workflow still to start', () => {
    const state = stateOf(
      [
        workflow('a', 'Later', { nextStartAt: 5 * HOUR }),
        workflow('b', 'Sooner', { nextStartAt: 2 * HOUR }),
        workflow('c', 'Paused', { nextStartAt: HOUR, isActive: false }),
      ],
      [],
    )
    expect(nextStart(state, 0)).toEqual({ workflowName: 'Sooner', inMs: 2 * HOUR })
  })

  it('is null when nothing is scheduled', () => {
    expect(nextStart(stateOf([], []), 0)).toBeNull()
  })
})
