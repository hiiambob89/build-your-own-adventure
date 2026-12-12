/**
 * Pure mini-game logic (no DOM): seeded so every screen generates the same puzzle or bullets for a given seed.
 * Coordinates for dodge are 0..100 on both axes.
 */
import { createRng, type Rng } from '../engine/rng'
import type { DodgePattern } from '../schema'

export const rngFor = (seed: number): Rng => createRng(seed)

// ---------------------------------------------------------------------------- dodge
export interface Bullet {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  bounce?: number // walls it can still bounce off (bounce pattern)
  w?: number // a rectangle (bones, colour bars) of this width × height, centred on x,y
  h?: number
  len?: number // a spear: a capsule this long, trailing behind x,y along its direction
  warn?: number // seconds of warning before it moves or hurts (drawn as a line)
  color?: 'blue' | 'orange' // blue only hurts if you move; orange only if you stand still
}
export interface DodgeBox {
  x0: number
  y0: number
  x1: number
  y1: number
}
export interface DodgeState {
  t: number
  next: number // time of next spawn
  angle: number // spiral emitter
  bullets: Bullet[]
  box?: DodgeBox // the playable box (default: the whole 0..100 square)
  soul?: 'red' | 'blue'
  spawned?: number // how many spawns so far (patterns that alternate)
}
export interface Heart {
  x: number
  y: number
  r: number
  vy?: number // blue soul: vertical speed
  moved?: boolean // moved this step (blue / orange bullets)
}
export const DODGE_INTERVAL: Record<DodgePattern, number> = { rain: 0.22, sweep: 1.25, sides: 0.95, aimed: 0.55, spiral: 0.11, ring: 1.7, walls: 2.1, bounce: 1.3, lances: 0.75, bones: 0.85, colors: 1.35 }
export const HEART_SPEED = 48
export const GRAVITY = 190
export const JUMP = 75 // apex ≈ 14.8 units

const FULL: DodgeBox = { x0: 0, y0: 0, x1: 100, y1: 100 }
export const boxOf = (st: DodgeState) => st.box ?? FULL
/** The box at time t: `size` (100 = full) closing in to `shrinkTo` over the round, always centred. */
export function boxAt(size: number, shrinkTo: number | undefined, t: number, seconds: number): DodgeBox {
  const s = shrinkTo === undefined ? size : size + (shrinkTo - size) * Math.min(1, t / Math.max(0.1, seconds))
  const h = s / 2
  return { x0: 50 - h, y0: 50 - h, x1: 50 + h, y1: 50 + h }
}
/** A fresh round: the heart starts low in the box (on the floor for the blue soul). */
export function newDodge(rng: Rng, opts: { soul?: 'red' | 'blue'; box?: number; shrinkTo?: number; seconds?: number } = {}): { st: DodgeState; heart: Heart } {
  const box = opts.box || opts.shrinkTo ? boxAt(opts.box ?? 100, opts.shrinkTo, 0, opts.seconds ?? 5) : undefined
  const st: DodgeState = { t: 0, next: 0.2, angle: rng.float() * 6.28, bullets: [], box, soul: opts.soul }
  const b = box ?? FULL
  const heart: Heart = { x: 50, y: opts.soul === 'blue' ? b.y1 - 2.2 - 1 : b.y1 - (b.y1 - b.y0) * 0.22, r: 2.2, vy: 0 }
  return { st, heart }
}

/**
 * Move the heart for one step. input.dx/dy in -1..1. Red soul: free movement. Blue soul: left/right, and
 * dy < 0 (up / W / Space) jumps from the floor; letting go early makes a short hop.
 */
export function moveHeart(st: DodgeState, heart: Heart, input: { dx: number; dy: number }, dt: number) {
  const b = boxOf(st)
  const px = heart.x
  const py = heart.y
  const lo = (v: number, a: number, z: number) => Math.max(a, Math.min(z, v))
  const m = 1 + heart.r - 2.2 // keep the heart inside the box's border
  if (st.soul === 'blue') {
    const floor = b.y1 - heart.r - 1
    heart.x = lo(heart.x + input.dx * HEART_SPEED * dt, b.x0 + heart.r + m, b.x1 - heart.r - m)
    const grounded = heart.y >= floor - 0.01
    let vy = heart.vy ?? 0
    if (grounded && input.dy < 0) vy = -JUMP
    if (input.dy >= 0 && vy < -22) vy = -22 // let go early: short hop
    vy += GRAVITY * dt
    heart.y += vy * dt
    if (heart.y >= floor) ((heart.y = floor), (vy = 0))
    if (heart.y < b.y0 + heart.r + 1) ((heart.y = b.y0 + heart.r + 1), (vy = Math.max(vy, 0)))
    heart.vy = vy
  } else {
    heart.x = lo(heart.x + input.dx * HEART_SPEED * dt, b.x0 + heart.r + 1, b.x1 - heart.r - 1)
    heart.y = lo(heart.y + input.dy * HEART_SPEED * dt, b.y0 + heart.r + 1, b.y1 - heart.r - 1)
  }
  heart.moved = Math.abs(heart.x - px) > 0.01 || Math.abs(heart.y - py) > 0.01
}

