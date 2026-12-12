/**
 * TV / table display: a clean, big-text, player-facing view synced from the DM (or player) window.
 * Never shows DM-only info (odds breakdowns, log, controls).
 */
import { RichText } from '../components/RichText'
import { latestPopup } from '../components/Scene'
import { DungeonMap } from '../components/DungeonMap'
import { fxClass, useHpFx } from '../components/useHpFx'
import { useMood } from '../mood'
import type { CombatView } from '../../engine'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Adventure, LogEntry, RunState } from '../../schema'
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
    return buildView(data.adventure, run, [])
  }, [data])

  const roll = useRollFlash(data?.run.log)
  useMood(data?.adventure.settings.mood)
  const lore = useLoreCard(data?.adventure, data?.run.discoveredLore)
  const idle = useIdleCursor()
  const chrome = (
    <>
      <button className="d-fullscreen" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())} title="Fullscreen">
        ⛶
      </button>
      {roll && <RollOverlay entry={roll} />}
      {lore && (
        <div className="d-lore" key={lore.id}>
          <div className="d-lore-kicker">Lore found</div>
          <h2>{lore.title}</h2>
          <RichText text={lore.text} />
        </div>
      )}
    </>
  )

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
    const k = view.ending.kind
    return (
      <div className={`display${idle ? ' idle' : ''}`}>
        {chrome}
        <div className={`d-ending ${k}`}>
          <div className="d-ending-kicker">{k === 'victory' ? 'Victory' : k === 'defeat' ? 'Defeat' : 'The End'}</div>
          <h1>{view.ending.title}</h1>
          <RichText text={view.ending.text} className="d-slide" />
          <div className="d-party end">
            {view.party.map((c) => (
              <span key={c.id} className={`d-member${c.dead ? ' dead' : ''}`}>
                {c.name}
              </span>
            ))}
          </div>
        </div>
      </div>
    )
  }
  const lines = playerLog(view.recent).filter((l) => l.kind !== 'system')
  const popup = latestPopup(view.recent)
  const p = view.pendingInput
  return (
    <div className={`display${idle ? ' idle' : ''}`}>
      {chrome}
      <div className="d-scene" key={view.node.id}>
        {!view.node.hideTitle && <h1>{view.node.title}</h1>}
        {view.slides.map((s, i) => (
          <RichText key={i} text={s} className={`d-slide${i < view.slides.length - 1 ? ' prev' : ''}`} />
        ))}
        {view.moreBeats && <div className="d-more">…</div>}
        {view.combat ? (
          <div className="d-fight">
            <div className="d-fight-round">⚔ Round {view.combat.round}</div>
            <TvFoes enemies={view.combat.enemies} />
          </div>
        ) : (
          view.enemies.length > 0 && <div>{view.enemies.map((e) => `${e.count}× ${e.name}`).join(' · ')}</div>
        )}
        {popup && (
          <div className="d-inspect">
            <div className="d-inspect-title">🔍 {popup.detail!.popup}</div>
            <RichText text={popup.message} />
          </div>
        )}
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
        {view.minigame && <div className="d-prompt">🎮 {view.minigame.prompt}</div>}
        {!view.moreBeats && !p && !view.minigame && (
          <div className="d-choices">
            {[...view.actions, ...view.explore]
              .filter((v) => !v.hiddenFromPlayers)
              .map((v, i) => (
                <div key={v.choice.id} className={`d-choice${v.enabled ? '' : ' locked'}`}>
                  <span className="d-num">{i + 1}</span>
                  {v.label}
                  {v.leadsTo && <small className="leads-to"> → {v.leadsTo}</small>}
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
        {view.shop && !p && (
          <div className="d-shop">
            <div className="d-shop-title">🪙 {view.shop.shop.name}</div>
            <div className="d-shop-items">
              {view.shop.items
                .filter((i) => i.price)
                .map((i) => (
                  <span key={i.itemId} className={i.remaining === 0 ? 'sold' : ''}>
                    {i.name} <b>{view.fmtMoney(i.price)}</b>
                    {i.remaining === 0 ? ' (sold out)' : ''}
                  </span>
                ))}
            </div>
            {view.purse && <div className="d-purse">Purse: {view.purse.map((m) => m.label).join(' · ')}</div>}
          </div>
        )}
      </div>
      {view.dungeonMap && <DungeonMap map={view.dungeonMap} size={44} className="d-map" />}
      {view.party.length > 0 && (
        <div className="d-party">
          {view.party.map((c) => (
            <span key={c.id} className={`d-member${c.dead ? ' dead' : ''}${c.acting ? ' acting' : ''}`}>
              {c.acting ? '▶ ' : ''}
              {c.name}
              {c.hp ? ` ${c.hp.current}/${c.hp.max}` : ''}
              {c.hp && (
                <span className="d-minihp" aria-hidden="true">
                  <span style={{ width: `${Math.max(0, c.hp.current / c.hp.max) * 100}%` }} className={c.hp.current <= c.hp.max / 3 ? 'low' : ''} />
                </span>
              )}
              {c.tags.length > 0 && <span className="d-member-tags">{c.tags.map((t) => t.name).join(', ')}</span>}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

/** The newest roll log entry, shown for a few seconds after it arrives (not on first load). */
function useRollFlash(log: LogEntry[] | undefined): LogEntry | undefined {
  const seen = useRef<number | undefined>(undefined)
  const [entry, setEntry] = useState<LogEntry>()
  useEffect(() => {
    if (!log?.length) return
    const last = log[log.length - 1].seq
    const first = seen.current === undefined
    const fresh = first ? [] : log.filter((l) => l.seq > seen.current! && l.kind === 'roll' && l.detail?.roll !== undefined && !l.detail.dmOnly)
    seen.current = last
    if (!fresh.length) return
    setEntry(fresh[fresh.length - 1])
    const t = setTimeout(() => setEntry(undefined), 3200)
    return () => clearTimeout(t)
  }, [log])
  return entry
}

/** The big dice moment on the TV: tension, then what happened. No numbers; players never see the odds. */
function RollOverlay({ entry }: { entry: LogEntry }) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    const stop = setTimeout(() => setDone(true), 900)
    return () => clearTimeout(stop)
  }, [entry.seq])
  const ok = entry.detail?.outcome === 'success'
  const label = entry.message.split(':')[0]
  return (
    <div className={`d-roll${done ? (ok ? ' ok' : ' bad') : ''}`} key={entry.seq}>
      <div className="d-roll-label">{label}</div>
      <div className={`d-roll-num${done ? '' : ' rolling'}`}>{done ? (ok ? '✓' : '✗') : '🎲'}</div>
      {done && <div className="d-roll-out">{entry.detail?.say ? `${entry.detail.say[0].toUpperCase()}${entry.detail.say.slice(1)}` : ok ? 'Success!' : 'Failed'}</div>}
    </div>
  )
}

/** Shows a newly discovered lore entry as a card for a few seconds. */
function useLoreCard(adv: Adventure | undefined, found: string[] | undefined) {
  const seen = useRef<Set<string> | undefined>(undefined)
  const [card, setCard] = useState<{ id: string; title: string; text: string }>()
  useEffect(() => {
    if (!adv || !found) return
    const first = !seen.current
    const fresh = first ? [] : found.filter((id) => !seen.current!.has(id))
    seen.current = new Set(found)
    const entry = fresh.length ? adv.lore?.find((l) => l.id === fresh[fresh.length - 1]) : undefined
    if (!entry) return
    setCard({ id: entry.id, title: entry.title, text: entry.text })
    const t = setTimeout(() => setCard(undefined), 7000)
    return () => clearTimeout(t)
  }, [adv, found])
  return card
}

/** True after 3s without mouse movement (hides the cursor and the fullscreen button). */
function useIdleCursor() {
  const [idle, setIdle] = useState(false)
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    const wake = () => {
      setIdle(false)
      clearTimeout(t)
      t = setTimeout(() => setIdle(true), 3000)
    }
    wake()
    window.addEventListener('mousemove', wake)
    return () => (window.removeEventListener('mousemove', wake), clearTimeout(t))
  }, [])
  return idle
}

function TvFoes({ enemies }: { enemies: CombatView['enemies'] }) {
  const fx = useHpFx(enemies)
  return (
    <div className="d-foes">
      {enemies.map((e) => (
        <div key={e.id} className={`d-foe${e.dead ? ' dead' : ''}${e.spared ? ' spared' : ''}${fxClass(fx[e.id])}`}>
          {fx[e.id] && (
            <span key={fx[e.id].key} className={`hp-pop ${fx[e.id].delta < 0 ? 'hit' : 'heal'}`} aria-hidden="true">
              {fx[e.id].delta > 0 ? '+' : ''}
              {fx[e.id].delta}
            </span>
          )}
          <div className="d-foe-name">
            {e.name}
            {e.spared ? ' 🕊' : ''}
          </div>
          {e.hp && (
            <div className="d-hp">
              <div style={{ width: `${Math.max(0, e.hp.current / e.hp.max) * 100}%` }} />
            </div>
          )}
          {e.tags.length > 0 && <div className="d-foe-tags">{e.tags.map((t) => t.name).join(' · ')}</div>}
        </div>
      ))}
    </div>
  )
}
