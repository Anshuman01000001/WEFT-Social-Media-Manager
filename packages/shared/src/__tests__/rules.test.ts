import { describe, expect, it } from 'vitest'
import { ManualClock } from '../clock'
import {
  DEFAULT_EARLY_THRESHOLD,
  DEFAULT_RECOVERY_GRACE_MS,
  MINUTE_MS,
  canComplete,
  classifyCompletion,
  dueSlot,
  earlyMinutes,
  isOverdue,
  isRepeatIntervalValid,
  isShortBurst,
  isWorkable,
  missedSteps,
  nextDeadline,
  recoveryFor,
  recoveryGraceFor,
  runEndedAt,
  runOutcome,
  stepDeadlines,
  stepStatus,
  totalEstimateMinutes,
  type StepProgress,
} from '../rules'

const MIN = MINUTE_MS
const HOUR = 60 * MIN

/** Step progress for a run, from deadlines and (optional) completion times. */
function progress(dueAts: number[], completedAts: (number | null)[] = []): StepProgress[] {
  return dueAts.map((dueAt, i) => ({ dueAt, completedAt: completedAts[i] ?? null }))
}

describe('the early threshold', () => {
  it('defaults to 30 percent', () => {
    expect(DEFAULT_EARLY_THRESHOLD).toBe(0.3)
  })
})

describe('totalEstimateMinutes', () => {
  it('adds the step estimates', () => {
    expect(totalEstimateMinutes([60, 30, 15])).toBe(105)
  })

  it('is zero for a workflow with no steps', () => {
    expect(totalEstimateMinutes([])).toBe(0)
  })
})

describe('stepDeadlines', () => {
  it('puts step k at the run start plus the estimates of steps 1..k', () => {
    expect(stepDeadlines(1_000, [60, 30, 15])).toEqual([
      1_000 + 60 * MIN,
      1_000 + 90 * MIN,
      1_000 + 105 * MIN,
    ])
  })

  it('refuses an estimate that is not a positive number of minutes', () => {
    expect(() => stepDeadlines(0, [60, 0])).toThrow(RangeError)
    expect(() => stepDeadlines(0, [-5])).toThrow(RangeError)
    expect(() => stepDeadlines(0, [Number.NaN])).toThrow(RangeError)
  })
})

describe('dueSlot - when a workflow should start a run', () => {
  const interval = 24 * 60 // daily, in minutes
  const start = 10 * HOUR

  it('is nothing before the next start', () => {
    expect(dueSlot(start, interval, start - 1)).toBeNull()
  })

  it('is the scheduled start, exactly on time', () => {
    expect(dueSlot(start, interval, start)).toEqual({
      slot: start,
      skippedSlots: 0,
      nextStartAt: start + 24 * HOUR,
    })
  })

  it('is still the scheduled start when the tick fires a little late', () => {
    expect(dueSlot(start, interval, start + 59_000)).toEqual({
      slot: start,
      skippedSlots: 0,
      nextStartAt: start + 24 * HOUR,
    })
  })

  it('picks the most recent slot after a long outage and skips the older ones', () => {
    // Down for three and a half days: slots at +0, +1d, +2d, +3d were missed.
    const now = start + 3.5 * 24 * HOUR

    expect(dueSlot(start, interval, now)).toEqual({
      slot: start + 3 * 24 * HOUR,
      skippedSlots: 3,
      nextStartAt: start + 4 * 24 * HOUR,
    })
  })

  it('never drifts: a hundred on-time cycles land exactly on the grid', () => {
    let next = start
    for (let cycle = 0; cycle < 100; cycle += 1) {
      // The tick fires up to a minute late every time.
      const due = dueSlot(next, interval, next + 59_000)
      expect(due?.slot).toBe(start + cycle * 24 * HOUR)
      next = due?.nextStartAt ?? Number.NaN
    }
    expect(next).toBe(start + 100 * 24 * HOUR)
  })

  it('refuses an interval that is not a positive number of minutes', () => {
    expect(() => dueSlot(start, 0, start)).toThrow(RangeError)
  })
})

