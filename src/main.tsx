import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './theme.css'
import './player/mood.css'
import App from './App.tsx'
import { getPrefs } from './storage'
import { ErrorBoundary, reloadForUpdate } from './app/ErrorBoundary'

// Vite reports a failed preload of a code file (stale tab after a deploy): reload once instead of breaking
window.addEventListener('vite:preloadError', (e) => {
  if (reloadForUpdate()) e.preventDefault()
})

document.documentElement.dataset.theme = getPrefs().theme ?? 'parchment'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary where="app">
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
