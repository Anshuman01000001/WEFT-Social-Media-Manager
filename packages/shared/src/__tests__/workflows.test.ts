import { describe, expect, it } from 'vitest'
import { MINUTE_MS } from '../rules'
import type { Step, Workflow } from '../types'
import {
  checkDraft,
  describeChanges,
  describeMinutes,
  type SavedWorkflow,
  type WorkflowDraft,
} from '../workflows'

const NOW = 1_766_000_000_000
const HOUR = 60
const DAY = 24 * HOUR

function draft(overrides: Partial<WorkflowDraft> = {}): WorkflowDraft {
  return {
    id: null,
    name: 'Post a reel',
    color: '#e11d48',
    icon: 'clapperboard',
    tag: 'Social media',
    isActive: true,
    nextStartAt: NOW + HOUR * MINUTE_MS,
    loopIntervalMinutes: DAY,
    steps: [
      { id: null, title: 'Film', estimateMinutes: 30 },
      { id: null, title: 'Edit', estimateMinutes: 45 },
    ],
    ...overrides,
  }
}

const problemsOf = (d: WorkflowDraft, savedNextStartAt?: number) =>
  checkDraft(d, { now: NOW, savedNextStartAt }).problems.map((p) => p.message)

describe('checkDraft', () => {
  it('accepts a complete draft and totals its steps', () => {
    const result = checkDraft(draft(), { now: NOW })
    expect(result.problems).toEqual([])
    expect(result.totalMinutes).toBe(75)
    expect(result.shortBurst).toBe(false)
  })

  it('needs a name, and keeps it short', () => {
    expect(problemsOf(draft({ name: '   ' }))).toEqual(['Give the workflow a name.'])
    expect(problemsOf(draft({ name: 'x'.repeat(61) }))).toEqual(['Keep the name to 60 characters.'])
  })

  it('allows no tag, but not an empty or long one', () => {
    expect(problemsOf(draft({ tag: null }))).toEqual([])
    expect(problemsOf(draft({ tag: ' ' }))).toEqual(['A tag needs a name.'])
    expect(problemsOf(draft({ tag: 'x'.repeat(31) }))).toEqual(['Keep the tag to 30 characters.'])
  })

  it('needs at least one step, each named and at least a minute long', () => {
    expect(problemsOf(draft({ steps: [] }))).toEqual(['Add at least one step.'])
    expect(
      problemsOf(
        draft({
          steps: [
            { id: null, title: '', estimateMinutes: 10 },
            { id: null, title: 'Edit', estimateMinutes: 0 },
            { id: null, title: 'Post', estimateMinutes: 2.5 },
          ],
        }),
      ),
    ).toEqual([
      'Give step 1 a name.',
      'Step 2 needs a length of at least 1 minute.',
      'Step 3 needs a length of at least 1 minute.',
    ])
  })

  it('needs the repeat interval to be longer than the total, so runs never overlap', () => {
    expect(problemsOf(draft({ loopIntervalMinutes: 75 }))).toEqual([
      'It must repeat less often than it takes: more than 1 h 15 min, so two runs never overlap.',
    ])
    expect(problemsOf(draft({ loopIntervalMinutes: 0 }))).toEqual([
      'Set how often the workflow repeats.',
    ])
  })

  it('asks "are you sure?" when less than 12 hours separate one run from the next', () => {
    expect(
      checkDraft(draft({ loopIntervalMinutes: 75 + 11 * HOUR }), { now: NOW }).shortBurst,
    ).toBe(true)
    expect(
      checkDraft(draft({ loopIntervalMinutes: 75 + 12 * HOUR }), { now: NOW }).shortBurst,
    ).toBe(false)
  })

  it('refuses a first run in the past, unless an edit left the saved start alone', () => {
    const past = NOW - 2 * HOUR * MINUTE_MS
    expect(problemsOf(draft({ nextStartAt: past }))).toEqual([
      "The first run can't start in the past.",
    ])
    expect(problemsOf(draft({ id: 'wf-1', nextStartAt: past }), past)).toEqual([])
  })
})

