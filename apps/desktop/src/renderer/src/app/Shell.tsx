import type { JSX } from 'react'
import { TopBar } from '../components/TopBar'
import { Placeholder } from '../screens/Placeholder'
import { screenInfo, useNavigation } from './navigation'

/** The app frame: the top bar, and the screen the menu points at. */
export function Shell(): JSX.Element {
  const { label } = screenInfo(useNavigation((s) => s.screen))

  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col">
      <TopBar title={label} />
      <main className="flex-1 p-6">
        <Placeholder title={label} />
      </main>
    </div>
  )
}
