import type { JSX } from 'react'
import { TopBar } from '../components/TopBar'
import { Placeholder } from '../screens/Placeholder'
import { LiveWorkflows } from '../screens/live/LiveWorkflows'
import { screenInfo, useNavigation } from './navigation'

/** The app frame: the top bar, and the screen the menu points at. */
export function Shell(): JSX.Element {
  const screen = useNavigation((s) => s.screen)
  const { label } = screenInfo(screen)

  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col">
      <TopBar title={label} />
      <main className="flex-1 p-6">
        {screen === 'live' ? <LiveWorkflows /> : <Placeholder title={label} />}
      </main>
    </div>
  )
}
