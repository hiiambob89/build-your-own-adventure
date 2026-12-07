/**
 * Seeded PRNG (mulberry32). ALL randomness in the engine goes through an Rng.
 * Never call Math.random() in src/engine.
 *
 * Usage inside a reducer call:
 *   const rng = createRng(state.rng.state)
 *   ... rng.int(1, 100) ...
 *   draft.rng.state = rng.getState()
 */
export interface Rng {
  /** float in [0, 1) */
  float(): number
  /** integer in [min, max] inclusive. If max < min, returns min. */
  int(min: number, max: number): number
  /** uniformly pick one element; throws on empty array */
  pick<T>(items: readonly T[]): T
  /** index chosen proportionally to weights (negative treated as 0). All zero → returns 0. */
  weightedIndex(weights: readonly number[]): number
  /** shuffled copy */
  shuffle<T>(items: readonly T[]): T[]
  getState(): number
}

export function seedFrom(input: number | string): number {
  if (typeof input === 'number') return input >>> 0
  // FNV-1a 32-bit
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

export function createRng(state: number): Rng {
  let s = state >>> 0
  const next = (): number => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const rng: Rng = {
    float: next,
    int(min, max) {
      const lo = Math.ceil(min)
      const hi = Math.floor(max)
      if (hi <= lo) return lo
      return lo + Math.floor(next() * (hi - lo + 1))
    },
    pick(items) {
      if (items.length === 0) throw new Error('rng.pick on empty array')
      return items[Math.floor(next() * items.length)]
    },
    weightedIndex(weights) {
      const w = weights.map((x) => (x > 0 ? x : 0))
      const total = w.reduce((a, b) => a + b, 0)
      if (total <= 0) return 0
      let r = next() * total
      for (let i = 0; i < w.length; i++) {
        r -= w[i]
        if (r < 0) return i
      }
      return w.length - 1
    },
    shuffle(items) {
      const a = items.slice()
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1))
        ;[a[i], a[j]] = [a[j], a[i]]
      }
      return a
    },
    getState: () => s,
  }
  return rng
}
