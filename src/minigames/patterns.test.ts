import { describe, expect, it } from 'vitest'
import { rngFor, spawn, stepDodge, type DodgeState } from './logic'
import { averageHits, botDodge } from './dodgeBot'
import { DODGE_PATTERNS } from '../schema'

const fresh = (): DodgeState => ({ t: 0, next: 0, angle: 0, bullets: [] })
const HEART = 2.2

describe('boss dodge patterns', () => {
  it('ring: a closed circle except for one gap wide enough for the heart', () => {
    for (let seed = 1; seed < 30; seed++) {
      const ring = spawn('ring', rngFor(seed), 1, { x: 50, y: 78 }, fresh())
      expect(ring.length).toBe(22)
      // once it has grown to radius 20, find the widest gap between neighbouring bullets
      const pts = ring.map((b) => Math.atan2(b.vy, b.vx)).sort((a, b) => a - b)
      const gaps = pts.map((a, i) => (i === 0 ? a + Math.PI * 2 - pts[pts.length - 1] : a - pts[i - 1]) * 20 - 2 * ring[0].r)
      const sorted = [...gaps].sort((a, b) => b - a)
      expect(sorted[0]).toBeGreaterThan(HEART * 2 + 8) // the gap
      expect(sorted[1]).toBeLessThan(HEART * 2) // everywhere else is solid
    }
  })

  it('walls: two walls, each solid except one gap taller than the heart', () => {
    for (let seed = 1; seed < 30; seed++) {
      const ws = spawn('walls', rngFor(seed), 1, { x: 50, y: 78 }, fresh())
      for (const side of [ws.filter((b) => b.vx > 0), ws.filter((b) => b.vx < 0)]) {
        const ys = side.map((b) => b.y).sort((a, b) => a - b)
        const gaps = ys.slice(1).map((y, i) => y - ys[i] - 2 * side[0].r)
        const big = gaps.filter((g) => g > HEART * 2)
        expect(big.length).toBe(1)
        expect(big[0]).toBeGreaterThan(HEART * 2 + 10)
      }
    }
  })

  it('bounce: the orb ricochets off the walls a few times, then leaves', () => {
    const st = fresh()
    st.next = 99
    st.bullets = [{ x: 90, y: 50, vx: 60, vy: 0, r: 3.4, bounce: 2 }]
    const far = { x: 10, y: 10, r: HEART }
    for (let i = 0; i < 20; i++) stepDodge(st, 0.02, ['bounce'], 5, 1, rngFor(1), far)
    expect(st.bullets[0].vx).toBeLessThan(0)
    expect(st.bullets[0].bounce).toBe(1)
  })

  it('every pattern can be survived by a keyboard player with ordinary reactions', () => {
    for (const p of DODGE_PATTERNS) expect(averageHits([p], 6, 1.2, 12), p).toBeLessThan(1.5)
  })

  it('the bot is deterministic for a seed', () => {
    expect(botDodge(['sides', 'ring'], 6, 1, 5)).toBe(botDodge(['sides', 'ring'], 6, 1, 5))
  })
})
