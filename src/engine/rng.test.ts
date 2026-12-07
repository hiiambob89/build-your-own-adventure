import { describe, expect, it } from 'vitest'
import { createRng, seedFrom } from './rng'

describe('rng', () => {
  it('is deterministic for the same seed', () => {
    const a = createRng(42)
    const b = createRng(42)
    const seqA = Array.from({ length: 20 }, () => a.int(1, 100))
    const seqB = Array.from({ length: 20 }, () => b.int(1, 100))
    expect(seqA).toEqual(seqB)
  })

  it('resumes from saved state', () => {
    const a = createRng(7)
    a.int(1, 100)
    a.int(1, 100)
    const saved = a.getState()
    const nextA = a.int(1, 100)
    const b = createRng(saved)
    expect(b.int(1, 100)).toBe(nextA)
  })

  it('int stays in inclusive bounds and hits both ends', () => {
    const r = createRng(1)
    const seen = new Set<number>()
    for (let i = 0; i < 2000; i++) {
      const v = r.int(1, 6)
      expect(v).toBeGreaterThanOrEqual(1)
      expect(v).toBeLessThanOrEqual(6)
      seen.add(v)
    }
    expect(seen.size).toBe(6)
  })

  it('weightedIndex respects zero weights and all-zero fallback', () => {
    const r = createRng(3)
    for (let i = 0; i < 200; i++) expect(r.weightedIndex([0, 5, 0])).toBe(1)
    expect(r.weightedIndex([0, 0])).toBe(0)
  })

  it('seedFrom hashes strings stably', () => {
    expect(seedFrom('hello')).toBe(seedFrom('hello'))
    expect(seedFrom('hello')).not.toBe(seedFrom('world'))
  })
})