/** Which pattern plays at time t (one pattern, or rotate every 2.5 s through the list for longer rounds). */
export function patternAt(patterns: DodgePattern[], t: number, seconds: number): DodgePattern {
  if (patterns.length === 1 || seconds <= 5) return patterns[0]
  return patterns[Math.floor(t / 2.5) % patterns.length]
}

/** Spawn the bullets due at this moment. `heart` is used by aimed shots and spears. */
export function spawn(p: DodgePattern, rng: Rng, speed: number, heart: { x: number; y: number }, st: DodgeState): Bullet[] {
  const v = 32 * speed
  const b = boxOf(st)
  st.spawned = (st.spawned ?? 0) + 1
  switch (p) {
    case 'rain':
      return [{ x: 4 + rng.float() * 92, y: -3, vx: 0, vy: v * (0.8 + rng.float() * 0.5), r: 2 }]
    case 'sweep': {
      const gap = 10 + rng.float() * 70
      const out: Bullet[] = []
      for (let x = 2; x < 100; x += 5.5) if (x < gap || x > gap + 22) out.push({ x, y: -3, vx: 0, vy: v * 0.75, r: 2.2 })
      return out
    }
    case 'sides': {
      const fromLeft = rng.float() < 0.5
      const gap = 10 + rng.float() * 70
      const out: Bullet[] = []
      for (let y = 2; y < 100; y += 5.5) if (y < gap || y > gap + 22) out.push({ x: fromLeft ? -3 : 103, y, vx: (fromLeft ? 1 : -1) * v * 0.8, vy: 0, r: 2.2 })
      return out
    }
    case 'aimed': {
      const edge = rng.int(0, 3)
      const s = rng.float() * 100
      const [x, y] = edge === 0 ? [s, -3] : edge === 1 ? [103, s] : edge === 2 ? [s, 103] : [-3, s]
      const dx = heart.x - x
      const dy = heart.y - y
      const len = Math.hypot(dx, dy) || 1
      return [{ x, y, vx: (dx / len) * v * 1.15, vy: (dy / len) * v * 1.15, r: 2.4 }]
    }
    case 'spiral': {
      st.angle += 0.47
      return [{ x: 50, y: 50, vx: Math.cos(st.angle) * v * 0.7, vy: Math.sin(st.angle) * v * 0.7, r: 1.9 }]
    }
    case 'ring': {
      // an expanding ring from a random point near the middle, with one gap to slip through
      const cx = 30 + rng.float() * 40
      const cy = 25 + rng.float() * 40
      const n = 26
      const gapAt = rng.int(0, n - 1)
      const out: Bullet[] = []
      for (let k = 0; k < n; k++) {
        const d = (k - gapAt + n) % n
        if (d < 4) continue // the gap: 4 bullets missing
        const a = (k / n) * Math.PI * 2
        out.push({ x: cx, y: cy, vx: Math.cos(a) * v * 0.6, vy: Math.sin(a) * v * 0.6, r: 2 })
      }
      return out
    }
    case 'walls': {
      // two walls slide in from the sides; each has a gap at a different height
      const out: Bullet[] = []
      const g1 = 8 + rng.float() * 62
      const g2 = 8 + rng.float() * 62
      for (let y = 2; y < 100; y += 5) {
        if (y < g1 || y > g1 + 24) out.push({ x: -3, y, vx: v * 0.55, vy: 0, r: 2.1 })
        if (y < g2 || y > g2 + 24) out.push({ x: 103, y, vx: -v * 0.55, vy: 0, r: 2.1 })
      }
      return out
    }
    case 'bounce': {
      // a slow, heavy orb that ricochets off the walls a few times
      const a = (0.2 + rng.float() * 0.6) * Math.PI
      return [{ x: b.x0 + 5 + rng.float() * (b.x1 - b.x0 - 10), y: b.y0 + 4, vx: Math.cos(a) * v * 0.7, vy: Math.sin(a) * v * 0.7, r: 3.4, bounce: 3 }]
    }
    case 'lances': {
      // a spear aimed through where the heart is now: a warning line first, then it flies fast along it
      const a = rng.float() * Math.PI * 2
      const cx = heart.x + (rng.float() - 0.5) * 6
      const cy = heart.y + (rng.float() - 0.5) * 6
      const ux = Math.cos(a)
      const uy = Math.sin(a)
      const back = 75 // start well outside the box
      return [{ x: cx - ux * back, y: cy - uy * back, vx: ux * v * 3.2, vy: uy * v * 3.2, r: 1.6, len: 26, warn: 0.75 / Math.max(0.6, speed) }]
    }
    case 'bones': {
      // bones slide along the floor (jump them) — every third time, a bone hangs from the ceiling instead (stay down)
      const fromLeft = rng.float() < 0.5
      const x = fromLeft ? b.x0 - 4 : b.x1 + 4
      const vx = (fromLeft ? 1 : -1) * v * 0.9
      if ((st.spawned ?? 0) % 3 === 0) {
        const bottom = b.y1 - 1 - 9.5 // low enough to block a jump, high enough to stand under
        return [{ x, y: (b.y0 + bottom) / 2, w: 3, h: bottom - b.y0, vx, vy: 0, r: 0 }]
      }
      const h = 4 + rng.float() * 4 // 4..8 tall: a full jump clears it easily
      return [{ x, y: b.y1 - 1 - h / 2, w: 3, h, vx, vy: 0, r: 0 }]
    }
    case 'colors': {
      // a bar the height of the box sweeps across: blue = stand still, orange = keep moving
      const fromLeft = rng.float() < 0.5
      const color = (st.spawned ?? 0) % 2 ? 'orange' : 'blue'
      return [{ x: fromLeft ? b.x0 - 3 : b.x1 + 3, y: 50, w: 4, h: 104, vx: (fromLeft ? 1 : -1) * v * 0.7, vy: 0, r: 0, color }]
    }
  }
}

