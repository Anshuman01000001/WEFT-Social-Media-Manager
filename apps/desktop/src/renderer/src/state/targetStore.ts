import { create } from 'zustand'
import type { ConnectionTarget } from '@weft/shared'

/**
 * Which Worker the app is talking to.
 *
 * The main process knows. One store keeps the answer, so the settings
 * screen and the connect panel cannot disagree about it and only one round
 * trip is needed to learn it.
 */
interface TargetState {
  target: ConnectionTarget | null
  set: (target: ConnectionTarget | null) => void
}

export const useTargetStore = create<TargetState>()((set) => ({
  target: null,
  set: (target) => set({ target }),
}))

/** Ask the main process which Worker is in use, and remember the answer. */
export function refreshTarget(): void {
  void window.weft?.state
    ?.target?.()
    .then((next) => useTargetStore.getState().set(next))
    .catch(() => useTargetStore.getState().set(null))
}

/** The Worker in use, or null before the main process has answered. */
export function useTarget(): ConnectionTarget | null {
  return useTargetStore((s) => s.target)
}
