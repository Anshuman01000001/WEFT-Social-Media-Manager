import { useText } from '../app/timeFormat'
import { Menu } from 'lucide-react'
import type { JSX } from 'react'
import { SCREENS, useNavigation, type ScreenId } from '../app/navigation'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu'

/** The hamburger button (top-left) and the dropdown of screens under it. KAN-19. */
export function NavMenu(): JSX.Element {
  const t = useText()

  const screen = useNavigation((s) => s.screen)
  const go = useNavigation((s) => s.go)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t('Open menu', 'Abrir menu')}
          className="hover:bg-accent focus-visible:ring-ring inline-flex size-8 items-center justify-center rounded-md outline-none focus-visible:ring-2"
        >
          <Menu className="size-5" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuRadioGroup value={screen} onValueChange={(next) => go(next as ScreenId)}>
          {SCREENS.map((item) => (
            <DropdownMenuRadioItem key={item.id} value={item.id} disabled={item.soon}>
              {t(
                item.label,
                {
                  live: 'Fluxos ativos',
                  setup: 'Configurar fluxos',
                  history: 'Histórico e uso',
                  reports: 'Relatórios',
                }[item.id],
              )}
              {item.soon && (
                <span className="text-muted-foreground ml-auto text-xs">
                  {t('Soon', 'Em breve')}
                </span>
              )}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
