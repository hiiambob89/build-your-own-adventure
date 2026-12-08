/** The Funhouse sample: every mini-game booth plus an Undertale-style boss. */
import { describe, expect, it } from 'vitest'
import funhouse from '../templates/samples/funhouse.adventure.json'
import { validateAdventure } from './validate'
import { Driver, load } from './testkit'

describe('Funhouse sample', () => {
  it('validates cleanly', () => {
    const a = load(funhouse)
    const issues = validateAdventure(a).filter((i) => i.severity === 'error')
    expect(issues).toEqual([])
  })
  it('booths pause for a mini-game, award tickets, and 3 tickets open the Big Top; sparing the Ringmaster ends happily', () => {
    const d = new Driver(load(funhouse), 3)
    for (const k of ['timing', 'memory', 'riddle']) {
      d.choose(new RegExp(k === 'timing' ? 'Strongman' : k === 'memory' ? 'Fortune' : 'Sphinx'))
      const p = d.state.pendingInput
      if (p?.kind !== 'minigame') throw new Error(k + ' ' + d.state.groups[0].nodeId + ' ' + d.lastLogs(4).join(' | '))
      expect(p.game.kind).toBe(k)
      d.act({ type: 'minigameResult', resumeToken: p.resumeToken, success: true, score: 1 })
      d.act({ type: 'takeChoice', choiceId: `c-${k}-back` })
    }
    expect(d.state.sharedMoney?.tickets).toBe(3)
    d.choose('Enter the Big Top')
    expect(d.state.combat).toBeDefined()
    const enemy = d.state.combat!.enemyIds[0]
    for (let i = 0; i < 10 && d.state.combat; i++) {
      const p = d.state.pendingInput
      if (p?.kind === 'minigame') {
        d.act({ type: 'minigameResult', resumeToken: p.resumeToken, success: true, score: 0 })
        continue
      }
      const ready = (d.state.combat.mercy?.[enemy] ?? 0) >= 100
      for (const h of d.state.combat.heroIds.filter((h) => !d.state.combat!.acted.includes(h))) {
        if (!d.state.combat) break
        d.act({ type: 'combatAct', actorId: h, act: ready ? 'spare' : 'act', actId: 'applaud', targetIds: [enemy] })
      }
    }
    expect(d.state.combat).toBeUndefined()
    expect(d.state.groups[0].nodeId).toBe('end-pacifist')
    expect(d.state.status).toBe('ended')
  })
})

describe('visits and turns', () => {
  it('count scene entries and choices taken, usable in formulas', async () => {
    const { evaluateFormula } = await import('./formula')
    const { makeEnv } = await import('./formula/env')
    const { ctxFor } = await import('./testkit')
    const d = new Driver(load(funhouse), 3)
    d.choose(/Strongman/)
    const p = d.state.pendingInput
    if (p?.kind !== 'minigame') throw new Error()
    d.act({ type: 'minigameResult', resumeToken: p.resumeToken, success: false, score: 0 })
    d.act({ type: 'takeChoice', choiceId: 'c-timing-back' })
    expect(d.state.visits?.start).toBe(2)
    expect(d.state.visits?.['booth-timing']).toBe(1)
    expect(d.state.turns).toBe(2)
    const ctx = ctxFor(d.adv, d.state)
    expect(evaluateFormula('visits.start == 2 and turns == 2', makeEnv(ctx, { bindings: {} }))).toBe(1)
  })
})
