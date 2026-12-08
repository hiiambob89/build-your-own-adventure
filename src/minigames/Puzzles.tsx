/** Timing, memory, slide puzzle, lights out and riddle mini-games. Each calls onDone(success, score) once. */
import { useEffect, useRef, useState } from 'react'
import { RichText } from '../player/components/RichText'
import { lightsPress, lightsStart, memorySequence, needleAt, riddleCorrect, slideMove, slideSolved, slideStart, timingZones } from './logic'

type Done = (success: boolean, score: number) => void

function useCountdown(seconds: number | undefined, onOut: () => void) {
  const [left, setLeft] = useState(seconds ?? 0)
  const out = useRef(onOut)
  out.current = onOut
  useEffect(() => {
    if (!seconds) return
    const end = Date.now() + seconds * 1000
    const id = setInterval(() => {
      const l = Math.max(0, Math.ceil((end - Date.now()) / 1000))
      setLeft(l)
      if (l <= 0) {
        clearInterval(id)
        out.current()
      }
    }, 250)
    return () => clearInterval(id)
  }, [seconds])
  return left
}

export function Timing({ seed, speed = 1, zone = 20, tries = 1, needed = 1, onDone }: { seed: number; speed?: number; zone?: number; tries?: number; needed?: number; onDone: Done }) {
  const zones = useRef(timingZones(seed, tries, zone)).current
  const [i, setI] = useState(0)
  const [hits, setHits] = useState(0)
  const [pos, setPos] = useState(0)
  const [flash, setFlash] = useState<'hit' | 'miss'>()
  const t0 = useRef(performance.now())
  const posRef = useRef(0)
  const finished = useRef(false)
  useEffect(() => {
    let raf = 0
    const tick = (now: number) => {
      posRef.current = needleAt((now - t0.current) / 1000, speed)
      setPos(posRef.current)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [speed])
  const stop = () => {
    if (finished.current || flash) return
    const z = zones[i]
    const ok = posRef.current >= z && posRef.current <= z + zone
    const h = hits + (ok ? 1 : 0)
    setHits(h)
    setFlash(ok ? 'hit' : 'miss')
    setTimeout(() => {
      setFlash(undefined)
      if (i + 1 >= tries || h >= needed || h + (tries - i - 1) < needed) {
        finished.current = true
        onDone(h >= needed, h)
      } else {
        setI(i + 1)
        t0.current = performance.now()
      }
    }, 650)
  }
  useEffect(() => {
    const k = (e: KeyboardEvent) => (e.key === ' ' || e.key === 'Enter') && (e.preventDefault(), stop())
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  })
  return (
    <div className="mg-timing">
      <div className="mg-row">
        <span>
          Try {i + 1}/{tries}
        </span>
        <span>
          Hits {hits}/{needed}
        </span>
      </div>
      <div className={`mg-bar${flash ? ` ${flash}` : ''}`}>
        <div className="mg-zone" style={{ left: `${zones[i]}%`, width: `${zone}%` }} />
        <div className="mg-needle" style={{ left: `${pos}%` }} />
      </div>
      <button className="btn primary mg-big" onClick={stop}>
        Stop!
      </button>
      <div className="member-sub">Tap Stop (or press Space) when the needle is in the gold zone.</div>
    </div>
  )
}

const PADS = [
  { color: '#e74c3c', sym: '▲' },
  { color: '#3498db', sym: '●' },
  { color: '#2ecc71', sym: '■' },
  { color: '#f1c40f', sym: '◆' },
]
export function Memory({ seed, length = 5, onDone }: { seed: number; length?: number; onDone: Done }) {
  const seq = useRef(memorySequence(seed, length)).current
  const [phase, setPhase] = useState<'show' | 'input'>('show')
  const [lit, setLit] = useState<number>()
  const [got, setGot] = useState(0)
  const finished = useRef(false)
  useEffect(() => {
    let k = 0
    const timers: ReturnType<typeof setTimeout>[] = []
    const step = () => {
      if (k >= seq.length) return setPhase('input')
      setLit(seq[k])
      timers.push(setTimeout(() => setLit(undefined), 420))
      k++
      timers.push(setTimeout(step, 650))
    }
    timers.push(setTimeout(step, 700))
    return () => timers.forEach(clearTimeout)
  }, [seq])
  const press = (p: number) => {
    if (phase !== 'input' || finished.current) return
    setLit(p)
    setTimeout(() => setLit(undefined), 180)
    if (seq[got] !== p) {
      finished.current = true
      return onDone(false, got)
    }
    if (got + 1 === seq.length) {
      finished.current = true
      return onDone(true, seq.length)
    }
    setGot(got + 1)
  }
  return (
    <div className="mg-memory">
      <div className="mg-row">
        <span>{phase === 'show' ? 'Watch…' : `Your turn: ${got}/${seq.length}`}</span>
      </div>
      <div className="mg-pads">
        {PADS.map((p, i) => (
          <button key={i} aria-label={`Pad ${p.sym}`} className={`mg-pad${lit === i ? ' lit' : ''}`} style={{ background: p.color }} disabled={phase !== 'input'} onClick={() => press(i)}>
            {p.sym}
          </button>
        ))}
      </div>
    </div>
  )
}

export function Slide({ seed, size = 3, seconds = 120, onDone }: { seed: number; size?: number; seconds?: number; onDone: Done }) {
  const [tiles, setTiles] = useState(() => slideStart(seed, size))
  const [moves, setMoves] = useState(0)
  const finished = useRef(false)
  const left = useCountdown(seconds, () => !finished.current && ((finished.current = true), onDone(false, moves)))
  const tap = (i: number) => {
    if (finished.current) return
    const next = slideMove(tiles, i, size)
    if (next === tiles) return
    setTiles(next)
    setMoves(moves + 1)
    if (slideSolved(next)) {
      finished.current = true
      setTimeout(() => onDone(true, moves + 1), 300)
    }
  }
  return (
    <div className="mg-slide">
      <div className="mg-row">
        <span>Moves {moves}</span>
        <span>{left}s</span>
      </div>
      <div className="mg-grid" style={{ gridTemplateColumns: `repeat(${size}, 1fr)` }}>
        {tiles.map((t, i) => (
          <button key={i} className={`mg-tile${t === 0 ? ' blank' : ''}`} aria-label={t ? `Tile ${t}` : 'Empty'} onClick={() => tap(i)}>
            {t || ''}
          </button>
        ))}
      </div>
      <div className="member-sub">Put the numbers in order, blank last.</div>
    </div>
  )
}

export function Lights({ seed, size = 4, seconds = 120, onDone }: { seed: number; size?: number; seconds?: number; onDone: Done }) {
  const [board, setBoard] = useState(() => lightsStart(seed, size))
  const [moves, setMoves] = useState(0)
  const finished = useRef(false)
  const left = useCountdown(seconds, () => !finished.current && ((finished.current = true), onDone(false, moves)))
  const tap = (i: number) => {
    if (finished.current) return
    const next = lightsPress(board, i, size)
    setBoard(next)
    setMoves(moves + 1)
    if (!next.some(Boolean)) {
      finished.current = true
      setTimeout(() => onDone(true, moves + 1), 300)
    }
  }
  return (
    <div className="mg-lights">
      <div className="mg-row">
        <span>Lit {board.filter(Boolean).length}</span>
        <span>{left}s</span>
      </div>
      <div className="mg-grid" style={{ gridTemplateColumns: `repeat(${size}, 1fr)` }}>
        {board.map((on, i) => (
          <button key={i} className={`mg-light${on ? ' on' : ''}`} aria-label={`Light ${i + 1} ${on ? 'on' : 'off'}`} onClick={() => tap(i)} />
        ))}
      </div>
      <div className="member-sub">Tapping a light flips it and its neighbours. Turn them all off.</div>
    </div>
  )
}

export function Riddle({ question, answers, attempts = 3, hint, onDone }: { question: string; answers: string[]; attempts?: number; hint?: string; onDone: Done }) {
  const [guess, setGuess] = useState('')
  const [left, setLeft] = useState(attempts)
  const [wrong, setWrong] = useState(false)
  const [showHint, setShowHint] = useState(false)
  const finished = useRef(false)
  const submit = () => {
    if (finished.current || !guess.trim()) return
    if (riddleCorrect(guess, answers)) {
      finished.current = true
      return onDone(true, attempts - left + 1)
    }
    const l = left - 1
    setLeft(l)
    setWrong(true)
    setGuess('')
    if (l <= 0) {
      finished.current = true
      onDone(false, attempts)
    }
  }
  return (
    <div className="mg-riddle">
      <RichText text={question} className="mg-question" />
      {hint &&
        (showHint ? (
          <p className="member-sub">Hint: {hint}</p>
        ) : (
          <button className="btn small ghost" onClick={() => setShowHint(true)}>
            Hint
          </button>
        ))}
      <div className="inline">
        <input aria-label="Your answer" value={guess} onChange={(e) => (setGuess(e.target.value), setWrong(false))} onKeyDown={(e) => e.key === 'Enter' && submit()} autoFocus />
        <button className="btn primary" onClick={submit}>
          Answer
        </button>
      </div>
      <div className="member-sub">
        {wrong ? 'Not quite. ' : ''}
        {left} {left === 1 ? 'try' : 'tries'} left
      </div>
    </div>
  )
}