describe('recoveryFor - marking a run that opened late', () => {
  const slot = 10 * HOUR
  const deadlines = stepDeadlines(slot, [60, 60, 60]) // +1h, +2h, +3h

  it('is nothing when the run opened on time', () => {
    expect(recoveryFor({ slot, skippedSlots: 0, openedAt: slot + 59_000, deadlines })).toBeNull()
  })

  it('is nothing when the run opened inside the grace period', () => {
    expect(recoveryFor({ slot, skippedSlots: 0, openedAt: slot + 5 * MIN, deadlines })).toBeNull()
  })

  it('marks the step the system picked up at, when the run opened late', () => {
    // Opened 90 minutes late: step 1 (due +1h) had already passed.
    expect(recoveryFor({ slot, skippedSlots: 0, openedAt: slot + 90 * MIN, deadlines })).toEqual({
      lateByMs: 90 * MIN,
      skippedSlots: 0,
      pickupIndex: 1,
    })
  })

  it('marks a run that skipped older slots, even if this slot opened on time', () => {
    expect(recoveryFor({ slot, skippedSlots: 2, openedAt: slot + 30_000, deadlines })).toEqual({
      lateByMs: 30_000,
      skippedSlots: 2,
      pickupIndex: 0,
    })
  })

  it('has no pickup step when every deadline had passed before the run opened', () => {
    expect(
      recoveryFor({ slot, skippedSlots: 0, openedAt: slot + 4 * HOUR, deadlines })?.pickupIndex,
    ).toBeNull()
  })

  it('takes a custom grace period, for the scaled demo clock', () => {
    // At 1 minute = 1 hour, a tick is up to an hour of demo time late.
    expect(
      recoveryFor({ slot, skippedSlots: 0, openedAt: slot + 50 * MIN, deadlines, graceMs: HOUR }),
    ).toBeNull()
  })
})

describe('isOverdue', () => {
  const step = { dueAt: 1_000, completedAt: null }

  it('is not overdue at the deadline itself', () => {
    expect(isOverdue(step, 1_000)).toBe(false)
  })

  it('is overdue one millisecond after the deadline', () => {
    expect(isOverdue(step, 1_001)).toBe(true)
  })

  it('is never overdue once completed, even late', () => {
    expect(isOverdue({ dueAt: 1_000, completedAt: 5_000 }, 9_000)).toBe(false)
  })
})

describe('isWorkable - overdue does not block', () => {
  const steps = progress([1 * HOUR, 2 * HOUR, 3 * HOUR])

  it('makes the first step workable from the start', () => {
    expect(isWorkable(steps, 0, 0)).toBe(true)
  })

  it('keeps step 2 locked while step 1 is open and not yet due', () => {
    expect(isWorkable(steps, 1, 30 * MIN)).toBe(false)
  })

  it('opens step 2 once step 1 is completed', () => {
    const done = progress([1 * HOUR, 2 * HOUR, 3 * HOUR], [20 * MIN])
    expect(isWorkable(done, 1, 30 * MIN)).toBe(true)
  })

  it('opens step 2 once step 1 is past its deadline, even though step 1 is not done', () => {
    expect(isWorkable(steps, 1, 1 * HOUR + 1)).toBe(true)
  })

  it('refuses an index outside the run', () => {
    expect(() => isWorkable(steps, 3, 0)).toThrow(RangeError)
  })
})

describe('stepStatus', () => {
  const steps = progress([1 * HOUR, 2 * HOUR], [null, null])

  it('is active for the workable step and pending for the next', () => {
    expect(stepStatus(steps, 0, 10 * MIN)).toBe('active')
    expect(stepStatus(steps, 1, 10 * MIN)).toBe('pending')
  })

  it('is overdue past the deadline, and the next step becomes active', () => {
    expect(stepStatus(steps, 0, 1 * HOUR + 1)).toBe('overdue')
    expect(stepStatus(steps, 1, 1 * HOUR + 1)).toBe('active')
  })

  it('is completed once done, whenever that was', () => {
    const done = progress([1 * HOUR, 2 * HOUR], [3 * HOUR, null])
    expect(stepStatus(done, 0, 3 * HOUR)).toBe('completed')
  })
})

