/**
 * A simple dodging bot for tests: proves a dodge round can be survived with keyboard controls.
 * It only uses the 9 keyboard moves (8 directions + still), re-decides every 0.1 s (a human-ish reaction time),
 * and looks 0.4 s ahead assuming bullets fly straight. It is not a perfect player — if it gets through
 * with few hits, a person paying attention can too.
 */
import { rngFor, stepDodge, type Bullet, type DodgeState } from './logic'
import type { DodgePattern } from '../schema'

const MOVES = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const
const HEART_R = 2.2
const clamp = (v: number) => Math.max(3, Math.min(97, v))

function clearance(bullets: Bullet[], hx: number, hy: number, mx: number, my: number): number {
  let worst = Infinity
  for (let s = 1; s <= 8; s++) {
    const t = s * 0.05
    const x = clamp(hx + mx * 48 * t)
    const y = clamp(hy + my * 48 * t)
    for (const b of bullets) {
      const d = Math.hypot(b.x + b.vx * t - x, b.y + b.vy * t - y) - b.r - HEART_R
      // nearer moments matter more
      const w = d - (8 - s) * 0.15
      if (w < worst) worst = w
    }
  }
  // gentle pull toward the middle so it doesn't get pinned in a corner
  return Math.min(worst, 12) - Math.hypot(clamp(hx + mx * 20) - 50, clamp(hy + my * 20) - 55) * 0.02
}

/** Play one round; returns the number of hits taken (with the game's 0.9 s invulnerability after a hit). */
export function botDodge(patterns: DodgePattern[], seconds: number, speed: number, seed: number): number {
  const rng = rngFor(seed)
  const heart = { x: 50, y: 78, r: HEART_R }
  const st: DodgeState = { t: 0, next: 0.2, angle: rng.float() * 6.28, bullets: [] }
  const dt = 1 / 60
  let hits = 0
  let invuln = 0
  let move: readonly [number, number] = [0, 0]
  let decideIn = 0
  while (st.t < seconds) {
    decideIn -= dt
    if (decideIn <= 0) {
      decideIn = 0.1
      let best = -Infinity
      for (const m of MOVES) {
        const c = clearance(st.bullets, heart.x, heart.y, m[0], m[1])
        if (c > best) ((best = c), (move = m))
      }
    }
    heart.x = clamp(heart.x + move[0] * 48 * dt)
    heart.y = clamp(heart.y + move[1] * 48 * dt)
    const touched = stepDodge(st, dt, patterns, seconds, speed, rng, heart)
    invuln = Math.max(0, invuln - dt)
    if (touched && invuln === 0) ((hits += 1), (invuln = 0.9))
  }
  return hits
}

/** Average hits over several seeds. */
export const averageHits = (patterns: DodgePattern[], seconds: number, speed: number, runs = 24) => {
  let total = 0
  for (let i = 0; i < runs; i++) total += botDodge(patterns, seconds, speed, 1000 + i * 7919)
  return total / runs
}