/** How far the heart's centre is from the bullet's surface (negative = inside). Inactive (warning) spears are far away. */
export function bulletDistance(bl: Bullet, x: number, y: number): number {
  if (bl.warn && bl.warn > 0) return Infinity
  if (bl.w !== undefined && bl.h !== undefined) {
    const dx = Math.max(Math.abs(x - bl.x) - bl.w / 2, 0)
    const dy = Math.max(Math.abs(y - bl.y) - bl.h / 2, 0)
    return Math.hypot(dx, dy)
  }
  if (bl.len) {
    const sp = Math.hypot(bl.vx, bl.vy) || 1
    const tx = bl.x - (bl.vx / sp) * bl.len
    const ty = bl.y - (bl.vy / sp) * bl.len
    const ex = bl.x - tx
    const ey = bl.y - ty
    const k = Math.max(0, Math.min(1, ((x - tx) * ex + (y - ty) * ey) / (ex * ex + ey * ey)))
    return Math.hypot(x - (tx + ex * k), y - (ty + ey * k)) - bl.r
  }
  return Math.hypot(x - bl.x, y - bl.y) - bl.r
}
/** Does this bullet hurt a heart that is (or isn't) moving? */
export const bulletHurts = (bl: Bullet, moving: boolean) => (bl.color === 'blue' ? moving : bl.color === 'orange' ? !moving : true)
/** Where a bullet will be in t seconds (straight-line; for the bot). */
export function bulletAfter(bl: Bullet, t: number): Bullet {
  const active = Math.max(0, t - (bl.warn ?? 0))
  return { ...bl, warn: (bl.warn ?? 0) > t ? (bl.warn ?? 0) - t : undefined, x: bl.x + bl.vx * active, y: bl.y + bl.vy * active }
}

