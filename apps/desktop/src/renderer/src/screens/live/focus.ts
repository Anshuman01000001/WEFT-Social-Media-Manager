/**
 * Switching between running workflows in seconds (KAN-58).
 *
 * Pure: which run a number key picks, and which items a focus shows. The
 * screen listens for the keys and holds the focus; this file only decides.
 */
import type { LiveRow } from './model'

/** The keys that pick a workflow: 1 to 9, in the order the rows are drawn. */
const JUMP_KEYS = new Set(['1', '2', '3', '4', '5', '6', '7', '8', '9'])

/**
 * The run a number key jumps to: the nth of the running workflows, 1-based.
 * Null for any other key, and for a number past the last row.
 */
export function jumpTarget(rows: readonly LiveRow[], key: string): string | null {
  if (!JUMP_KEYS.has(key)) return null
  return rows[Number(key) - 1]?.runId ?? null
}

/**
 * The items to draw. A focus shows its run alone; everything else shows all of
 * them. A focus on a run that has since ended falls back to showing them all.
 */
export function focusVisible<T extends { row: LiveRow }>(
  shown: readonly T[],
  focusedRunId: string | null,
): T[] {
  if (focusedRunId === null) return [...shown]
  const focused = shown.find((item) => item.row.runId === focusedRunId)
  return focused ? [focused] : [...shown]
}
