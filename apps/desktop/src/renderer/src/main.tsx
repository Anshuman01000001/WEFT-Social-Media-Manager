import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { followSystemTheme } from './app/theme'
import { createStateSource } from './state/chooseSource'
import { connectSource } from './state/liveStore'
import './styles.css'

const container = document.getElementById('root')

if (!container) {
  throw new Error('The #root element is missing from index.html')
}

followSystemTheme()

// Sample data or the cloud, as the app was started (WEFT_STATE_SOURCE).
void createStateSource(window.weft).then(connectSource)

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
