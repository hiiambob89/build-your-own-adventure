import { describe, expect, it } from 'vitest'
import { checkFormula, evaluateFormula, parseFormula, type FormulaEnv } from './index'

const env = (vars: Record<string, number> = {}): FormulaEnv & { warnings: string[] } => {
  const warnings: string[] = []
  return {
    warnings,
    variable: (p) => vars[p.join('.')],
    aggregate: (root, fn, stat) => vars[`${root}.${fn}.${stat}`],
    rand: (a) => a,
    warn: (m) => warnings.push(m),
  }
}
const ev = (src: string, vars?: Record<string, number>) => evaluateFormula(src, env(vars))

describe('formula', () => {
  it('precedence, unary, ternary, logic', () => {
    expect(ev('1 + 2 * 3')).toBe(7)
    expect(ev('(1 + 2) * 3')).toBe(9)
    expect(ev('-2 * -3')).toBe(6)
    expect(ev('5 > 3 ? 10 : 20')).toBe(10)
    expect(ev('1 && 0 || 1')).toBe(1)
    expect(ev('!0')).toBe(1)
    expect(ev('7 % 3')).toBe(1)
    expect(ev('1 / 0')).toBe(0)
  })
  it('plain-word operators and/or/not', () => {
    expect(ev('1 and 0 or 1')).toBe(1)
    expect(ev('not 0 and 1')).toBe(1)
    expect(ev('game.alarm > 2 AND party.count >= 3', { 'game.alarm': 3, 'party.count': 3 })).toBe(1)
    expect(checkFormula('visits.start > 1 and turns < 10', { stats: [], tags: [], items: [], enemies: [], bindings: [], nodes: ['start'] })).toEqual([])
    expect(checkFormula('visits.nowhere', { stats: [], tags: [], items: [], enemies: [], bindings: [], nodes: ['start'] })[0].message).toMatch(/Unknown scene/)
  })
  it('functions', () => {
    expect(ev('max(1, 5, 3)')).toBe(5)
    expect(ev('clamp(15, 0, 10)')).toBe(10)
    expect(ev('floor(2.7) + ceil(2.1) + round(2.5) + abs(-1)')).toBe(9)
    expect(ev('rand(4, 9)')).toBe(4)
  })
  it('paths with dashes and aggregates', () => {
    expect(ev('game.alarm-level * 10', { 'game.alarm-level': 2 })).toBe(20)
    expect(ev('drinker.maxHp - drinker.hp', { 'drinker.maxHp': 10, 'drinker.hp': 4 })).toBe(6)
    expect(ev('actors.sum(STR) * 4', { 'actors.sum.STR': 9 })).toBe(36)
  })
  it('errors carry positions', () => {
    const a = parseFormula('1 +')
    expect(a.ok).toBe(false)
    if (!a.ok) expect(a.pos).toBe(3)
    const b = parseFormula('max(1,')
    expect(b.ok).toBe(false)
    const c = parseFormula('2 @ 3')
    expect(c.ok).toBe(false)
    if (!c.ok) expect(c.pos).toBe(2)
  })
  it('unknown variable warns and yields 0', () => {
    const e = env()
    expect(evaluateFormula('nope + 1', e)).toBe(1)
    expect(e.warnings[0]).toMatch(/Unknown variable/)
  })
  it('checkFormula flags unknown names', () => {
    const known = { stats: ['STR'], tags: ['alarm'], items: ['torch'], enemies: ['wolf'], bindings: ['victim'], currencies: ['gold'] }
    expect(checkFormula('acting.STR + game.alarm + victim.hp + encounter.enemies.wolf + party.money.gold', known)).toEqual([])
    expect(checkFormula('acting.DEX', known)[0].message).toMatch(/Unknown stat or tag/)
    expect(checkFormula('game.nope', known)[0].message).toMatch(/Unknown tag/)
    expect(checkFormula('wat(1)', known)[0].message).toMatch(/Unknown function/)
  })
})
