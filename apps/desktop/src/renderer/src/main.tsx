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

followSystemTheme()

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
        message: 'Desktop connection failed. Reopen WEFT to retry.',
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
