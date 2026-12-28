import { ManualClock, type LiveState } from '@weft/shared'
import { describe, expect, it } from 'vitest'
import { createSampleSource } from '../../state/sampleSource'
import { focusVisible, jumpTarget } from './focus'
import { buildRows, type LiveRow } from './model'

const T0 = 1_766_000_000_000

/** The running workflows of the sample world at T0, nearest deadline first. */
function sampleRows(): LiveRow[] {
  let state: LiveState | null = null
  createSampleSource({ clock: ManualClock.at(T0), latencyMs: 0 }).subscribe({
    onState: (s) => (state = s),
    onConnection: () => {},
  })
  return buildRows(state as unknown as LiveState, T0)
}

describe('jumping between running workflows', () => {
  it('picks the nth workflow, in the order they are drawn', () => {
    const rows = sampleRows()
    expect(rows.map((r) => r.workflowName)).toEqual([
      'Newsletter',
      'Restock post',
      'Post a reel',
      'Weekly lookbook',
    ])
    expect(jumpTarget(rows, '1')).toBe(rows[0]?.runId)
    expect(jumpTarget(rows, '3')).toBe(rows[2]?.runId)
  })

  it('ignores keys that are not a number', () => {
    const rows = sampleRows()
    expect(jumpTarget(rows, '0')).toBeNull()
    expect(jumpTarget(rows, 'a')).toBeNull()
    expect(jumpTarget(rows, 'Enter')).toBeNull()
  })

  it('ignores a number past the last row', () => {
    const rows = sampleRows()
    expect(jumpTarget(rows, '9')).toBeNull()
  })
})

describe('focusing one workflow', () => {
  it('shows the focused run alone', () => {
    const rows = sampleRows().map((row) => ({ row }))
    const focused = rows[1] as { row: LiveRow }
    expect(focusVisible(rows, focused.row.runId).map((item) => item.row.runId)).toEqual([
      focused.row.runId,
    ])
  })

  it('shows every workflow with no focus', () => {
    const rows = sampleRows().map((row) => ({ row }))
    expect(focusVisible(rows, null)).toHaveLength(rows.length)
  })

  it('falls back to everything when the focused run has ended', () => {
    const rows = sampleRows().map((row) => ({ row }))
    expect(focusVisible(rows, 'run-that-ended')).toHaveLength(rows.length)
  })
})
