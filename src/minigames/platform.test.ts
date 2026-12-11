import { describe, expect, it } from 'vitest'
import { DEFAULT_LEVEL, parseLevel, PHYS, simulate, solveLevel, spawnPlayer, stepPlatform } from './platform'

const flat = parseLevel(['..........', '.S......G.', '##########'])

describe('platformer physics', () => {
  it('runs right to the flag on flat ground', () => {
    expect(simulate(flat, [{ t: 3, input: { right: true } }]).event).toBe('won')
  })

  it('a jump clears 2 tiles but not 3; landing stops on the ground', () => {
    const lv = parseLevel(['.....', '.....', '.....', '.....', '.S...', '#####'])
    const p = spawnPlayer(lv)
    let top = p.y
    for (let i = 0; i < 240; i++) {
      stepPlatform(lv, p, { left: false, right: false, jump: i < 60 }, 1 / 120)
      top = Math.min(top, p.y)
    }
    const height = spawnPlayer(lv).y - top
    expect(height).toBeGreaterThan(2.2)
    expect(height).toBeLessThan(3)
    expect(p.ground).toBe(true)
    expect(p.y + PHYS.h).toBeCloseTo(5, 2)
  })

  it('a short tap jumps lower than holding', () => {
    const lv = parseLevel(['.....', '.....', '.....', '.....', '.S...', '#####'])
    const peak = (hold: number) => {
      const p = spawnPlayer(lv)
      let top = p.y
      for (let i = 0; i < 200; i++) {
        stepPlatform(lv, p, { left: false, right: false, jump: i < hold }, 1 / 120)
        top = Math.min(top, p.y)
      }
      return spawnPlayer(lv).y - top
    }
    expect(peak(6)).toBeLessThan(peak(60) - 0.5)
  })

  it('spikes and falling into a pit kill; walls block', () => {
    expect(simulate(parseLevel(['.S.^..G', '#######']), [{ t: 3, input: { right: true } }]).event).toBe('died')
    expect(simulate(parseLevel(['.S....G', '###..##']), [{ t: 3, input: { right: true } }]).event).toBe('died')
    const walled = simulate(parseLevel(['...#...', '.S.#..G', '#######']), [{ t: 2, input: { right: true } }])
    expect(walled.event).toBe('none')
    expect(walled.p.x).toBeLessThan(3)
  })

  it('the solver finds a way through the default level, and says no to an impossible one', () => {
    const lv = parseLevel(DEFAULT_LEVEL)
    const way = solveLevel(lv)
    expect(way).toBeDefined()
    expect(simulate(lv, way!).event).toBe('won') // the found inputs really win
    expect(solveLevel(parseLevel(['.S.......G', '###.....##']), 5000)).toBeUndefined() // a 5-tile pit: too far
  })

  it('no S or G: starts on the left ground, goal on the right', () => {
    const lv = parseLevel(['......', '......', '######'])
    expect(lv.start).toEqual({ x: 1, y: 1 })
    expect(lv.goal).toEqual({ x: 4, y: 1 })
  })
})
