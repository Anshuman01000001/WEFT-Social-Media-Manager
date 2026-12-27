import { Settings } from '../screens/Settings'
import { useText, useTimeFormat } from './timeFormat'
import { useEffect, useState, type JSX } from 'react'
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
  const [settings, setSettings] = useState(false)
  const t = useText()
  const language = useTimeFormat((s) => s.language)
  useEffect(() => {
    document.documentElement.lang = language
  }, [language])
  useEffect(() => {
    const live = () => {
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
        {settings ? <Settings /> : <ScreenFor screen={screen} label={label} />}
      </main>
    </div>
  )
}
