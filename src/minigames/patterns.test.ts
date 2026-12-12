import { describe, expect, it } from 'vitest'
import { boxAt, boxOf, bulletDistance, bulletHurts, moveHeart, newDodge, rngFor, spawn, stepDodge, type DodgeState } from './logic'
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

describe('spears, bones, blue/orange, the blue soul and the closing box', () => {
  const still = { dx: 0, dy: 0 }
  it('spears: harmless during the warning, then they fly through where the heart was', () => {
    const rng = rngFor(4)
    const { st, heart } = newDodge(rng)
    const [spear] = spawn('lances', rng, 1, heart, st)
    expect(spear.warn).toBeGreaterThan(0.5)
    expect(bulletDistance(spear, heart.x, heart.y)).toBe(Infinity)
    st.next = 99
    st.bullets = [spear]
    let hit = false
    for (let i = 0; i < 120 && !hit; i++) {
      moveHeart(st, heart, still, 1 / 60)
      hit = stepDodge(st, 1 / 60, ['lances'], 5, 1, rng, heart)
      if (hit) expect(spear.warn ?? 0).toBeLessThanOrEqual(0)
    }
    expect(hit).toBe(true) // standing still gets you skewered
  })

  it('blue soul: falls to the floor; a held jump clears any floor bone; a tap is a short hop; ceiling bones leave room to stand', () => {
    const rng = rngFor(5)
    const { st, heart } = newDodge(rng, { soul: 'blue', box: 70 })
    const floor = boxOf(st).y1 - heart.r - 1
    expect(heart.y).toBeCloseTo(floor)
    let top = heart.y
    for (let i = 0; i < 60; i++) (moveHeart(st, heart, { dx: 0, dy: -1 }, 1 / 60), (top = Math.min(top, heart.y)))
    const fullJump = floor - top
    expect(fullJump).toBeGreaterThan(13)
    const h2 = newDodge(rng, { soul: 'blue', box: 70 }).heart
    let top2 = h2.y
    moveHeart(st, h2, { dx: 0, dy: -1 }, 1 / 60)
    for (let i = 0; i < 60; i++) (moveHeart(st, h2, still, 1 / 60), (top2 = Math.min(top2, h2.y)))
    expect(floor - top2).toBeLessThan(fullJump / 2)
    for (let k = 0; k < 30; k++) {
      const bs = spawn('bones', rngFor(k), 1, heart, st)
      for (const b of bs) {
        const bottom = b.y + b.h! / 2
        const topEdge = b.y - b.h! / 2
        if (bottom >= boxOf(st).y1 - 1.01) expect(b.h!).toBeLessThanOrEqual(fullJump - heart.r * 2 - 1) // floor bone: jumpable
        else expect(boxOf(st).y1 - 1 - bottom).toBeGreaterThan(heart.r * 2 + 2) // ceiling bone: room to stand under
        expect(topEdge).toBeGreaterThanOrEqual(boxOf(st).y0 - 0.01)
      }
    }
  })

  it('blue bars only hurt if you move; orange only if you stand still', () => {
    const bar = { x: 50, y: 50, w: 4, h: 104, vx: 0, vy: 0, r: 0 }
    expect(bulletDistance(bar, 50, 50)).toBe(0)
    expect(bulletHurts({ ...bar, color: 'blue' }, false)).toBe(false)
    expect(bulletHurts({ ...bar, color: 'blue' }, true)).toBe(true)
    expect(bulletHurts({ ...bar, color: 'orange' }, false)).toBe(true)
    expect(bulletHurts({ ...bar, color: 'orange' }, true)).toBe(false)
    const st = fresh()
    const seq = [0, 1, 2, 3].map((k) => spawn('colors', rngFor(k), 1, { x: 50, y: 50 }, st)[0].color)
    expect(seq).toEqual(['orange', 'blue', 'orange', 'blue']) // they alternate
    // pressing into a wall is standing still
    const { st: s2, heart } = newDodge(rngFor(1))
    for (let i = 0; i < 200; i++) moveHeart(s2, heart, { dx: 1, dy: 0 }, 1 / 60)
    moveHeart(s2, heart, { dx: 1, dy: 0 }, 1 / 60)
    expect(heart.moved).toBe(false)
  })

  it('the box closes in over the round, and the heart stays inside it', () => {
    expect(boxAt(80, 50, 0, 8)).toEqual({ x0: 10, y0: 10, x1: 90, y1: 90 })
    expect(boxAt(80, 50, 8, 8)).toEqual({ x0: 25, y0: 25, x1: 75, y1: 75 })
    const { st, heart } = newDodge(rngFor(2), { box: 80, shrinkTo: 50, seconds: 4 })
    for (let i = 0; i < 240; i++) {
      st.t = i / 60
      st.box = boxAt(80, 50, st.t, 4)
      moveHeart(st, heart, { dx: -1, dy: 1 }, 1 / 60)
      expect(heart.x - heart.r).toBeGreaterThanOrEqual(st.box.x0)
      expect(heart.y + heart.r).toBeLessThanOrEqual(st.box.y1)
    }
  })

  it('the new attacks can be survived by a keyboard player (blue soul and closing box included)', () => {
    expect(averageHits({ patterns: ['lances'], seconds: 6, speed: 1.15 }, 0, 0, 12)).toBeLessThan(1)
    expect(averageHits({ patterns: ['bones'], seconds: 7, soul: 'blue', box: 70 }, 0, 0, 12)).toBeLessThan(1.5)
    expect(averageHits({ patterns: ['colors'], seconds: 7, box: 85, shrinkTo: 55 }, 0, 0, 12)).toBeLessThan(1.5)
  })
})
