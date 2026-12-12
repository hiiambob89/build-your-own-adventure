/**
 * A simple dodging bot for tests: proves a dodge round can be survived with keyboard controls.
 * It only uses the 9 keyboard inputs (8 directions + nothing; up = jump for the blue soul), re-decides every
 * 0.1 s (a human-ish reaction time), and looks 0.4 s ahead assuming bullets fly straight. It is not a perfect
 * player — if it gets through with few hits, a person paying attention can too.
 */
import { boxAt, bulletAfter, bulletDistance, bulletHurts, moveHeart, newDodge, rngFor, stepDodge, type DodgeState, type Heart } from './logic'
import type { DodgePattern } from '../schema'

const INPUTS = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const

function clearance(st: DodgeState, heart: Heart, input: { dx: number; dy: number }): number {
  const ghost: Heart = { ...heart }
  const sim: DodgeState = { ...st, bullets: [] }
  let worst = Infinity
  for (let s = 1; s <= 8; s++) {
    const t = s * 0.05
    moveHeart(sim, ghost, input, 0.05)
    const moving = !!ghost.moved
    for (const b of st.bullets) {
      const nb = bulletAfter(b, t)
      if (!bulletHurts(nb, moving)) continue
      // nearer moments matter more
      const w = bulletDistance(nb, ghost.x, ghost.y) - ghost.r - (8 - s) * 0.15
      if (w < worst) worst = w
    }
  }
  const box = st.box ?? { x0: 0, y0: 0, x1: 100, y1: 100 }
  const cx = (box.x0 + box.x1) / 2
  const cy = box.y0 + (box.y1 - box.y0) * 0.55
  // gentle pull toward the middle so it doesn't get pinned in a corner
  return Math.min(worst, 12) - Math.hypot(ghost.x - cx, ghost.y - cy) * 0.02
}

export type BotRound = { patterns: DodgePattern[]; seconds?: number; speed?: number; soul?: 'red' | 'blue'; box?: number; shrinkTo?: number }

/** Play one round; returns the number of hits taken (with the game's 0.9 s invulnerability after a hit). */
export function botDodge(patterns: DodgePattern[] | BotRound, seconds = 5, speed = 1, seed = 1): number {
  const o: BotRound = Array.isArray(patterns) ? { patterns, seconds, speed } : patterns
  const secs = o.seconds ?? 5
  const spd = o.speed ?? 1
  const rng = rngFor(seed)
  const { st, heart } = newDodge(rng, { soul: o.soul, box: o.box, shrinkTo: o.shrinkTo, seconds: secs })
  const dt = 1 / 60
  let hits = 0
  let invuln = 0
  let input = { dx: 0, dy: 0 }
  let decideIn = 0
  while (st.t < secs) {
    if (o.box || o.shrinkTo) st.box = boxAt(o.box ?? 100, o.shrinkTo, st.t, secs)
    decideIn -= dt
    if (decideIn <= 0) {
      decideIn = 0.1
      let best = -Infinity
      for (const [dx, dy] of INPUTS) {
        const c = clearance(st, heart, { dx, dy })
        if (c > best) ((best = c), (input = { dx, dy }))
      }
    }
    moveHeart(st, heart, input, dt)
    const touched = stepDodge(st, dt, o.patterns, secs, spd, rng, heart)
    invuln = Math.max(0, invuln - dt)
    if (touched && invuln === 0) ((hits += 1), (invuln = 0.9))
  }
  return hits
}

/** Average hits over several seeds. */
export const averageHits = (patterns: DodgePattern[] | BotRound, seconds = 6, speed = 1, runs = 24) => {
  let total = 0
  for (let i = 0; i < runs; i++) total += botDodge(patterns, seconds, speed, 1000 + i * 7919)
  return total / runs
}
