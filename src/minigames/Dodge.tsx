/**
 * Undertale-style dodge box: steer the heart with arrow keys/WASD or by dragging; each touch is a hit (then a short invulnerability).
 * Blue soul: gravity — ←/→ to move, ↑ / W / Space to jump (hold for a higher jump). Blue bullets only hurt if you move;
 * orange ones only if you stand still. The box can be smaller, and can close in during the round.
 */
import { useEffect, useRef, useState } from 'react'
import { DODGE_PATTERNS, type DodgePattern } from '../schema'
import { boxAt, moveHeart, newDodge, rngFor, stepDodge, type Bullet } from './logic'

const BLUE = '#2fa8ff'
const ORANGE = '#ff9a1a'

export function Dodge({
  seed,
  seconds = 5,
  speed = 1,
  patterns,
  allowedHits = 0,
  soul,
  box,
  shrinkTo,
  intro,
  onDone,
}: {
  seed: number
  seconds?: number
  speed?: number
  patterns?: DodgePattern[]
  allowedHits?: number
  soul?: 'red' | 'blue'
  box?: number
  shrinkTo?: number
  intro?: string
  onDone: (success: boolean, score: number) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [hits, setHits] = useState(0)
  const [phase, setPhase] = useState<'ready' | 'play' | 'done'>('ready')
  const [left, setLeft] = useState(seconds)
  const done = useRef(onDone)
  done.current = onDone
  const pad = useRef(new Set<string>())
  const blue = soul === 'blue'
  const colours = patterns?.includes('colors')

  useEffect(() => {
    const rng = rngFor(seed)
    const list: DodgePattern[] = patterns?.length ? patterns : [DODGE_PATTERNS[rng.int(0, 7)]]
    const { st, heart } = newDodge(rng, { soul, box, shrinkTo, seconds })
    const keys = pad.current
    keys.clear()
    let hitCount = 0
    let invuln = 0
    let raf = 0
    let last = 0
    let started = 0
    let drag: { x: number; y: number } | undefined
    let dragMove = { dx: 0, dy: 0 }
    const el = canvas.current!
    const ctx = el.getContext('2d')!
    const onKey = (e: KeyboardEvent, down: boolean) => {
      const k = e.key === ' ' ? 'space' : e.key.toLowerCase()
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', 'space'].includes(k)) {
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
      // dragging moves the heart by the finger's movement (turned into input so moving/standing still counts)
      dragMove = { dx: p.x - drag.x, dy: p.y - drag.y }
      drag = p
    }
    const pu = () => ((drag = undefined), (dragMove = { dx: 0, dy: 0 }))
    addEventListener('keydown', kd)
    addEventListener('keyup', ku)
    el.addEventListener('pointerdown', pd)
    el.addEventListener('pointermove', pm)
    el.addEventListener('pointerup', pu)
    el.addEventListener('pointercancel', pu)

    const drawBullet = (b: Bullet, u: number) => {
      if (b.warn && b.warn > 0) {
        // the spear's path, flashing
        const sp = Math.hypot(b.vx, b.vy) || 1
        ctx.strokeStyle = `rgba(255, 60, 60, ${0.35 + 0.35 * Math.abs(Math.sin(b.warn * 18))})`
        ctx.lineWidth = Math.max(1, u * 0.7)
        ctx.beginPath()
        ctx.moveTo(b.x * u, b.y * u)
        ctx.lineTo((b.x + (b.vx / sp) * 220) * u, (b.y + (b.vy / sp) * 220) * u)
        ctx.stroke()
        return
      }
      ctx.fillStyle = b.color === 'blue' ? BLUE : b.color === 'orange' ? ORANGE : '#fff'
      if (b.w !== undefined && b.h !== undefined) {
        ctx.fillRect((b.x - b.w / 2) * u, (b.y - b.h / 2) * u, b.w * u, b.h * u)
        return
      }
      if (b.len) {
        const sp = Math.hypot(b.vx, b.vy) || 1
        ctx.strokeStyle = '#fff'
        ctx.lineCap = 'round'
        ctx.lineWidth = b.r * 2 * u
        ctx.beginPath()
        ctx.moveTo(b.x * u, b.y * u)
        ctx.lineTo((b.x - (b.vx / sp) * b.len) * u, (b.y - (b.vy / sp) * b.len) * u)
        ctx.stroke()
        return
      }
      ctx.beginPath()
      ctx.arc(b.x * u, b.y * u, b.r * u, 0, Math.PI * 2)
      ctx.fill()
    }
    const draw = (blink: boolean) => {
      const W = el.width
      const u = W / 100
      const bx = st.box ?? { x0: 0, y0: 0, x1: 100, y1: 100 }
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, W, W)
      ctx.save()
      ctx.beginPath()
      ctx.rect(bx.x0 * u, bx.y0 * u, (bx.x1 - bx.x0) * u, (bx.y1 - bx.y0) * u)
      ctx.clip()
      for (const b of st.bullets) drawBullet(b, u)
      ctx.restore()
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = Math.max(2, u * 0.8)
      ctx.strokeRect(bx.x0 * u + 1, bx.y0 * u + 1, (bx.x1 - bx.x0) * u - 2, (bx.y1 - bx.y0) * u - 2)
      if (!blink) {
        const x = heart.x * u
        const y = heart.y * u
        const s = heart.r * u * 1.25
        ctx.fillStyle = blue ? BLUE : '#ff2a2a'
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
      if (box || shrinkTo) st.box = boxAt(box ?? 100, shrinkTo, st.t, seconds)
      let dx = (keys.has('arrowright') || keys.has('d') ? 1 : 0) - (keys.has('arrowleft') || keys.has('a') ? 1 : 0)
      let dy = (keys.has('arrowdown') || keys.has('s') ? 1 : 0) - (keys.has('arrowup') || keys.has('w') || keys.has('space') ? 1 : 0)
      if (drag && dt > 0) {
        // finger movement → input for this frame (clamped to the heart's top speed)
        const step = 48 * dt
        dx = Math.max(-1, Math.min(1, dragMove.dx / step))
        if (!blue) dy = Math.max(-1, Math.min(1, dragMove.dy / step))
        else if (dragMove.dy < -step) dy = -1 // flick up to jump
        dragMove = { dx: 0, dy: 0 }
      }
      moveHeart(st, heart, { dx, dy }, dt)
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
  }, [seed, seconds, speed, patterns, allowedHits, soul, box, shrinkTo, blue])

  const hold = (k: string) => ({
    onPointerDown: (e: React.PointerEvent) => (e.preventDefault(), pad.current.add(k)),
    onPointerUp: () => pad.current.delete(k),
    onPointerLeave: () => pad.current.delete(k),
    onPointerCancel: () => pad.current.delete(k),
  })
  return (
    <div className={`mg-dodge${blue ? ' soul-blue' : ''}`}>
      {intro && <p className="mg-intro">{intro}</p>}
      <div className="mg-row">
        <span>{phase === 'ready' ? (blue ? 'Your heart is blue…' : 'Get ready…') : phase === 'play' ? `${left}s` : 'Done'}</span>
        <span aria-label="Hits">❤ hits: {hits}</span>
      </div>
      <canvas ref={canvas} width={320} height={320} className="mg-canvas" aria-label={blue ? 'Dodge box: left and right to move, up or Space to jump' : 'Dodge box: arrow keys, WASD, or drag'} />
      {colours && (
        <div className="mg-colour-key">
          <span className="ck blue">■ blue: stand still</span> <span className="ck orange">■ orange: keep moving</span>
        </div>
      )}
      {blue ? (
        <>
          <div className="member-sub">Gravity! ←/→ to move, ↑ or Space to jump (hold to jump higher).</div>
          <div className="platform-pad dodge-pad" aria-label="Touch controls">
            <button type="button" className="btn" aria-label="Left" {...hold('arrowleft')}>
              ◀
            </button>
            <button type="button" className="btn" aria-label="Right" {...hold('arrowright')}>
              ▶
            </button>
            <button type="button" className="btn primary" aria-label="Jump" {...hold('space')}>
              Jump
            </button>
          </div>
        </>
      ) : (
        <div className="member-sub">Arrow keys / WASD, or drag anywhere in the box.</div>
      )}
    </div>
  )
}
