import { Settings } from 'lucide-react'
import { Inbox } from './Inbox'
import { useText, useTimeFormat } from '../app/timeFormat'
import type { JSX } from 'react'
import { NavMenu } from './NavMenu'

/**
 * The bar across the top: menu, the WEFT name and the current screen on the
 * left. The clock format is a device preference (KAN-49).
 */
export function TopBar({
  title,
  onSettings,
}: {
  title: string
  onSettings?: () => void
}): JSX.Element {
  const t = useText()
  const { format, toggle } = useTimeFormat()
  return (
    <header className="bg-background flex h-12 shrink-0 items-center gap-3 border-b px-3">
      <NavMenu />
      <span className="text-sm font-semibold tracking-[0.2em]">WEFT</span>
      <span aria-hidden className="text-muted-foreground">
        ·
      </span>
      <span className="text-muted-foreground text-sm">{title}</span>
      <div className="ml-auto flex items-center gap-2" data-slot="top-bar-actions">
        <button
          type="button"
          onClick={toggle}
          aria-label={`Use ${format === '24' ? '12' : '24'}-hour time`}
          className="text-muted-foreground hover:bg-accent rounded-md px-2 py-1 text-xs"
        >
          {format}h
        </button>
        <Inbox />
        <button
          className="hover:bg-accent rounded-md p-2"
          aria-label={t('General settings', 'Configurações gerais')}
          onClick={onSettings}
        >
          <Settings className="size-4" />
        </button>
      </div>
    </header>
  )
}
