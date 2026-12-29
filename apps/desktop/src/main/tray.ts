import { app, Menu, nativeImage, Tray } from 'electron'
import icon from '../../build/icon.png?asset'
import { text } from './text'

let tray: Tray | undefined
let paused = false
let count = 0
export function notificationsPaused() {
  return paused
}
export function setCount(value: number) {
  if (!Number.isSafeInteger(value) || value < 0 || value === count) return
  count = value
  refresh()
}
let open: () => void
function refresh() {
  if (!tray) return
  const strings = text()
  const label = strings.running(count)
  tray.setToolTip('WEFT · ' + label)
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: strings.open, click: open },
      { label, enabled: false },
      {
        type: 'checkbox',
        label: strings.pause,
        checked: paused,
        click: () => {
          paused = !paused
          refresh()
        },
      },
      { type: 'separator' },
      { label: strings.quit, click: () => app.quit() },
    ]),
  )
}

/** Rebuild the menu, so a change of language shows up straight away. */
export function refreshTray(): void {
  refresh()
}
export function createTray(show: () => void) {
  open = show
  const size = process.platform === 'darwin' ? 18 : 24
  tray = new Tray(nativeImage.createFromPath(icon).resize({ width: size, height: size }))
  tray.on('click', show)
  refresh()
}
