/** DM-06: automatic target picks become a DM confirm prompt when the run flag is on. */
import { describe, expect, it } from 'vitest'
import type { Effect, RunState } from '../schema'
import { applyAction } from './applyAction'
import { runToRest } from './applyAction'
import { indexAdventure, type EngineContext } from './context'
import { createRun } from './createRun'
import { createRng } from './rng'
import { showcase as loadShowcase } from './testkit'

const showcase = loadShowcase()

function runEffects(state: RunState, effects: Effect[]) {
  const s = structuredClone(state)
  const ctx: EngineContext = { idx: indexAdventure(showcase), state: s, rng: createRng(s.rng.state), actor: 'dm', actionType: 'test' }
  s.execStack.push({ effects, index: 0, bindings: {}, context: { reactionDepth: 0, label: 'T', selfId: s.currentActorIds[0], sourceIds: s.currentActorIds } })
  runToRest(ctx)
  s.rng.state = ctx.rng.getState()
  return s
}
const hit: Effect = { type: 'damage', target: { type: 'select', pick: 'best', from: 'party', by: { type: 'stat', statId: 'STR' } }, amount: 3 }

describe('DM confirm targets', () => {
  it('off: applies directly', () => {
    const s = runEffects(createRun(showcase, { seed: 1, mode: 'dm' }), [hit])
    expect(s.pendingInput).toBeUndefined()
  })
  it('on: pauses with the engine pick preselected; the DM can change it', () => {
    let s = applyAction(showcase, createRun(showcase, { seed: 1, mode: 'dm' }), { type: 'dmSetConfirmTargets', on: true }, 'dm')
    expect(s.dmConfirmTargets).toBe(true)
    s = runEffects(s, [hit])
    const p = s.pendingInput!
    if (p.kind !== 'chooseTarget') throw new Error('expected a target prompt')
    expect(p.by).toBe('dm')
    expect(p.preselected).toHaveLength(1)
    const other = p.candidates.find((id) => id !== p.preselected![0])!
    const hpBefore = s.characters[other].hp!.current
    const pickedHp = s.characters[p.preselected![0]].hp!.current
    s = applyAction(showcase, s, { type: 'provideInput', resumeToken: p.resumeToken, characterIds: [other] }, 'dm')
    expect(s.pendingInput).toBeUndefined()
    expect(s.characters[other].hp!.current).toBeLessThan(hpBefore)
    expect(s.characters[p.preselected![0]].hp!.current).toBe(pickedHp)
  })
  it('only in DM mode', () => {
    let s = createRun(showcase, { seed: 1, mode: 'normal' })
    s = { ...s, dmConfirmTargets: true }
    expect(runEffects(s, [hit]).pendingInput).toBeUndefined()
  })
})
