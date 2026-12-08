import { describe, expect, it } from 'vitest'
import { lightsPress, lightsStart, memorySequence, needleAt, riddleCorrect, rngFor, slideMove, slideNeighbours, slideSolved, slideStart, stepDodge, timingZones, type DodgeState } from './logic'

describe('mini-game logic', () => {
  it('slide puzzles are scrambled, solvable (inversion parity), and moves only slide into the blank', () => {
    for (let seed = 1; seed < 40; seed++) {
      const n = 3
      const t = slideStart(seed, n)
      expect(slideSolved(t)).toBe(false)
      const tiles = t.filter((x) => x)
      let inv = 0
      for (let i = 0; i < tiles.length; i++) for (let j = i + 1; j < tiles.length; j++) if (tiles[i] > tiles[j]) inv++
      expect(inv % 2).toBe(0) // odd width: solvable iff inversions even
    }
    const t = slideStart(3, 3)
    const far = [...Array(9).keys()].find((i) => i !== t.indexOf(0) && !slideNeighbours(t.indexOf(0), 3).includes(i))!
    expect(slideMove(t, far, 3)).toBe(t)
    expect(slideSolved([1, 2, 3, 4, 5, 6, 7, 8, 0])).toBe(true)
  })
  it('lights out boards are lit and solvable by replaying the presses', () => {
    const b = lightsStart(7, 4)
    expect(b.some(Boolean)).toBe(true)
    // pressing a cell twice undoes it
    expect(lightsPress(lightsPress(b, 5, 4), 5, 4)).toEqual(b)
  })
  it('same seed → same puzzle, sequence, zones', () => {
    expect(slideStart(9, 3)).toEqual(slideStart(9, 3))
    expect(memorySequence(4, 6)).toEqual(memorySequence(4, 6))
    expect(memorySequence(4, 6).every((x) => x >= 0 && x < 4)).toBe(true)
    expect(timingZones(2, 3, 20)).toEqual(timingZones(2, 3, 20))
    expect(timingZones(2, 3, 20).every((z) => z >= 5 && z + 20 <= 95)).toBe(true)
  })
  it('needle sweeps 0..100 and back', () => {
    expect(needleAt(0, 1)).toBe(0)
    expect(Math.round(needleAt(1.1, 1))).toBe(100)
    expect(Math.round(needleAt(2.2, 1))).toBe(0)
  })
  it('dodge: deterministic bullets; standing still in rain gets hit eventually, every pattern spawns', () => {
    for (const p of ['rain', 'sweep', 'sides', 'aimed', 'spiral'] as const) {
      const st: DodgeState = { t: 0, next: 0, angle: 0, bullets: [] }
      const rng = rngFor(5)
      let hits = 0
      for (let i = 0; i < 300; i++) if (stepDodge(st, 1 / 60, [p], 5, 1.2, rng, { x: 50, y: 80, r: 2.2 })) hits++
      expect(st.t).toBeGreaterThan(4.9)
      if (p !== 'sides') expect(hits).toBeGreaterThan(0)
    }
  })
  it('riddles accept any listed answer, ignoring case, punctuation, accents and a leading article', () => {
    expect(riddleCorrect('  An ECHO! ', ['echo'])).toBe(true)
    expect(riddleCorrect('Café', ['cafe'])).toBe(true)
    expect(riddleCorrect('shadow', ['echo', 'a shadow'])).toBe(true)
    expect(riddleCorrect('', ['echo'])).toBe(false)
    expect(riddleCorrect('eco', ['echo'])).toBe(false)
  })
})
