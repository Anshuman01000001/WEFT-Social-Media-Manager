import { MINUTE_MS, type Workflow } from '@weft/shared'
import { describe, expect, it } from 'vitest'
import {
  fromDateTimeInputs,
  matchesSearch,
  moveStep,
  newDraft,
  nextFullHour,
  oneSlipApart,
  sortRows,
  tagsIn,
  toDateInput,
  toDaysHours,
  toHoursMinutes,
  toTimeInput,
  type EditorStep,
  type SetupRow,
  type SortId,
} from './model'

const T0 = new Date(2026, 11, 22, 9, 30).getTime()

function workflow(id: string, extra: Partial<Workflow> = {}): Workflow {
  return {
    id,
    name: id,
    color: '#e11d48',
    icon: 'calendar',
    tag: null,
    isActive: true,
    deletedAt: null,
    loopIntervalMinutes: 1440,
    nextStartAt: T0,
    createdAt: T0,
    updatedAt: T0,
    ...extra,
  }
}

function row(id: string, stepCount: number, extra: Partial<Workflow> = {}): SetupRow {
  return {
    workflow: workflow(id, extra),
    steps: Array.from({ length: stepCount }, (_, i) => ({
      id: `${id}-${i}`,
      workflowId: id,
      position: i + 1,
      title: `S${i + 1}`,
      estimateMinutes: 10,
    })),
    totalMinutes: stepCount * 10,
    hasOpenRun: false,
  }
}

describe('Filter by: the six orders, paused workflows last', () => {
  const rows = [
    row('a', 2, { nextStartAt: T0 + 3, createdAt: T0 - 1 }),
    row('b', 4, { nextStartAt: T0 + 1, createdAt: T0 - 3 }),
    row('c', 1, { nextStartAt: T0 + 2, createdAt: T0 - 2 }),
    row('paused', 9, { nextStartAt: T0, createdAt: T0, isActive: false }),
  ]
  const order = (sort: SortId) => sortRows(rows, sort).map((r) => r.workflow.id)

  it.each<[SortId, string[]]>([
    ['next_asc', ['b', 'c', 'a', 'paused']],
    ['next_desc', ['a', 'c', 'b', 'paused']],
    ['created_desc', ['a', 'c', 'b', 'paused']],
    ['created_asc', ['b', 'c', 'a', 'paused']],
    ['steps_desc', ['b', 'a', 'c', 'paused']],
    ['steps_asc', ['c', 'a', 'b', 'paused']],
  ])('%s', (sort, expected) => {
    expect(order(sort)).toEqual(expected)
  })

  it('breaks ties by name', () => {
    const tied = [row('Zebra', 2), row('Apple', 2)]
    expect(sortRows(tied, 'steps_desc').map((r) => r.workflow.id)).toEqual(['Apple', 'Zebra'])
  })
})

describe('search', () => {
  it('matches exact and partial names, ignoring case and accents', () => {
    expect(matchesSearch('Workflow now', 'Workflow now')).toBe(true)
    expect(matchesSearch('Workflow now', 'now')).toBe(true)
    expect(matchesSearch('Café post', 'CAFE')).toBe(true)
    expect(matchesSearch('Workflow now', '')).toBe(true)
  })

  it('allows one slip in words of four letters or more', () => {
    expect(matchesSearch('Newsletter', 'newsleter')).toBe(true) // missing letter
    expect(matchesSearch('Newsletter', 'newsletterr')).toBe(true) // extra letter
    expect(matchesSearch('Newsletter', 'nwesletter')).toBe(true) // swapped letters
    expect(matchesSearch('Post a reel', 'rele')).toBe(true) // two letters swapped
    expect(matchesSearch('Weekly lookbook', 'weekly lookbok')).toBe(true) // every word must match
  })

  it('does not stretch to unrelated names', () => {
    expect(matchesSearch('Newsletter', 'nwsltr')).toBe(false) // two slips
    expect(matchesSearch('Post a reel', 'pots')).toBe(true) // swapped: still one slip
    expect(matchesSearch('Post a reel', 'pst')).toBe(false) // short words must match as typed
    expect(matchesSearch('Weekly lookbook', 'weekly newsletter')).toBe(false)
  })

  it('counts one slip correctly', () => {
    expect(oneSlipApart('reel', 'reel')).toBe(true)
    expect(oneSlipApart('reel', 'real')).toBe(true)
    expect(oneSlipApart('reel', 'erel')).toBe(true)
    expect(oneSlipApart('reel', 'rel')).toBe(true)
    expect(oneSlipApart('reel', 'rale')).toBe(false)
  })
})

describe('tags', () => {
  it('lists every tag in use once, A to Z', () => {
    expect(
      tagsIn([
        workflow('a', { tag: 'Social media' }),
        workflow('b', { tag: 'Email' }),
        workflow('c', { tag: 'Social media' }),
        workflow('d'),
      ]),
    ).toEqual(['Email', 'Social media'])
  })
})

describe('the editor fields', () => {
  it('splits minutes for the step and interval fields', () => {
    expect(toHoursMinutes(95)).toEqual({ hours: 1, minutes: 35 })
    expect(toDaysHours(26 * 60)).toEqual({ days: 1, hours: 2 })
  })

  it('reads the date and time inputs in local time, and back', () => {
    const at = new Date(2026, 11, 24, 14, 5).getTime()
    expect(toDateInput(at)).toBe('2026-12-24')
    expect(toTimeInput(at)).toBe('14:05')
    expect(fromDateTimeInputs('2026-12-24', '14:05')).toBe(at)
    expect(fromDateTimeInputs('', '14:05')).toBeNaN()
  })

  it('defaults the first run to the next full hour', () => {
    expect(nextFullHour(T0)).toBe(new Date(2026, 11, 22, 10, 0).getTime())
    expect(nextFullHour(T0) - T0).toBe(30 * MINUTE_MS)
  })

  it('starts a new workflow on a colour no other workflow uses, with the calendar icon', () => {
    const draft = newDraft(T0, [
      workflow('a', { color: '#e11d48' }),
      workflow('b', { color: '#ea580c' }),
    ])
    expect(draft).toMatchObject({ id: null, color: '#d97706', icon: 'calendar', steps: [] })
  })

  it('moves a dragged step to where it was dropped', () => {
    const step = (key: string): EditorStep => ({
      key,
      id: null,
      title: key,
      hours: '0',
      minutes: '5',
    })
    const steps = ['a', 'b', 'c', 'd'].map(step)
    expect(moveStep(steps, 'd', 'a').map((s) => s.key)).toEqual(['d', 'a', 'b', 'c'])
    expect(moveStep(steps, 'a', 'c').map((s) => s.key)).toEqual(['b', 'c', 'a', 'd'])
  })
})
