/**
 * App shell. Hash routing (GitHub Pages friendly):
 *   #/          home (pick / continue an adventure)
 *   #/play      play as players
 *   #/dm        run as DM
 *   #/display   TV window (no header)
 *   #/editor    the editor (tickets ED-*)
 */
import { useEffect, useState } from 'react'
import { Home } from './app/Home'
import { DisplayView } from './player/display/DisplayView'
import { PlayScreen } from './player/PlayScreen'
import { usePlayer } from './player/store'

type Route = 'home' | 'play' | 'dm' | 'display' | 'editor'

function readRoute(): Route {
  const h = window.location.hash.replace(/^#\/?/, '')
  if (h.startsWith('play')) return 'play'
  if (h.startsWith('dm')) return 'dm'
  if (h.startsWith('display')) return 'display'
  if (h.startsWith('editor')) return 'editor'
  return 'home'
}

export default function App() {
  const [route, setRoute] = useState<Route>(readRoute)
  const title = usePlayer((s) => s.adventure?.title)
  const storageError = usePlayer((s) => s.storageError)
  useEffect(() => {
    const onHash = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  useEffect(() => {
    if (route !== 'display') document.title = title ? `${title} — Adventure Builder` : 'Adventure Builder'
  }, [route, title])

  if (route === 'display') return <DisplayView />
  const link = (r: Route, label: string, href: string) => (
    <a href={href} className={route === r ? 'active' : undefined}>
      {label}
    </a>
  )
  return (
    <div>
      <header className="app-header">
        <span className="brand">Adventure Builder</span>
        {link('home', 'Home', '#/')}
        {title && link('play', 'Play', '#/play')}
        {title && link('dm', 'DM', '#/dm')}
        {link('editor', 'Editor', '#/editor')}
        <span className="spacer" />
        {title && <span className="member-sub">{title}</span>}
      </header>
      {storageError && <div className="error" style={{ padding: '6px 18px' }}>{storageError}</div>}
      {route === 'home' && <Home />}
      {route === 'play' && <PlayScreen dm={false} />}
      {route === 'dm' && <PlayScreen dm={true} />}
      {route === 'editor' && (
        <div className="home">
          <h1>Editor</h1>
          <p>The visual editor is coming next (tickets ED-* in docs/PLAN.md). For now, adventures are written as JSON and imported from the home screen.</p>
        </div>
      )}
    </div>
  )
}
