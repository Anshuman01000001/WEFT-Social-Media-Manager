import { Connect } from '../screens/Connect'
import { History } from '../screens/History'
import { useLiveStore } from '../state/liveStore'
import { Settings } from '../screens/Settings'
import { useText, useTimeFormat } from './timeFormat'
import { useEffect, useState, type JSX } from 'react'
import { TopBar } from '../components/TopBar'
import { Placeholder } from '../screens/Placeholder'
import { LiveWorkflows } from '../screens/live/LiveWorkflows'
import { WorkflowSetup } from '../screens/setup/WorkflowSetup'
import { screenInfo, useNavigation, type ScreenId } from './navigation'

function ScreenFor({
  screen,
  label,
  target,
}: {
  screen: ScreenId
  label: string
  target: { id?: string; sequence: number }
}): JSX.Element {
  if (screen === 'live') return <LiveWorkflows key={target.sequence} initialRunId={target.id} />
  if (screen === 'history') return <History />
  if (screen === 'setup') return <WorkflowSetup />
  return <Placeholder title={label} />
}

/** The app frame: the top bar, and the screen the menu points at. */
export function Shell(): JSX.Element {
  const screen = useNavigation((s) => s.screen)
  const [target, setTarget] = useState<{ id?: string; sequence: number }>({ sequence: 0 })
  const [settings, setSettings] = useState(false)
  const t = useText()
  const language = useTimeFormat((s) => s.language)
  useEffect(() => {
    document.documentElement.lang = language
  }, [language])
  useEffect(() => {
    const live = (id?: string) => {
      setTarget((prev) => ({ id, sequence: prev.sequence + 1 }))
      setSettings(false)
      useNavigation.getState().go('live')
    }
    const stop = window.weft?.onLive?.(live)
    const off = useNavigation.subscribe(() => setSettings(false))
    return () => {
      stop?.()
      off()
    }
  }, [])
  const connection = useLiveStore((s) => s.connection)
  if (connection.status === 'offline' && connection.reason === 'needs-setup')
    return (
      <main className="grid min-h-screen place-items-center p-6">
        <Connect />
      </main>
    )
  const label = settings
    ? t('General settings', 'Configurações gerais')
    : t(
        screenInfo(screen).label,
        {
          live: 'Fluxos ativos',
          setup: 'Configurar fluxos',
          history: 'Histórico e uso',
          reports: 'Relatórios',
        }[screen],
      )

  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col">
      <TopBar title={label} onSettings={() => setSettings(!settings)} />
      <main className="flex-1 p-6">
        {settings ? <Settings /> : <ScreenFor target={target} screen={screen} label={label} />}
      </main>
    </div>
  )
}
