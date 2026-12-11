/** Little platformer: run and jump to the flag. Keys: ←/→ or A/D, jump: Space/W/↑. Phones: the ◀ ▶ Jump buttons. */
import { useEffect, useRef, useState } from 'react'
import { parseLevel, PHYS, spawnPlayer, stepPlatform, tileAt, type PlatformInput } from './platform'

export function Platform({ level, lives = 3, seconds, onDone }: { level?: string[]; lives?: number; seconds?: number; onDone: (success: boolean, falls: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const input = useRef<PlatformInput>({ left: false, right: false, jump: false })
  const [falls, setFalls] = useState(0)
  const [left, setLeft] = useState(seconds)
  const [phase, setPhase] = useState<'ready' | 'play' | 'done'>('ready')
  const done = useRef(onDone)
  done.current = onDone
  const levelKey = (level ?? []).join('\n')

  useEffect(() => {
    const lv = parseLevel(levelKey ? levelKey.split('\n') : undefined)
    const el = canvas.current!
    const ctx = el.getContext('2d')!
    let p = spawnPlayer(lv)
    let fallCount = 0
    let flash = 0
    let raf = 0
    let last = 0
    let acc = 0
    let t = 0
    let over = false
    const t0 = performance.now()
    const keys = new Set<string>()
    const sync = () => {
      const i = input.current
      i.left = keys.has('arrowleft') || keys.has('a')
      i.right = keys.has('arrowright') || keys.has('d')
      i.jump = keys.has(' ') || keys.has('arrowup') || keys.has('w')
    }
    const onKey = (e: KeyboardEvent, down: boolean) => {
      const k = e.key.toLowerCase()
      if (['arrowleft', 'arrowright', 'arrowup', 'a', 'd', 'w', ' '].includes(k)) {
        if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return
        e.preventDefault()
        if (down) keys.add(k)
        else keys.delete(k)
        sync()
      }
    }
    const kd = (e: KeyboardEvent) => onKey(e, true)
    const ku = (e: KeyboardEvent) => onKey(e, false)
    addEventListener('keydown', kd)
    addEventListener('keyup', ku)

    const ts = Math.min(el.height / lv.h, 30) // tile size in pixels (short levels sit at the bottom)
    const offY = el.height - lv.h * ts
    const draw = () => {
      const W = el.width
      const H = el.height
      // camera follows the player, clamped to the level
      const camX = Math.max(0, Math.min(lv.w * ts - W, (p.x + PHYS.w / 2) * ts - W / 2))
      const sky = ctx.createLinearGradient(0, 0, 0, H)
      sky.addColorStop(0, '#1c2433')
      sky.addColorStop(1, '#3a3346')
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, W, H)
      const x0 = Math.floor(camX / ts)
      const x1 = Math.min(lv.w - 1, Math.ceil((camX + W) / ts))
      for (let y = 0; y < lv.h; y++)
        for (let x = x0; x <= x1; x++) {
          const c = tileAt(lv, x, y)
          const px = x * ts - camX
          const py = offY + y * ts
          if (c === '#') {
            const top = tileAt(lv, x, y - 1) !== '#'
            ctx.fillStyle = '#6b5a45'
            ctx.fillRect(px, py, ts + 0.5, ts + 0.5)
            if (top) {
              ctx.fillStyle = '#9c8a6a'
              ctx.fillRect(px, py, ts + 0.5, ts * 0.22)
            }
          } else if (c === '^') {
            ctx.fillStyle = '#d9d4cf'
            for (let k = 0; k < 3; k++) {
              ctx.beginPath()
              ctx.moveTo(px + (k * ts) / 3, py + ts)
              ctx.lineTo(px + ((k + 0.5) * ts) / 3, py + ts * 0.5)
              ctx.lineTo(px + ((k + 1) * ts) / 3, py + ts)
              ctx.fill()
            }
          } else if (c === 'G') {
            ctx.fillStyle = '#e8d9b8'
            ctx.fillRect(px + ts * 0.2, py - ts * 0.6, ts * 0.08, ts * 1.6)
            ctx.fillStyle = '#c9433a'
            ctx.beginPath()
            ctx.moveTo(px + ts * 0.28, py - ts * 0.6)
            ctx.lineTo(px + ts * 0.9, py - ts * 0.35)
            ctx.lineTo(px + ts * 0.28, py - ts * 0.1)
            ctx.fill()
          }
        }
      // the player: a little hooded figure
      if (!(flash > 0 && Math.floor(flash * 12) % 2 === 0)) {
        const px = p.x * ts - camX
        const py = offY + p.y * ts
        const w = PHYS.w * ts
        const h = PHYS.h * ts
        ctx.fillStyle = '#e8d9b8'
        ctx.beginPath()
        ctx.roundRect(px, py, w, h, w * 0.35)
        ctx.fill()
        ctx.fillStyle = '#1c2433'
        const ex = px + w / 2 + p.facing * w * 0.18
        ctx.fillRect(ex - w * 0.08, py + h * 0.3, w * 0.12, h * 0.14)
      }
    }
    const DT = 1 / 120
    const frame = (now: number) => {
      if (over) return
      if (!last) last = now
      const elapsed = Math.min(0.1, (now - last) / 1000)
      last = now
      if (phase0()) {
        draw()
        raf = requestAnimationFrame(frame)
        return
      }
      acc += elapsed
      while (acc >= DT && !over) {
        acc -= DT
        t += DT
        flash = Math.max(0, flash - DT)
        const ev = stepPlatform(lv, p, input.current, DT)
        if (ev === 'won') finish(true)
        else if (ev === 'died') {
          fallCount++
          setFalls(fallCount)
          if (fallCount >= lives) finish(false)
          else {
            p = spawnPlayer(lv)
            flash = 1
          }
        }
        if (seconds && t >= seconds) finish(false)
      }
      if (seconds) setLeft(Math.max(0, Math.ceil(seconds - t)))
      draw()
      if (!over) raf = requestAnimationFrame(frame)
    }
    // a short "get ready" so nobody starts mid-run
    let started = false
    const phase0 = () => {
      if (started) return false
      if (performance.now() - t0 > 700) {
        started = true
        setPhase('play')
        last = performance.now()
        return false
      }
      return true
    }
    function finish(ok: boolean) {
      if (over) return
      over = true
      setPhase('done')
      draw()
      done.current(ok, fallCount)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      over = true
      cancelAnimationFrame(raf)
      removeEventListener('keydown', kd)
      removeEventListener('keyup', ku)
    }
  }, [levelKey, lives, seconds])

  const hold = (k: keyof PlatformInput) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault()
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      input.current[k] = true
    },
    onPointerUp: () => (input.current[k] = false),
    onPointerCancel: () => (input.current[k] = false),
    onPointerLeave: () => (input.current[k] = false),
  })

  return (
    <div className="mg-platform">
      <div className="mg-row">
        <span>{phase === 'ready' ? 'Get ready…' : phase === 'play' ? (seconds ? `${left}s` : 'Reach the flag') : 'Done'}</span>
        <span aria-label="Lives">
          {'♥'.repeat(Math.max(0, lives - falls))}
          {'♡'.repeat(Math.min(lives, falls))}
        </span>
      </div>
      <canvas ref={canvas} width={480} height={240} className="mg-canvas platform-canvas" aria-label="Platformer: arrow keys or A/D to run, Space/W/↑ to jump" />
      <div className="platform-pad" aria-label="Controls">
        <button className="btn" aria-label="Left" {...hold('left')}>
          ◀
        </button>
        <button className="btn" aria-label="Right" {...hold('right')}>
          ▶
        </button>
        <span className="spacer" />
        <button className="btn primary" aria-label="Jump" {...hold('jump')}>
          Jump
        </button>
      </div>
      <div className="member-sub">←/→ or A/D to run · Space, W or ↑ to jump (hold for higher)</div>
    </div>
  )
}
