/**
 * The FIGHT bar (timing attacks): a needle sweeps across once; strike when it's over the middle.
 * The closer to the centre, the harder the hit. Space, Enter, a click or a tap strikes.
 */
import { useEffect, useRef, useState } from 'react'

const SWEEP = 1.15 // seconds for the needle to cross
const LEAD = 0.35 // a beat before it starts moving

export const strikeGrade = (power: number) => (power >= 0.93 ? 'Critical!' : power >= 0.6 ? 'Good' : power >= 0.08 ? 'Graze' : 'Miss')

export function AttackBar({ label, onStrike, onCancel }: { label: string; onStrike: (power: number) => void; onCancel: () => void }) {
  const needle = useRef<HTMLDivElement>(null)
  const [result, setResult] = useState<number>()
  const done = useRef(false)
  const pos = useRef(0)
  const strikeRef = useRef(onStrike)
  strikeRef.current = onStrike

  const strike = () => {
    if (done.current) return
    done.current = true
    const p = pos.current
    const power = p <= 0 || p >= 100 ? 0 : Math.max(0, 1 - Math.abs(p - 50) / 50)
    setResult(power)
    window.setTimeout(() => strikeRef.current(power), 650)
  }
  const strikeNow = useRef(strike)
  strikeNow.current = strike

  useEffect(() => {
    let raf = 0
    const t0 = performance.now()
    const frame = (now: number) => {
      const t = (now - t0) / 1000 - LEAD
      pos.current = Math.max(0, Math.min(100, (t / SWEEP) * 100))
      if (needle.current) needle.current.style.left = `${pos.current}%`
      if (!done.current && t >= SWEEP) {
        pos.current = 100
        strikeNow.current() // ran off the end: a miss
        return
      }
      if (!done.current) raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    const key = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        strikeNow.current()
      }
    }
    window.addEventListener('keydown', key)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', key)
    }
  }, [])

  const grade = result === undefined ? undefined : strikeGrade(result)
  return (
    <div className="attackbar-wrap" role="group" aria-label="Strike">
      <span>{label} — strike when the line is in the middle</span>
      <button type="button" className={`attackbar${grade ? ` struck ${grade === 'Critical!' ? 'crit' : grade.toLowerCase()}` : ''}`} onPointerDown={(e) => (e.preventDefault(), strike())} aria-label="Strike now (Space)">
        <div className="attackbar-zone graze" />
        <div className="attackbar-zone good" />
        <div className="attackbar-zone crit" />
        <div className="attackbar-needle" ref={needle} />
        {grade && <div className="attackbar-grade">{grade}</div>}
      </button>
      {result === undefined && (
        <button className="btn small ghost" onClick={onCancel}>
          Cancel
        </button>
      )}
    </div>
  )
}
