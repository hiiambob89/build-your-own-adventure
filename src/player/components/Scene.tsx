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

export function Narration({ view, showNumbers }: { view: PlayView; showNumbers: boolean }) {
  const lines = playerLog(view.recent, showNumbers)
  if (!lines.length) return null
  return (
    <section className="card" aria-label="What happened">
      <h3>What happened</h3>
      <ul className="recent">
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
