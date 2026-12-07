/**
 * App shell. Hash routing (GitHub Pages friendly): #/editor (default), #/play, #/play/dm, #/display (TV window, DSP-01).
 * Ticket ED-01 replaces the placeholders with the real editor/player.
 */
import { useEffect, useState } from 'react'

type Route = 'editor' | 'play' | 'dm'

function readRoute(): Route {
  const h = window.location.hash
  if (h.startsWith('#/play/dm')) return 'dm'
  if (h.startsWith('#/play')) return 'play'
  return 'editor'
}

export default function App() {
  const [route, setRoute] = useState<Route>(readRoute)
  useEffect(() => {
    const onHash = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <header style={{ display: 'flex', gap: 16, padding: '8px 16px', borderBottom: '1px solid var(--border)' }}>
        <strong>Adventure Builder</strong>
        <a href="#/editor">Editor</a>
        <a href="#/play">Play</a>
        <a href="#/play/dm">DM</a>
      </header>
      <main style={{ flex: 1, padding: 16 }}>
        {route === 'editor' && <p>Editor goes here (tickets ED-*).</p>}
        {route === 'play' && <p>Player goes here (tickets P-*).</p>}
        {route === 'dm' && <p>DM mode goes here (tickets DM-*).</p>}
      </main>
    </div>
  )
}
