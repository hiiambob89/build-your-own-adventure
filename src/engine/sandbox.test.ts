import { describe, expect, it } from 'vitest'
import type { TestParty } from '../schema'
import { applyAction } from './applyAction'
import { diffRuns, simulate, startTest } from './sandbox'
import { showcase } from './testkit'

const lowHp: TestParty = {
  id: 'p1',
  name: 'Two, battered',
  characterIds: ['brann', 'mira'],
  overrides: { brann: { hp: 3, items: { 'holy-relic': 1 } }, mira: { tags: [{ tagId: 'poisoned', value: 2 }] } },
  gameTags: [{ tagId: 'wolves-enraged' }],
  seed: 5,
}

describe('test lab', () => {
  it('applies a test party: filters characters, overrides HP/items/tags, sets world tags', () => {
    const run = startTest(showcase(), { party: lowHp })
    expect(Object.keys(run.characters)).toEqual(['brann', 'mira'])
    expect(run.groups[0].characterIds).toEqual(['brann', 'mira'])
    expect(run.characters.brann.hp!.current).toBe(3)
    expect(run.characters.brann.items).toEqual({ 'holy-relic': 1 })
    expect(run.characters.mira.tags).toEqual([{ tagId: 'poisoned', value: 2 }])
    expect(run.gameTags).toEqual([{ tagId: 'wolves-enraged' }])
  })

  it('starts inside an encounter and returns to the host scene afterwards', () => {
    const adv = showcase()
    let run = startTest(adv, { entryId: 'e-wolves', nodeId: 'forest-road', seed: 2 })
    expect(run.groups[0].nodeId).toBe('enc-wolves')
    expect(run.activeEncounter?.entryId).toBe('e-wolves')
    run = applyAction(adv, run, { type: 'takeChoice', choiceId: 'c-wolves-flee' }, 'dm')
    expect(run.groups[0].nodeId).toBe('forest-road')
  })

  it('diffRuns reports HP, tags, items and world changes', () => {
    const adv = showcase()
    const before = startTest(adv, { party: lowHp })
    let after = applyAction(adv, before, { type: 'takeChoice', choiceId: 'c-river' }, 'dm')
    after = applyAction(adv, after, { type: 'takeChoice', choiceId: 'c-river-back' }, 'dm')
    const d = diffRuns(adv, before, after)
    const mira = d.characters.find((c) => c.name === 'Mira')!
    expect(mira.changes.some((c) => /HP 10 → 8/.test(c))).toBe(true)
    expect(mira.changes.some((c) => /Poisoned/.test(c))).toBe(true)
  })

  it('simulates an encounter many times and summarizes outcomes', () => {
    const r = simulate(showcase(), { entryId: 'e-wolves', nodeId: 'forest-road', runs: 40, seed: 1 })
    expect(r.runs).toBe(40)
    expect(Object.values(r.endings).reduce((a, b) => a + b, 0)).toBe(40)
    expect(r.endings['Returned to: Forest road']).toBeGreaterThan(30)
    expect(r.characters.map((c) => c.name)).toEqual(['Brann', 'Mira', 'Osric'])
    expect(r.characters.some((c) => c.avgHpLost > 0)).toBe(true)
    expect(r.stuck).toBe(0)
  })

  it('simulates the whole adventure from the start with a party', () => {
    const r = simulate(showcase(), { party: lowHp, runs: 20, maxSteps: 80 })
    expect(Object.keys(r.endings).length).toBeGreaterThan(0)
  })
})
