import { useEffect, useRef } from 'react'
import { hasFormatting, RichText } from './RichText'
import type { PlayView } from '../viewModel'
import { playerLog } from '../viewModel'

export function SceneCard({ view, onContinue, canContinue }: { view: PlayView; onContinue: () => void; canContinue: boolean }) {
  return (
    <section className="card" aria-label="Scene">
      {view.isEncounter && <div className="scene-kind">Encounter</div>}
      <h2 className="scene-title">{view.node.title}</h2>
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
