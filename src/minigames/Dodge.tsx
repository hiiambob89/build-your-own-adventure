/** Undertale-style dodge box: steer the heart with arrow keys/WASD or by dragging; each touch is a hit (then a short invulnerability). */
import { useEffect, useRef, useState } from 'react'
import { DODGE_PATTERNS, type DodgePattern } from '../schema'
import { rngFor, stepDodge, type DodgeState } from './logic'

export function Dodge({
  seed,
  seconds = 5,
  speed = 1,
  patterns,
  allowedHits = 0,
  onDone,
}: {
  seed: number
  seconds?: number
  speed?: number
  patterns?: DodgePattern[]
  allowedHits?: number
  onDone: (success: boolean, score: number) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [hits, setHits] = useState(0)
  const [phase, setPhase] = useState<'ready' | 'play' | 'done'>('ready')
  const [left, setLeft] = useState(seconds)
  const done = useRef(onDone)
  done.current = onDone

  useEffect(() => {
    const rng = rngFor(seed)
    const list: DodgePattern[] = patterns?.length ? patterns : [DODGE_PATTERNS[rng.int(0, DODGE_PATTERNS.length - 1)]]
    const heart = { x: 50, y: 78, r: 2.2 }
    const st: DodgeState = { t: 0, next: 0.2, angle: rng.float() * 6.28, bullets: [] }
    const keys = new Set<string>()
    let hitCount = 0
    let invuln = 0
    let raf = 0
    let last = 0
    let started = 0
    let drag: { x: number; y: number } | undefined
    const el = canvas.current!
    const ctx = el.getContext('2d')!
    const onKey = (e: KeyboardEvent, down: boolean) => {
      const k = e.key.toLowerCase()
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) {
        e.preventDefault()
        if (down) keys.add(k)
        else keys.delete(k)
      }
    }
    const kd = (e: KeyboardEvent) => onKey(e, true)
    const ku = (e: KeyboardEvent) => onKey(e, false)
    const toUnits = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 }
    }
    const pd = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId)
      drag = toUnits(e)
    }
    const pm = (e: PointerEvent) => {
      if (!drag) return
      const p = toUnits(e)
      heart.x = Math.max(3, Math.min(97, heart.x + (p.x - drag.x)))
      heart.y = Math.max(3, Math.min(97, heart.y + (p.y - drag.y)))
      drag = p
    }
    const pu = () => (drag = undefined)
    addEventListener('keydown', kd)
    addEventListener('keyup', ku)
    el.addEventListener('pointerdown', pd)
    el.addEventListener('pointermove', pm)
    el.addEventListener('pointerup', pu)
    el.addEventListener('pointercancel', pu)

    const draw = (blink: boolean) => {
      const W = el.width
      const u = W / 100
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, W, W)
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = Math.max(2, u * 0.8)
      ctx.strokeRect(1, 1, W - 2, W - 2)
      ctx.fillStyle = '#fff'
      for (const b of st.bullets) {
        ctx.beginPath()
        ctx.arc(b.x * u, b.y * u, b.r * u, 0, Math.PI * 2)
        ctx.fill()
      }
      if (!blink) {
        // heart
        const x = heart.x * u
        const y = heart.y * u
        const s = heart.r * u * 1.25
        ctx.fillStyle = '#ff2a2a'
        ctx.beginPath()
        ctx.moveTo(x, y + s)
        ctx.bezierCurveTo(x - s * 1.6, y - s * 0.2, x - s * 0.6, y - s * 1.4, x, y - s * 0.45)
        ctx.bezierCurveTo(x + s * 0.6, y - s * 1.4, x + s * 1.6, y - s * 0.2, x, y + s)
        ctx.fill()
      }
    }
    const frame = (now: number) => {
      if (!last) last = now
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (!started) {
        draw(false)
        if (now - (frame as unknown as { t0?: number }).t0! > 900) {
          started = now
          setPhase('play')
        }
        raf = requestAnimationFrame(frame)
        return
      }
      const v = 48 * dt
      if (keys.has('arrowleft') || keys.has('a')) heart.x -= v
      if (keys.has('arrowright') || keys.has('d')) heart.x += v
      if (keys.has('arrowup') || keys.has('w')) heart.y -= v
      if (keys.has('arrowdown') || keys.has('s')) heart.y += v
      heart.x = Math.max(3, Math.min(97, heart.x))
      heart.y = Math.max(3, Math.min(97, heart.y))
      const touched = stepDodge(st, dt, list, seconds, speed, rng, heart)
      invuln = Math.max(0, invuln - dt)
      if (touched && invuln === 0) {
        hitCount++
        invuln = 0.9
        setHits(hitCount)
      }
      draw(invuln > 0 && Math.floor(invuln * 10) % 2 === 0)
      const remaining = Math.max(0, seconds - st.t)
      setLeft(Math.ceil(remaining))
      if (remaining <= 0) {
        setPhase('done')
        done.current(hitCount <= allowedHits, hitCount)
        return
      }
      raf = requestAnimationFrame(frame)
    }
    ;(frame as unknown as { t0?: number }).t0 = performance.now()
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('keydown', kd)
      removeEventListener('keyup', ku)
      el.removeEventListener('pointerdown', pd)
      el.removeEventListener('pointermove', pm)
      el.removeEventListener('pointerup', pu)
      el.removeEventListener('pointercancel', pu)
    }
  }, [seed, seconds, speed, patterns, allowedHits])

  return (
    <div className="mg-dodge">
      <div className="mg-row">
        <span>{phase === 'ready' ? 'Get ready…' : phase === 'play' ? `${left}s` : 'Done'}</span>
        <span aria-label="Hits">❤ hits: {hits}</span>
      </div>
      <canvas ref={canvas} width={320} height={320} className="mg-canvas" aria-label="Dodge box: arrow keys, WASD, or drag" />
      <div className="member-sub">Arrow keys / WASD, or drag anywhere in the box.</div>
    </div>
  )
}
