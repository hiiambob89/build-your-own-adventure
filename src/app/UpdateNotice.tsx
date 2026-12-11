/**
 * "A new version is out" — checks version.json now and then (and when the tab comes back) so a page left open
 * after a deploy doesn't keep running old code without anyone knowing.
 */
import { useEffect, useState } from 'react'

declare const __BUILD_ID__: string

async function liveId(): Promise<string | undefined> {
  try {
    const r = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!r.ok) return undefined
    return ((await r.json()) as { id?: string }).id
  } catch {
    return undefined
  }
}

export function UpdateNotice() {
  const [newer, setNewer] = useState(false)
  useEffect(() => {
    if (typeof __BUILD_ID__ === 'undefined' || import.meta.env.DEV) return
    let stop = false
    const check = async () => {
      const id = await liveId()
      if (!stop && id && id !== __BUILD_ID__) setNewer(true)
    }
    const onVisible = () => document.visibilityState === 'visible' && check()
    const t = window.setInterval(check, 90_000)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', check)
    check()
    return () => {
      stop = true
      window.clearInterval(t)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', check)
    }
  }, [])
  if (!newer) return null
  return (
    <div className="update-notice" role="status">
      <span>A new version is out.</span>
      <button className="btn small primary" onClick={() => location.reload()}>
        Reload
      </button>
      <button className="btn small ghost" aria-label="Later" onClick={() => setNewer(false)}>
        ✕
      </button>
    </div>
  )
}