describe('describeMinutes', () => {
  it('reads days, hours and minutes', () => {
    expect(describeMinutes(45)).toBe('45 min')
    expect(describeMinutes(120)).toBe('2 h')
    expect(describeMinutes(DAY + 3 * HOUR + 5)).toBe('1 d 3 h 5 min')
  })
})

function saved(
  steps: [string, string, number][],
  overrides: Partial<Workflow> = {},
): SavedWorkflow {
  const workflow: Workflow = {
    id: 'wf-1',
    name: 'Post a reel',
    color: '#e11d48',
    icon: 'clapperboard',
    tag: null,
    isActive: true,
    deletedAt: null,
    nextStartAt: NOW,
    loopIntervalMinutes: DAY,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
  return {
    workflow,
    steps: steps.map(([id, title, estimateMinutes], i): Step => ({
      id,
      workflowId: 'wf-1',
      position: i + 1,
      title,
      estimateMinutes,
    })),
  }
}

describe('describeChanges', () => {
  const base = saved([
    ['a', 'Film', 30],
    ['b', 'Edit', 45],
    ['c', 'Caption', 10],
    ['d', 'Publish', 5],
  ])

  it('logs a new workflow and each of its steps', () => {
    expect(describeChanges(null, base).map((e) => e.kind)).toEqual([
      'workflow_created',
      'step_added',
      'step_added',
      'step_added',
      'step_added',
    ])
  })

  it('logs each changed field, and pausing or resuming', () => {
    const after = saved(
      [
        ['a', 'Film', 30],
        ['b', 'Edit', 45],
        ['c', 'Caption', 10],
        ['d', 'Publish', 5],
      ],
      { name: 'Reel', tag: 'Social media', isActive: false },
    )
    expect(describeChanges(base, after)).toEqual([
      {
        kind: 'workflow_edited',
        stepId: null,
        detail: { field: 'name', from: 'Post a reel', to: 'Reel' },
      },
      {
        kind: 'workflow_edited',
        stepId: null,
        detail: { field: 'tag', from: null, to: 'Social media' },
      },
      { kind: 'workflow_paused', stepId: null, detail: {} },
    ])
  })

  it('logs a removed step without calling every later step "moved"', () => {
    const after = saved([
      ['b', 'Edit', 45],
      ['c', 'Caption', 10],
      ['d', 'Publish', 5],
    ])
    expect(describeChanges(base, after)).toEqual([
      {
        kind: 'step_removed',
        stepId: 'a',
        detail: { title: 'Film', estimateMinutes: 30, position: 1 },
      },
    ])
  })

  it('logs only the step that was dragged as moved', () => {
    // Publish dragged to the top.
    const after = saved([
      ['d', 'Publish', 5],
      ['a', 'Film', 30],
      ['b', 'Edit', 45],
      ['c', 'Caption', 10],
    ])
    expect(describeChanges(base, after)).toEqual([
      { kind: 'step_moved', stepId: 'd', detail: { title: 'Publish', from: 4, to: 1 } },
    ])
  })

  it('logs added, renamed and re-timed steps', () => {
    const after = saved([
      ['a', 'Film it', 30],
      ['b', 'Edit', 60],
      ['c', 'Caption', 10],
      ['d', 'Publish', 5],
      ['e', 'Reply to comments', 15],
    ])
    expect(describeChanges(base, after)).toEqual([
      { kind: 'step_renamed', stepId: 'a', detail: { from: 'Film', to: 'Film it' } },
      { kind: 'step_retimed', stepId: 'b', detail: { from: 45, to: 60 } },
      {
        kind: 'step_added',
        stepId: 'e',
        detail: { title: 'Reply to comments', estimateMinutes: 15, position: 5 },
      },
    ])
  })
})
