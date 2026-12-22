import type { JSX } from 'react'
import { TopBar } from '../components/TopBar'
import { Placeholder } from '../screens/Placeholder'
import { LiveWorkflows } from '../screens/live/LiveWorkflows'
import { WorkflowSetup } from '../screens/setup/WorkflowSetup'
import { screenInfo, useNavigation, type ScreenId } from './navigation'

function ScreenFor({ screen, label }: { screen: ScreenId; label: string }): JSX.Element {
  if (screen === 'live') return <LiveWorkflows />
  if (screen === 'setup') return <WorkflowSetup />
  return <Placeholder title={label} />
}

/** The app frame: the top bar, and the screen the menu points at. */
export function Shell(): JSX.Element {
  const screen = useNavigation((s) => s.screen)
  const { label } = screenInfo(screen)

  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col">
      <TopBar title={label} />
      <main className="flex-1 p-6">
        <ScreenFor screen={screen} label={label} />
      </main>
    </div>
  )
}
