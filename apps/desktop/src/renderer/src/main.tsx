import { useTimeFormat } from './app/timeFormat'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { followSystemTheme } from './app/theme'
import { createStateSource } from './state/chooseSource'
import { connectSource, useLiveStore } from './state/liveStore'
import './styles.css'

const container = document.getElementById('root')

if (!container) {
  throw new Error('The #root element is missing from index.html')
}

let stopTheme: (() => void) | undefined
function applyTheme() {
  stopTheme?.()
  const { theme } = useTimeFormat.getState()
  if (theme === 'system') stopTheme = followSystemTheme()
  else document.documentElement.classList.toggle('dark', theme === 'dark')
}
applyTheme()
useTimeFormat.subscribe((next, prev) => {
  if (next.theme !== prev.theme) applyTheme()
})

// The tray and the desktop notifications live in the main process, which has
// no store of its own. Tell it which language to speak.
function applyLanguage() {
  const { language } = useTimeFormat.getState()
  void window.weft?.setLanguage?.(language)
}
applyLanguage()
useTimeFormat.subscribe((next, prev) => {
  if (next.language !== prev.language) applyLanguage()
})

// Sample data or the cloud, as the app was started (WEFT_STATE_SOURCE).
async function start() {
  try {
    if (!window.weft) throw new Error('Preload unavailable')
    const source = await createStateSource(window.weft)
    if (source.kind === 'sample') {
      const data = localStorage.getItem('weft-sample-mail')
      if (data) source.updateSettings?.(JSON.parse(data))
    }
    connectSource(source)
  } catch {
    useLiveStore.setState({
      connection: {
        status: 'offline',
        lastSyncAt: null,
        reason: 'desktop-failed',
      },
    })
  }
}
void start()

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