describe('runOutcome and runEndedAt', () => {
  const dueAts = [1 * HOUR, 2 * HOUR, 3 * HOUR]

  it('is running while any step is open and the last deadline has not passed', () => {
    const steps = progress(dueAts, [10 * MIN])
    expect(runOutcome(steps, 3 * HOUR)).toBe('running')
    expect(runEndedAt(steps, 3 * HOUR)).toBeNull()
  })

  it('is completed when every step is done, and ends at the last completion', () => {
    const steps = progress(dueAts, [10 * MIN, 50 * MIN, 70 * MIN])
    expect(runOutcome(steps, 80 * MIN)).toBe('completed')
    expect(runEndedAt(steps, 80 * MIN)).toBe(70 * MIN)
  })

  it('times out one millisecond after the last deadline, and ends at that deadline', () => {
    const steps = progress(dueAts, [10 * MIN, 50 * MIN, null])
    expect(runOutcome(steps, 3 * HOUR + 1)).toBe('timed_out')
    expect(runEndedAt(steps, 3 * HOUR + 1)).toBe(3 * HOUR)
  })

  it('is completed, not timed out, when everything was done before the last deadline', () => {
    const steps = progress(dueAts, [10 * MIN, 50 * MIN, 70 * MIN])
    expect(runOutcome(steps, 10 * HOUR)).toBe('completed')
  })

  it('is completed the moment the last step is done, even with an earlier step still open', () => {
    // Step 2 never done (overdue at 2h); the last step done at 2h30.
    const steps = progress(dueAts, [10 * MIN, null, 150 * MIN])
    expect(runOutcome(steps, 150 * MIN)).toBe('completed')
    expect(runEndedAt(steps, 150 * MIN)).toBe(150 * MIN)
  })

  it('keeps running while earlier steps are done but the last one is not', () => {
    const steps = progress(dueAts, [10 * MIN, 50 * MIN, null])
    expect(runOutcome(steps, 2 * HOUR)).toBe('running')
  })

  it('refuses a run with no steps', () => {
    expect(() => runOutcome([], 0)).toThrow(RangeError)
  })
})

describe('canComplete', () => {
  const dueAts = [1 * HOUR, 2 * HOUR, 3 * HOUR]

  it('allows the active step', () => {
    expect(canComplete(progress(dueAts), 0, 10 * MIN)).toBe(true)
  })

  it('refuses a step that is not workable yet', () => {
    expect(canComplete(progress(dueAts), 2, 10 * MIN)).toBe(false)
  })

  it('allows step 3 while step 2 is overdue', () => {
    const steps = progress(dueAts, [10 * MIN, null, null])
    expect(canComplete(steps, 2, 2 * HOUR + 1)).toBe(true)
  })

  it('allows an overdue step to be completed late while the run is still going', () => {
    const steps = progress(dueAts, [10 * MIN, null, null])
    expect(canComplete(steps, 1, 2 * HOUR + 1)).toBe(true)
  })

  it('refuses a step that is already completed', () => {
    const steps = progress(dueAts, [10 * MIN])
    expect(canComplete(steps, 0, 20 * MIN)).toBe(false)
  })

  it('refuses everything once the run has timed out', () => {
    const steps = progress(dueAts, [10 * MIN, null, null])
    expect(canComplete(steps, 1, 3 * HOUR + 1)).toBe(false)
  })

  it('refuses an overdue step once the last step has ended the run', () => {
    const steps = progress(dueAts, [10 * MIN, null, 150 * MIN])
    expect(canComplete(steps, 1, 150 * MIN + 1)).toBe(false)
  })
})

