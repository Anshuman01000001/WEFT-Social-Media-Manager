import type { JSX } from 'react'
import { NavMenu } from './NavMenu'

/**
 * The bar across the top: menu, the WEFT name and the current screen on the
 * left. The right side is kept free for the bell (KAN-57) and the profile
 * menu (KAN-20).
 */
export function TopBar({ title }: { title: string }): JSX.Element {
  return (
    <header className="bg-background flex h-12 shrink-0 items-center gap-3 border-b px-3">
      <NavMenu />
      <span className="text-sm font-semibold tracking-[0.2em]">WEFT</span>
      <span aria-hidden className="text-muted-foreground">
        ·
      </span>
      <span className="text-muted-foreground text-sm">{title}</span>
      <div className="ml-auto flex items-center gap-2" data-slot="top-bar-actions" />
    </header>
  )
}
