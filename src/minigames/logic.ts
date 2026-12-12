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
}
export interface DodgeState {
  t: number
  next: number // time of next spawn
  angle: number // spiral emitter
  bullets: Bullet[]
}
export const DODGE_INTERVAL: Record<DodgePattern, number> = { rain: 0.22, sweep: 1.25, sides: 0.95, aimed: 0.55, spiral: 0.11, ring: 1.7, walls: 2.1, bounce: 1.3 }

/** Which pattern plays at time t (one pattern, or rotate every 2.5 s through the list for longer rounds). */
export function patternAt(patterns: DodgePattern[], t: number, seconds: number): DodgePattern {
  if (patterns.length === 1 || seconds <= 5) return patterns[0]
  return patterns[Math.floor(t / 2.5) % patterns.length]
}

/** Spawn the bullets due at this moment. `heart` is used by aimed shots. */
export function spawn(p: DodgePattern, rng: Rng, speed: number, heart: { x: number; y: number }, st: DodgeState): Bullet[] {
  const v = 32 * speed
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
      return [{ x: 5 + rng.float() * 90, y: 4, vx: Math.cos(a) * v * 0.7, vy: Math.sin(a) * v * 0.7, r: 3.4, bounce: 3 }]
    }
  }
}

/** Advance the simulation by dt seconds. Returns true when the heart is touched this step. */
export function stepDodge(st: DodgeState, dt: number, patterns: DodgePattern[], seconds: number, speed: number, rng: Rng, heart: { x: number; y: number; r: number }): boolean {
  st.t += dt
  while (st.t >= st.next) {
    const p = patternAt(patterns, st.next, seconds)
    st.bullets.push(...spawn(p, rng, speed, heart, st))
    st.next += DODGE_INTERVAL[p] / Math.max(0.4, speed)
  }
  let hit = false
  for (const b of st.bullets) {
    b.x += b.vx * dt
    b.y += b.vy * dt
    if (b.bounce) {
      if ((b.x < b.r && b.vx < 0) || (b.x > 100 - b.r && b.vx > 0)) ((b.vx = -b.vx), b.bounce--)
      else if ((b.y < b.r && b.vy < 0) || (b.y > 100 - b.r && b.vy > 0)) ((b.vy = -b.vy), b.bounce--)
    }
    if (Math.hypot(b.x - heart.x, b.y - heart.y) < b.r + heart.r) hit = true
  }
  st.bullets = st.bullets.filter((b) => b.x > -8 && b.x < 108 && b.y > -8 && b.y < 108)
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
