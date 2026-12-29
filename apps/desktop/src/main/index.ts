import { createTray } from './tray'
import { join } from 'node:path'
import { STATE_CHANNELS } from './channels'
import { BrowserWindow, app, shell, globalShortcut } from 'electron'
import icon from '../../build/icon.png?asset'
import { registerStateBridge } from './stateBridge'
import { stateSourceKind } from './stateSourceKind'

/**
 * The main process.
 *
 * It owns the window, the tray and the OS notifications. It does not decide
 * anything about workflows - that is the worker's job.
 */
function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1100,
    height: 720,
    show: false,
    autoHideMenuBar: true,
    // The app icon, on the window and in the taskbar. macOS takes the icon
    // from the bundle instead, so it is not set there.
    ...(process.platform === 'linux' || process.platform === 'win32' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      // The renderer gets no Node access. Everything it needs goes through
      // the preload script's contextBridge.
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  // Links to the outside world open in the user's browser, not in the app.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  // In development the renderer is served by Vite. In a packaged build it is
  // a file on disk.
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault())
  const rendererUrl = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL']
  if (rendererUrl) {
    void mainWindow.loadURL(rendererUrl)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// XWayland also sets WAYLAND_DISPLAY. An explicit X11 launch needs X11 grabs.
if (process.platform === 'linux') {
  const wayland =
    process.env['WAYLAND_DISPLAY'] && app.commandLine.getSwitchValue('ozone-platform') !== 'x11'
  const flag = wayland ? 'enable-features' : 'disable-features'
  const features = app.commandLine.getSwitchValue(flag)
  app.commandLine.appendSwitch(flag, [features, 'GlobalShortcutsPortal'].filter(Boolean).join(','))
}
app.on('will-quit', () => {
  // A second instance quits before the app is ready, and Electron refuses
  // the shortcut calls until it is. Without the guard the second instance
  // crashes on its way out instead of closing quietly.
  if (app.isReady()) globalShortcut.unregisterAll()
})

function showLive(runId?: string) {
  const win = BrowserWindow.getAllWindows()[0]
  if (!win) {
    createWindow()
    return
  }
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
  win.webContents.send(STATE_CHANNELS.live, runId)
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (app.isReady()) showLive()
  })
  app.whenReady().then(() => {
    // The package is scoped (@weft/desktop), but the app on screen is WEFT.
    // Without this the user-data folder is ".config/@weft/desktop".
    app.setName('WEFT')

    // Required on Windows for notifications and taskbar grouping to work.
    app.setAppUserModelId('com.weft.app')

    // The live state's bridge to the renderer. KAN-53 drives `publishState`
    // and `publishConnection` from its GET /state poll (see stateBridge.ts).
    registerStateBridge(
      () => BrowserWindow.getAllWindows()[0] ?? null,
      stateSourceKind(process.env, app.isPackaged),
      showLive,
    )

    createWindow()

    createTray(() => showLive())
    const registered = globalShortcut.register('CommandOrControl+Shift+Space', () => showLive())
    if (!registered)
      console.warn(
        'WEFT global shortcut unavailable. Check shortcut conflicts or portal permissions.',
      )
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
}
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
