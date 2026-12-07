/**
 * TV / table display: a clean, big-text, player-facing view synced from the DM (or player) window.
 * Never shows DM-only info (odds breakdowns, log, controls).
 */
import { useEffect, useMemo, useState } from 'react'
import type { Adventure, RunState } from '../../schema'
import { AUTOSAVE_SLOT, getAdventure, getPrefs, readSave } from '../../storage'
import { openChannel } from '../sync'
import { buildView, playerLog } from '../viewModel'
import '../play.css'

export function DisplayView() {
  const [data, setData] = useState<{ adventure: Adventure; run: RunState; showOdds: boolean }>()
  useEffect(() => {
    const ch = openChannel()
    const off = ch?.onMessage((m) => {
      if (m.type === 'state') setData({ adventure: m.adventure, run: m.run, showOdds: m.showOdds })
    })
    ch?.post({ type: 'request' })
    // fallback: poll the autosave if BroadcastChannel isn't available
    let timer: ReturnType<typeof setInterval> | undefined
    if (!ch) {
      timer = setInterval(() => {
        const id = getPrefs().lastAdventureId
        if (!id) return
        const a = getAdventure(id)
        const s = readSave(id, AUTOSAVE_SLOT)
        if (a.ok && s.ok) setData({ adventure: a.data, run: s.data, showOdds: a.data.settings.defaultShowOdds === 'shown' })
      }, 500)
    }
    document.title = 'Adventure — Display'
    return () => {
      off?.()
      ch?.close()
      if (timer) clearInterval(timer)
    }
  }, [])

  const view = useMemo(() => {
    if (!data) return undefined
    // the display always renders as a player (no DM-only odds)
    const run = { ...data.run, mode: 'normal' as const }
    return buildView(data.adventure, run)
  }, [data])

  if (!data || !view) {
    return (
      <div className="display">
        <div className="d-waiting">
          <h1>Waiting for the game…</h1>
          <p>Start or open an adventure in the other window.</p>
        </div>
      </div>
    )
  }
  if (view.ending) {
    return (
      <div className="display">
        <div className="d-ending">
          <h1>{view.ending.title}</h1>
          <p className="d-slide">{view.ending.text}</p>
        </div>
      </div>
    )
  }
  const lines = playerLog(view.recent, data.showOdds).filter((l) => l.kind !== 'system')
  const p = view.pendingInput
  return (
    <div className="display">
      <h1>{view.node.title}</h1>
      {view.slides.map((s, i) => (
        <div key={i} className={`d-slide${i < view.slides.length - 1 ? ' prev' : ''}`}>
          {s}
        </div>
      ))}
      {view.moreBeats && <div className="d-more">…</div>}
      {view.enemies.length > 0 && <div>{view.enemies.map((e) => `${e.count}× ${e.name}`).join(' · ')}</div>}
      {lines.length > 0 && (
        <ul className="d-recent">
          {lines.map((l, i) => (
            <li key={i}>{l.text}</li>
          ))}
        </ul>
      )}
      {p && (
        <div className="d-prompt">
          {p.prompt} — {p.candidates.map((id) => p.candidateNames[id]).join(', ')}
        </div>
      )}
      {!view.moreBeats && !p && (
        <div className="d-choices">
          {[...view.actions, ...view.explore].filter((v) => !v.hiddenFromPlayers).map((v) => (
            <div key={v.choice.id} className={`d-choice${v.enabled ? '' : ' locked'}`}>
              {v.choice.label}
              {v.odds && data.showOdds ? ` (${v.odds.chance}%)` : ''}
              {!v.enabled && v.lockedReason && v.lockedReason !== 'Locked' ? ` — ${v.lockedReason}` : ''}
            </div>
          ))}
          {view.placements.map((pl) => (
            <div key={pl.placementId} className="d-choice">
              {pl.label}
            </div>
          ))}
        </div>
      )}
      {view.party.length > 0 && (
        <div className="d-party">
          {view.party.map((c) => (
            <span key={c.id} className={`d-member${c.dead ? ' dead' : ''}`}>
              {c.acting ? '▶ ' : ''}
              {c.name}
              {c.hp ? ` ${c.hp.current}/${c.hp.max}` : ''}
              {c.tags.length ? ` · ${c.tags.map((t) => t.name).join(', ')}` : ''}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
