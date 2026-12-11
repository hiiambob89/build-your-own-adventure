import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { hasFormatting, RichText } from './RichText'
import type { LogEntry } from '../../schema'
import type { PlayView } from '../viewModel'
import { playerLog } from '../viewModel'

export function SceneCard({ view, onContinue, canContinue, dm = false }: { view: PlayView; onContinue: () => void; canContinue: boolean; dm?: boolean }) {
  return (
    <section className="card" aria-label="Scene">
      {view.isEncounter && <div className="scene-kind">Encounter</div>}
      {!view.node.hideTitle ? (
        <h2 className="scene-title">{view.node.title}</h2>
      ) : (
        dm && (
          <h2 className="scene-title" title="Players don't see this title">
            {view.node.title} <span className="hidden-title">hidden from players</span>
          </h2>
        )
      )}
      {view.slides.map((s, i) => (
        <RichText key={i} text={s} className={`slide${i < view.slides.length - 1 ? ' prev' : ''}`} />
      ))}
      {view.enemies.length > 0 && (
        <div className="enemies">
          {view.enemies.map((e) => (
            <span key={e.name} className="chip status">
              {e.count}× {e.name}
            </span>
          ))}
        </div>
      )}
      {view.moreBeats && (
        <div style={{ marginTop: 14 }}>
          <button className="btn primary" onClick={onContinue} disabled={!canContinue}>
            Continue
          </button>
        </div>
      )}
    </section>
  )
}

/** Fixed height and scrolls to the newest line, so the cards below it never jump as lines come and go. */
export function Narration({ view, dm = false }: { view: PlayView; dm?: boolean }) {
  const lines = playerLog(view.recent, dm)
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => {
    const el = list.current
    if (el) el.scrollTop = el.scrollHeight
  }, [lines.length, lines[lines.length - 1]?.text])
  if (view.ending) return null
  return (
    <section className="card narration" aria-label="What happened">
      <InspectPopup recent={view.recent} />
      <h3>What happened</h3>
      {!lines.length && <p className="member-sub">Nothing yet.</p>}
      <ul className="recent" ref={list}>
        {lines.map((l, i) => (
          <li key={i} className={l.kind}>
            {l.kind === 'message' && hasFormatting(l.text) ? <RichText text={l.text} /> : l.text}
          </li>
        ))}
      </ul>
    </section>
  )
}

export function EndingCard({ view, onRestart }: { view: PlayView; onRestart?: () => void }) {
  if (!view.ending) return null
  return (
    <section className={`card ending ${view.ending.kind}`} aria-label="Ending">
      <h2>{view.ending.title}</h2>
      <RichText text={view.ending.text} className="slide" />
      {onRestart && (
        <button className="btn primary" onClick={onRestart}>
          Play again
        </button>
      )}
    </section>
  )
}

/** The newest pop-up message this turn (an inspect choice that stays here), if any. */
export function latestPopup(recent: LogEntry[]): LogEntry | undefined {
  for (let i = recent.length - 1; i >= 0; i--) if (recent[i].detail?.popup) return recent[i]
  return undefined
}

/** Cards with what they found (and whispers) and a Back button, one after another. Each screen closes its own. */
function InspectPopup({ recent }: { recent: LogEntry[] }) {
  const [closed, setClosed] = useState(-1)
  const entry = recent.find((l) => l.detail?.popup && l.seq > closed)
  const back = useRef<HTMLButtonElement>(null)
  const open = !!entry
  useEffect(() => {
    if (!entry) return
    back.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setClosed(entry.seq)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [entry])
  if (!open) return null
  return createPortal(
    <div className="mg-overlay inspect-overlay" onClick={(e) => e.target === e.currentTarget && setClosed(entry.seq)}>
      <div className="card inspect-card" role="dialog" aria-label={entry.detail!.popup}>
        <h3>{entry.detail!.popup}</h3>
        {hasFormatting(entry.message) ? <RichText text={entry.message} /> : <p>{entry.message}</p>}
        <button ref={back} className="btn primary" onClick={() => setClosed(entry.seq)}>
          Back
        </button>
      </div>
    </div>,
    document.body,
  )
}
