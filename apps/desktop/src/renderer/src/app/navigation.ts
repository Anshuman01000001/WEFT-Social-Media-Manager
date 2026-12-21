import { create } from 'zustand'

/** The screens the hamburger menu leads to. */
export type ScreenId = 'live' | 'setup' | 'history' | 'reports'

export interface ScreenInfo {
  id: ScreenId
  /** The name in the menu and in the top bar. */
  label: string
  /** Planned but not built: shown greyed out with a "Soon" tag. */
  soon: boolean
}

/** Menu order. Labels as chosen for KAN-19. */
export const SCREENS: readonly ScreenInfo[] = [
  { id: 'live', label: 'Live workflows', soon: false }, // KAN-50
  { id: 'setup', label: 'Workflow setup', soon: false }, // KAN-30
  { id: 'history', label: 'History & usage', soon: false }, // KAN-41
  { id: 'reports', label: 'Reports', soon: true }, // extra
]

/** The screen the app opens on. */
const START: ScreenId = 'live'

export function screenInfo(id: ScreenId): ScreenInfo {
  const info = SCREENS.find((s) => s.id === id)
  if (!info) throw new Error(`Unknown screen: ${id}`)
  return info
}

interface NavigationState {
  screen: ScreenId
  /** Show another screen. A "Soon" screen is ignored. */
  go: (screen: ScreenId) => void
}

/**
 * Which screen is showing. A store rather than a router: the app has a
 * handful of screens and no URLs, and anything (a notification, a hotkey)
 * can switch screen by calling `go`.
 */
export const useNavigation = create<NavigationState>()((set) => ({
  screen: START,
  go: (screen) => {
    if (screenInfo(screen).soon) return
    set({ screen })
  },
}))

/** Back to the start screen. For tests. */
export function resetNavigation(): void {
  useNavigation.setState({ screen: START })
}