describe('missedSteps - steps a run ended without', () => {
  const dueAts = [1 * HOUR, 2 * HOUR, 3 * HOUR]

  it('is empty while the run is still going, even with an overdue step', () => {
    expect(missedSteps(progress(dueAts, [null, null, null]), 2 * HOUR)).toEqual([])
  })

  it('lists the steps never done when the last step completed the run', () => {
    expect(missedSteps(progress(dueAts, [10 * MIN, null, 150 * MIN]), 150 * MIN)).toEqual([1])
  })

  it('lists the steps never done when the run timed out', () => {
    expect(missedSteps(progress(dueAts, [10 * MIN, null, null]), 3 * HOUR + 1)).toEqual([1, 2])
  })

  it('is empty when every step was done', () => {
    expect(missedSteps(progress(dueAts, [1, 2, 3]), 10 * HOUR)).toEqual([])
  })
})

describe('classifyCompletion - the 60-minute step from KAN-50', () => {
  const dueAt = 10 * HOUR
  const estimate = 60 // 30% of it is 18 minutes

  it('is early with exactly 18 minutes left', () => {
    expect(classifyCompletion(dueAt - 18 * MIN, dueAt, estimate)).toBe('early')
  })

  it('is on time with one second less than that', () => {
    expect(classifyCompletion(dueAt - 18 * MIN + 1_000, dueAt, estimate)).toBe('on_time')
  })

  it('is on time exactly at the deadline', () => {
    expect(classifyCompletion(dueAt, dueAt, estimate)).toBe('on_time')
  })

  it('is late one millisecond after the deadline', () => {
    expect(classifyCompletion(dueAt + 1, dueAt, estimate)).toBe('late')
  })

  it('honours a different threshold from settings', () => {
    // At 50%, 18 minutes left is no longer early.
    expect(classifyCompletion(dueAt - 18 * MIN, dueAt, estimate, 0.5)).toBe('on_time')
  })

  it('refuses a threshold outside 0..1', () => {
    expect(() => classifyCompletion(0, dueAt, estimate, 1.5)).toThrow(RangeError)
  })
})

describe('earlyMinutes - the banked time', () => {
  const dueAt = 10 * HOUR

  it('banks the whole minutes left before the deadline when early', () => {
    expect(earlyMinutes(dueAt - 25 * MIN - 30_000, dueAt, 60)).toBe(25)
  })

  it('banks hours as minutes', () => {
    expect(earlyMinutes(dueAt - 3 * HOUR, dueAt, 8 * 60)).toBe(180)
  })

  it('banks nothing when only on time', () => {
    expect(earlyMinutes(dueAt - 10 * MIN, dueAt, 60)).toBe(0)
  })

  it('banks nothing when late', () => {
    expect(earlyMinutes(dueAt + MIN, dueAt, 60)).toBe(0)
  })
})

describe('nextDeadline - the Now screen sort key', () => {
  const dueAts = [1 * HOUR, 2 * HOUR, 3 * HOUR]

  it('is the earliest deadline still ahead of an open step', () => {
    expect(nextDeadline(progress(dueAts, [10 * MIN]), 20 * MIN)).toBe(2 * HOUR)
  })

  it('skips overdue steps, which show as chips instead', () => {
    expect(nextDeadline(progress(dueAts), 1 * HOUR + 1)).toBe(2 * HOUR)
  })

  it('skips an overdue step and counts down to the next one ahead', () => {
    const steps = progress(dueAts, [null, null, null])
    expect(nextDeadline(steps, 1 * HOUR + 1)).toBe(2 * HOUR)
  })

  it('is nothing once the last step is done, even with an earlier step open', () => {
    expect(nextDeadline(progress(dueAts, [null, null, 30 * MIN]), 2 * HOUR + 1)).toBeNull()
  })

  it('is nothing once the run has ended', () => {
    expect(nextDeadline(progress(dueAts), 3 * HOUR + 1)).toBeNull()
  })
})

describe('repeat interval rules from the workflow editor (KAN-31)', () => {
  it('requires the repeat interval to be longer than the total time', () => {
    expect(isRepeatIntervalValid(181, 180)).toBe(true)
    expect(isRepeatIntervalValid(180, 180)).toBe(false)
    expect(isRepeatIntervalValid(60, 180)).toBe(false)
  })

  it('warns about short bursts: a gap under 12 hours between runs', () => {
    expect(isShortBurst(180 + 11 * 60, 180)).toBe(true)
    expect(isShortBurst(180 + 12 * 60, 180)).toBe(false)
  })

  it('does not call an invalid interval a short burst', () => {
    expect(isShortBurst(100, 180)).toBe(false)
  })
})

