/** #/s/<data>: someone opened a share link. Preview the adventure, then play it, run it as DM, or keep a copy. */
import { useEffect, useState } from 'react'
import { validateAdventure } from '../engine'
import { useEditor } from '../editor/store'
import { usePlayer } from '../player/store'
import { newId, type Adventure } from '../schema'
import { getAdventure, saveAdventure } from '../storage'
import { decodeAdventure, dataFromLink } from './link'

export function SharedLink() {
  const [adv, setAdv] = useState<Adventure>()
  const [error, setError] = useState<string>()
  const [saved, setSaved] = useState<string>()
  useEffect(() => {
    const load = () => {
      setAdv(undefined)
      setError(undefined)
      setSaved(undefined)
      const data = dataFromLink(location.hash)
      if (!data) return setError('This link has no adventure in it.')
      decodeAdventure(data).then((r) => (r.ok ? setAdv(r.data) : setError(r.errors.map((e) => e.message).join(' '))))
    }
    load()
    addEventListener('hashchange', load)
    return () => removeEventListener('hashchange', load)
  }, [])

  if (error)
    return (
      <div className="join card">
        <h2>Couldn’t open this link</h2>
        <p>{error}</p>
        <p className="member-sub">Ask for the adventure file instead (Editor → Export), then use Import on the home screen.</p>
        <a className="btn" href="#/">
          Home
        </a>
      </div>
    )
  if (!adv)
    return (
      <div className="join card">
        <h2>Opening…</h2>
      </div>
    )

  const problems = validateAdventure(adv).filter((p) => p.severity === 'error')
  /** Save locally (so Continue works later) without overwriting a different adventure with the same id. */
  const ensureSaved = (): Adventure | undefined => {
    const clash = getAdventure(adv.id)
    if (clash.ok && JSON.stringify(clash.data.nodes) === JSON.stringify(adv.nodes)) return clash.data
    const copy: Adventure = clash.ok ? { ...adv, id: newId(), title: `${adv.title} (shared copy)` } : adv
    const r = saveAdventure(copy)
    if (!r.ok) {
      setError(`Couldn’t save: ${r.error}`)
      return undefined
    }
    return copy
  }
  const play = (dm: boolean) => {
    const a = ensureSaved()
    if (!a) return
    usePlayer.getState().start(a, { mode: dm ? 'dm' : 'normal' })
    location.hash = dm ? '#/dm' : '#/play'
  }
  const keep = (thenEdit: boolean) => {
    const copy = ensureSaved()
    if (!copy) return
    setSaved(copy.title)
    if (thenEdit) {
      useEditor.getState().open(copy)
      location.hash = '#/editor'
    }
  }
  const scenes = adv.nodes.length + adv.pools.reduce((n, p) => n + p.entries.length, 0)
  return (
    <div className="join card" aria-label="Shared adventure">
      <div className="member-sub">Someone shared an adventure with you</div>
      <h2>{adv.title}</h2>
      {adv.description && <p>{adv.description}</p>}
      <p className="member-sub">
        {scenes} scenes · {adv.characters.length} characters{adv.nodes.some((n) => n.dungeon) ? ' · generated dungeon' : ''}
      </p>
      {problems.length > 0 && <p className="member-sub" style={{ color: 'var(--danger)' }}>It has {problems.length} problem{problems.length > 1 ? 's' : ''}; it may not play right.</p>}
      <button className="btn primary" onClick={() => play(true)}>
        Run as DM
      </button>
      <button className="btn" onClick={() => play(false)}>
        Play
      </button>
      <button className="btn" onClick={() => keep(false)} disabled={!!saved}>
        {saved ? `Saved as “${saved}”` : 'Save to my adventures'}
      </button>
      <button className="btn ghost" onClick={() => keep(true)}>
        Save and open in the editor
      </button>
    </div>
  )
}
