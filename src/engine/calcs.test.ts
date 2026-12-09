/** Calculations: named formulas reused as calc.<id>, nesting, loops, validation. */
import { describe, expect, it } from 'vitest'
import { evaluateFormula } from './formula'
import { makeEnv } from './formula/env'
import { validateAdventure } from './validate'
import { Driver, ctxFor, showcase } from './testkit'

describe('calculations', () => {
  const adv = () => {
    const a = showcase()
    a.calcs = [
      { id: 'grit', name: 'Grit', formula: 'acting.STR + acting.hp' },
      { id: 'odds', name: 'Odds', formula: 'clamp(20 + calc.grit * 2, 5, 95)' }, // uses another calc
    ]
    return a
  }
  it('evaluate, including calcs built on other calcs, for whoever is acting', () => {
    const a = adv()
    const d = new Driver(a, 1)
    const ctx = ctxFor(a, d.state)
    const env = () => makeEnv(ctx, { bindings: {} })
    const brann = d.state.characters[d.state.currentActorIds[0] ?? 'brann']
    expect(brann).toBeDefined()
    const grit = evaluateFormula('calc.grit', env())
    expect(grit).toBeGreaterThan(0)
    expect(evaluateFormula('calc.odds', env())).toBe(Math.min(95, Math.max(5, 20 + grit * 2)))
    expect(evaluateFormula('calc.grit > 3 and calc.odds >= 5', env())).toBe(1)
    expect(validateAdventure(a).filter((p) => p.severity === 'error')).toEqual([])
  })
  it('a calc that uses itself counts as 0 with a warning, and validation reports the circle', () => {
    const a = adv()
    a.calcs!.push({ id: 'a', name: 'A', formula: 'calc.b + 1' }, { id: 'b', name: 'B', formula: 'calc.a + 1' })
    const d = new Driver(a, 1)
    const ctx = ctxFor(a, d.state)
    expect(Number.isFinite(evaluateFormula('calc.a', makeEnv(ctx, { bindings: {} })))).toBe(true)
    expect(d.state.log.some((l) => /uses itself/.test(l.message))).toBe(true)
    const problems = validateAdventure(a)
    expect(problems.filter((p) => p.code === 'calcLoop')).toHaveLength(1)
  })
  it('unknown calcs and bad calc formulas are flagged', () => {
    const a = adv()
    a.calcs!.push({ id: 'oops', name: 'Oops', formula: 'acting.NOPE + calc.missing' })
    const msgs = validateAdventure(a).map((p) => p.message)
    expect(msgs.some((m) => /Calculation "Oops"/.test(m))).toBe(true)
  })
})