describe('a whole run, walked through with the fake clock', () => {
  const slot = 9 * HOUR
  const estimates = [60, 30, 30] // deadlines at +60, +90, +120 minutes
  const dueAts = stepDeadlines(slot, estimates)

  it('step 1 early, step 2 overdue and done late, step 3 done: completed, nothing missed', () => {
    let clock = ManualClock.at(slot)
    const completed: (number | null)[] = [null, null, null]
    const at = () => progress(dueAts, completed)

    clock = clock.advance(30 * MIN) // 30 of 60 minutes left: early
    expect(canComplete(at(), 0, clock.now())).toBe(true)
    completed[0] = clock.now()
    expect(classifyCompletion(clock.now(), dueAts[0] ?? 0, 60)).toBe('early')
    expect(earlyMinutes(clock.now(), dueAts[0] ?? 0, 60)).toBe(30)

    clock = clock.advance(61 * MIN) // +91: step 2 (due +90) is now overdue
    expect(stepStatus(at(), 1, clock.now())).toBe('overdue')
    expect(stepStatus(at(), 2, clock.now())).toBe('active')

    clock = clock.advance(5 * MIN) // +96: step 2 done late; the run goes on
    expect(canComplete(at(), 1, clock.now())).toBe(true)
    expect(classifyCompletion(clock.now(), dueAts[1] ?? 0, 30)).toBe('late')
    completed[1] = clock.now()
    expect(runOutcome(at(), clock.now())).toBe('running')

    clock = clock.advance(10 * MIN) // +106: the last step ends the run
    completed[2] = clock.now()
    expect(runOutcome(at(), clock.now())).toBe('completed')
    expect(runEndedAt(at(), clock.now())).toBe(slot + 106 * MIN)
    expect(missedSteps(at(), clock.now())).toEqual([])
  })

  it('step 2 overdue and the last step done anyway: completed, step 2 missed', () => {
    const completed = [slot + 30 * MIN, null, slot + 100 * MIN]
    const steps = progress(dueAts, completed)

    expect(runOutcome(steps, slot + 100 * MIN)).toBe('completed')
    expect(missedSteps(steps, slot + 100 * MIN)).toEqual([1])
    expect(canComplete(steps, 1, slot + 100 * MIN)).toBe(false)
  })

  it('the last step never done: the run times out at its last deadline', () => {
    const completed = [slot + 30 * MIN, slot + 95 * MIN, null]
    const steps = progress(dueAts, completed)

    expect(runOutcome(steps, slot + 120 * MIN)).toBe('running')
    expect(runOutcome(steps, slot + 120 * MIN + 1)).toBe('timed_out')
    expect(runEndedAt(steps, slot + 120 * MIN + 1)).toBe(slot + 120 * MIN)
    expect(canComplete(steps, 2, slot + 120 * MIN + 1)).toBe(false)
    expect(missedSteps(steps, slot + 120 * MIN + 1)).toEqual([2])
  })
})

describe('recoveryGraceFor - the grace period on a scaled clock', () => {
  it('is the default grace in real time', () => {
    expect(recoveryGraceFor(1)).toBe(DEFAULT_RECOVERY_GRACE_MS)
  })

  it('is five real minutes of demo time at scale 60 (five demo hours)', () => {
    expect(recoveryGraceFor(60)).toBe(5 * 60 * MINUTE_MS)
  })

  it('keeps a demo tick that fired one real minute late from being marked', () => {
    const slot = 0
    const openedAt = slot + 60 * MINUTE_MS // one real minute late at scale 60
    expect(
      recoveryFor({
        slot,
        skippedSlots: 0,
        openedAt,
        deadlines: [openedAt + MINUTE_MS],
        graceMs: recoveryGraceFor(60),
      }),
    ).toBeNull()
  })

  it('refuses a scale that is not a positive number', () => {
    expect(() => recoveryGraceFor(0)).toThrow(RangeError)
  })
})
