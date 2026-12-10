/** Shows the right mini-game for a pending MinigameInput, or a "they're playing" card with DM pass/fail. */
import { useState } from 'react'
import type { MinigameSpec } from '../schema'
import { Dodge } from './Dodge'
import { Lights, Memory, Riddle, Slide, Timing } from './Puzzles'

export const GAME_TITLES: Record<MinigameSpec['kind'], string> = { dodge: 'Dodge!', timing: 'Timing', memory: 'Memory', slide: 'Slide puzzle', lights: 'Lights out', riddle: 'Riddle' }

export interface MinigameProps {
  prompt: string
  playerName: string
  game: MinigameSpec
  seed: number
  resumeToken: string
}

export function MinigameGame({ mg, dm, onResult }: { mg: MinigameProps; dm?: boolean; onResult: (success: boolean, score: number) => void }) {
  const [result, setResult] = useState<{ success: boolean; score: number }>()
  const done = (success: boolean, score: number) => {
    if (result) return
    setResult({ success, score })
    setTimeout(() => onResult(success, score), 900) // show the result for a moment
  }
  const g = mg.game
  return (
    <div className="mg-overlay">
      <div className="card minigame" aria-label="Mini-game" key={mg.resumeToken} role="dialog" aria-modal="true">
        <div className="mg-head">
          <h3>🎮 {mg.prompt}</h3>
          {g.kind !== 'dodge' && !result && (
            <button className="btn small ghost" onClick={() => done(false, 0)}>
              Give up
            </button>
          )}
        </div>
        {result ? (
          <div className={`mg-result ${result.success ? 'ok' : 'bad'}`}>
            {result.success ? 'Success!' : 'Failed'}
            {g.kind === 'dodge' ? ` · ${result.score} hit${result.score === 1 ? '' : 's'}` : ''}
          </div>
        ) : g.kind === 'dodge' ? (
          <Dodge seed={mg.seed} seconds={g.seconds} speed={g.speed} patterns={g.patterns} allowedHits={g.allowedHits} onDone={done} />
        ) : g.kind === 'timing' ? (
          <Timing seed={mg.seed} speed={g.speed} zone={g.zone} tries={g.tries} needed={g.needed} onDone={done} />
        ) : g.kind === 'memory' ? (
          <Memory seed={mg.seed} length={g.length} onDone={done} />
        ) : g.kind === 'slide' ? (
          <Slide seed={mg.seed} size={g.size} seconds={g.seconds} onDone={done} />
        ) : g.kind === 'lights' ? (
          <Lights seed={mg.seed} size={g.size} seconds={g.seconds} onDone={done} />
        ) : (
          <Riddle question={g.question} answers={g.answers} attempts={g.attempts} hint={g.hint} onDone={done} />
        )}
        {dm && !result && (
          <div className="inline mg-dm">
            <span className="member-sub">DM override:</span>
            <button className="btn small ghost" onClick={() => onResult(true, 0)}>
              Pass
            </button>
            <button className="btn small ghost" onClick={() => onResult(false, g.kind === 'dodge' ? 1 : 0)}>
              Fail
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

/** Somebody else's device is playing. The DM can decide instead. */
export function MinigameWaiting({ mg, dm, where, onResult }: { mg: MinigameProps; dm: boolean; where: string; onResult: (success: boolean, score: number) => void }) {
  const [hits, setHits] = useState(1)
  return (
    <div className="card minigame waiting floating" aria-label="Mini-game in progress">
      <h3>🎮 {mg.prompt}</h3>
      <p className="member-sub">
        {mg.playerName} is playing {GAME_TITLES[mg.game.kind]} {where}…
      </p>
      {dm && (
        <div className="inline">
          <span className="member-sub">DM:</span>
          {mg.game.kind === 'dodge' ? (
            <>
              <button className="btn small" onClick={() => onResult(true, 0)}>
                No hits
              </button>
              <input type="number" min={1} aria-label="Hits taken" value={hits} onChange={(e) => setHits(Math.max(1, Number(e.target.value) || 1))} style={{ width: 60 }} />
              <button className="btn small" onClick={() => onResult(hits <= (mg.game.kind === 'dodge' ? (mg.game.allowedHits ?? 0) : 0), hits)}>
                Took {hits} hit{hits === 1 ? '' : 's'}
              </button>
            </>
          ) : (
            <>
              <button className="btn small" onClick={() => onResult(true, 1)}>
                Pass
              </button>
              <button className="btn small" onClick={() => onResult(false, 0)}>
                Fail
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
