import { app, Menu, nativeImage, Tray } from 'electron'
import icon from '../../build/icon.png?asset'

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
  const label = count + ' running workflow' + (count === 1 ? '' : 's')
  tray.setToolTip('WEFT · ' + label)
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open WEFT', click: open },
      { label, enabled: false },
      {
        type: 'checkbox',
        label: 'Pause desktop notifications',
        checked: paused,
        click: () => {
          paused = !paused
          refresh()
        },
      },
      { type: 'separator' },
      { label: 'Quit WEFT', click: () => app.quit() },
    ]),
  )
}
export function createTray(show: () => void) {
  open = show
  const size = process.platform === 'darwin' ? 18 : 24
  tray = new Tray(nativeImage.createFromPath(icon).resize({ width: size, height: size }))
  tray.on('click', show)
  refresh()
}
