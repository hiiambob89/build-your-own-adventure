/**
 * App shell. Hash routing (GitHub Pages friendly):
 *   #/          home (pick / continue an adventure)
 *   #/play      play as players
 *   #/dm        run as DM
 *   #/display   TV window (no header)
 *   #/editor    the editor (tickets ED-*)
 *   #/join/CODE a phone joining a hosted game (src/net)
 *   #/s/<data>  a share link (src/share)
 */
import { UpdateNotice } from './app/UpdateNotice'
import { lazy, Suspense, useEffect, useState } from 'react'
import { Home } from './app/Home'
import { JoinScreen } from './net/JoinScreen'
import { SharedLink } from './share/SharedLink'
import { DisplayView } from './player/display/DisplayView'
import { PlayScreen } from './player/PlayScreen'
import { usePlayer } from './player/store'
import { getPrefs, setPrefs } from './storage'
import { ErrorBoundary, isStaleChunkError, reloadForUpdate } from './app/ErrorBoundary'

// the editor (React Flow, forms) is the heaviest part; players and phones never download it
const EditorView = lazy(() =>
  import('./editor/EditorView').then(
    (m) => ({ default: m.EditorView }),
    (e) => {
      // a tab opened before a deploy asks for an editor file that no longer exists: reload to get the new one
      if (isStaleChunkError(e) && reloadForUpdate()) return new Promise<never>(() => {})
      throw e
    },
  ),
)

type Route = 'home' | 'play' | 'dm' | 'display' | 'editor' | 'join' | 'shared'

function readRoute(): Route {
  const h = window.location.hash.replace(/^#\/?/, '')
  if (h.startsWith('play')) return 'play'
  if (h.startsWith('dm')) return 'dm'
  if (h.startsWith('display')) return 'display'
  if (h.startsWith('editor')) return 'editor'
  if (h.startsWith('join')) return 'join'
  if (h.startsWith('s/')) return 'shared'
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

  if (route === 'display')
    return (
      <ErrorBoundary where="display">
        <DisplayView />
      </ErrorBoundary>
    )
  const link = (r: Route, label: string, href: string) => (
    <a href={href} className={route === r ? 'active' : undefined}>
      {label}
    </a>
  )
  return (
    <div>
      <header className="app-header">
        <span className="brand">Adventure Builder</span>
        {route !== 'join' && (
          <>
            {link('home', 'Home', '#/')}
            {title && link('play', 'Play', '#/play')}
            {title && link('dm', 'DM', '#/dm')}
            {link('editor', 'Editor', '#/editor')}
          </>
        )}
        <span className="spacer" />
        {title && route !== 'join' && <span className="member-sub">{title}</span>}
        <ThemeToggle />
      </header>
      {storageError && (
        <div className="error" style={{ padding: '6px 18px' }}>
          {storageError}
        </div>
      )}
      <UpdateNotice />
      <ErrorBoundary key={route} where={route}>
        {route === 'home' && <Home />}
        {route === 'play' && <PlayScreen dm={false} />}
        {route === 'dm' && <PlayScreen dm={true} />}
        {route === 'editor' && (
          <Suspense fallback={<div className="join card">Loading the editor…</div>}>
            <EditorView />
          </Suspense>
        )}
        {route === 'join' && <JoinScreen />}
        {route === 'shared' && <SharedLink />}
      </ErrorBoundary>
    </div>
  )
}

function ThemeToggle() {
  const [theme, setTheme] = useState(() => getPrefs().theme ?? 'parchment')
  return (
    <button
      className="btn small ghost"
      title="Switch between the parchment look and a plain one"
      onClick={() => {
        const next = theme === 'parchment' ? 'plain' : 'parchment'
        setPrefs({ ...getPrefs(), theme: next })
        document.documentElement.dataset.theme = next
        setTheme(next)
      }}
    >
      {theme === 'parchment' ? '📜 Parchment' : '▫ Plain'}
    </button>
  )
}
