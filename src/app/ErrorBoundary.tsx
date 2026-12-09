/**
 * Catches crashes so the screen never goes blank.
 * - A stale tab after a deploy asks for code files that no longer exist: reload once to pick up the new version.
 * - Anything else: show what broke, with Reload / Home / Copy details. Saved adventures are untouched.
 */
import { Component, type ReactNode } from 'react'

const STALE = /dynamically imported module|Importing a module script failed|error loading dynamically imported|Failed to fetch|ChunkLoadError|Unable to preload CSS/i
const KEY = 'cyoa:reloadedForUpdate'

/** Reload at most once a minute, so a real outage doesn't loop. Returns true if it reloaded. */
export function reloadForUpdate(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0)
    if (Date.now() - last < 60_000) return false
    sessionStorage.setItem(KEY, String(Date.now()))
  } catch {
    /* private mode: still try once */
  }
  location.reload()
  return true
}

export const isStaleChunkError = (e: unknown) => STALE.test(String((e as Error)?.message ?? e))

interface State {
  error?: Error
}

export class ErrorBoundary extends Component<{ children: ReactNode; where?: string }, State> {
  state: State = {}
  static getDerivedStateFromError(error: Error): State {
    return { error }
  }
  componentDidCatch(error: Error) {
    if (isStaleChunkError(error)) reloadForUpdate()
    console.error(error)
  }
  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const stale = isStaleChunkError(error)
    const details = `${this.props.where ?? 'app'}: ${error.message}\n${error.stack ?? ''}\n${location.href}\n${navigator.userAgent}`
    return (
      <div className="join card crash" role="alert">
        <h3>{stale ? 'A new version is out' : 'Something broke on this screen'}</h3>
        <p className="member-sub">
          {stale ? 'This tab still had the old version loaded. Reloading picks up the new one.' : 'Your saved adventures and games are fine; they live in this browser. Reloading usually fixes it.'}
        </p>
        {!stale && <pre className="crash-msg">{error.message}</pre>}
        <div className="inline">
          <button className="btn primary" onClick={() => location.reload()}>
            Reload
          </button>
          <button
            className="btn"
            onClick={() => {
              location.hash = '#/'
              this.setState({ error: undefined })
            }}
          >
            Go home
          </button>
          {!stale && (
            <button className="btn ghost" onClick={() => void navigator.clipboard?.writeText(details)}>
              Copy details
            </button>
          )}
        </div>
      </div>
    )
  }
}