/** Advance the simulation by dt seconds. Returns true when the heart is touched this step. */
export function stepDodge(st: DodgeState, dt: number, patterns: DodgePattern[], seconds: number, speed: number, rng: Rng, heart: Heart): boolean {
  st.t += dt
  while (st.t >= st.next) {
    const p = patternAt(patterns, st.next, seconds)
    st.bullets.push(...spawn(p, rng, speed, heart, st))
    st.next += DODGE_INTERVAL[p] / Math.max(0.4, speed)
  }
  const b = boxOf(st)
  let hit = false
  for (const bl of st.bullets) {
    if (bl.warn && bl.warn > 0) {
      bl.warn -= dt
      if (bl.warn > 0) continue
    }
    bl.x += bl.vx * dt
    bl.y += bl.vy * dt
    if (bl.bounce) {
      if ((bl.x < b.x0 + bl.r && bl.vx < 0) || (bl.x > b.x1 - bl.r && bl.vx > 0)) ((bl.vx = -bl.vx), bl.bounce--)
      else if ((bl.y < b.y0 + bl.r && bl.vy < 0) || (bl.y > b.y1 - bl.r && bl.vy > 0)) ((bl.vy = -bl.vy), bl.bounce--)
    }
    if (bulletDistance(bl, heart.x, heart.y) < heart.r && bulletHurts(bl, !!heart.moved)) hit = true
  }
  st.bullets = st.bullets.filter((bl) => (bl.warn ?? 0) > 0 || (bl.len ? bl.x > -90 && bl.x < 190 && bl.y > -90 && bl.y < 190 : bl.x > -8 && bl.x < 108 && bl.y > -8 && bl.y < 108))
  return hit
}

// ---------------------------------------------------------------------------- timing
/** Target zone [start, start+width] in 0..100 for each try. */
export function timingZones(seed: number, tries: number, width: number): number[] {
  const rng = rngFor(seed)
  return Array.from({ length: tries }, () => 5 + rng.float() * (90 - width))
}
/** Needle position (0..100, ping-pong) at time t. */
export const needleAt = (t: number, speed: number) => {
  const period = 2.2 / speed // seconds for a full sweep there and back
  const ph = (t % period) / period
  return ph < 0.5 ? ph * 200 : (1 - ph) * 200
}

// ---------------------------------------------------------------------------- memory
export const memorySequence = (seed: number, length: number, pads = 4) => {
  const rng = rngFor(seed)
  return Array.from({ length }, () => rng.int(0, pads - 1))
}

// ---------------------------------------------------------------------------- slide puzzle
/** Tiles row-major; 0 = blank. Solved = 1..n²-1 then 0. Scrambled by legal moves, so always solvable. */
export function slideStart(seed: number, n: number): number[] {
  const rng = rngFor(seed)
  const t = [...Array.from({ length: n * n - 1 }, (_, i) => i + 1), 0]
  let prev = -1
  for (let k = 0; k < 40 * n * n; k++) {
    const b = t.indexOf(0)
    const options = slideNeighbours(b, n).filter((x) => x !== prev)
    const m = options[rng.int(0, options.length - 1)]
    ;[t[b], t[m]] = [t[m], t[b]]
    prev = b
  }
  if (slideSolved(t)) return slideStart(seed + 1, n)
  return t
}
export function slideNeighbours(i: number, n: number): number[] {
  const r = Math.floor(i / n)
  const c = i % n
  return [r > 0 ? i - n : -1, r < n - 1 ? i + n : -1, c > 0 ? i - 1 : -1, c < n - 1 ? i + 1 : -1].filter((x) => x >= 0)
}
/** Move tile at index i into the blank if adjacent. Returns a new array (or the same one if illegal). */
export function slideMove(t: number[], i: number, n: number): number[] {
  const b = t.indexOf(0)
  if (!slideNeighbours(b, n).includes(i)) return t
  const out = [...t]
  ;[out[b], out[i]] = [out[i], out[b]]
  return out
}
export const slideSolved = (t: number[]) => t.every((v, i) => (i === t.length - 1 ? v === 0 : v === i + 1))

// ---------------------------------------------------------------------------- lights out
/** true = lit. Scrambled by pressing random cells on a dark board, so always solvable. */
export function lightsStart(seed: number, n: number): boolean[] {
  const rng = rngFor(seed)
  let b = Array<boolean>(n * n).fill(false)
  const presses = Math.max(3, Math.floor((n * n) / 2))
  for (let k = 0; k < presses; k++) b = lightsPress(b, rng.int(0, n * n - 1), n)
  return b.some(Boolean) ? b : lightsStart(seed + 1, n)
}
export function lightsPress(b: boolean[], i: number, n: number): boolean[] {
  const out = [...b]
  for (const j of [i, ...slideNeighbours(i, n)]) out[j] = !out[j]
  return out
}

// ---------------------------------------------------------------------------- riddle
export const normalizeAnswer = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(a|an|the) /, '')
export const riddleCorrect = (guess: string, answers: string[]) => answers.some((a) => normalizeAnswer(a) === normalizeAnswer(guess) && normalizeAnswer(a) !== '')
