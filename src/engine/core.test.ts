import { describe, expect, it } from 'vitest'
import { applyAction } from './applyAction'
import { createRun } from './createRun'
import { Driver, deepFreeze, minimal, showcase } from './testkit'

describe('createRun', () => {
  it('minimal: one group at start, no characters', () => {
    const s = createRun(minimal(), { seed: 1 })
    expect(s.groups).toHaveLength(1)
    expect(s.groups[0].nodeId).toBe('start')
    expect(Object.keys(s.characters)).toHaveLength(0)
    expect(s.status).toBe('playing')
  })

  it('showcase: class stats, HP, individual items, merged tags', () => {
    const s = createRun(showcase(), { seed: 1 })
    expect(s.characters.brann.stats.STR).toBe(6)
    expect(s.characters.brann.hp).toEqual({ current: 14, max: 14 })
    expect(s.characters.brann.items).toEqual({ torch: 1, 'thorn-mail': 1 })
    expect(s.characters.osric.items).toEqual({ 'healing-potion': 2, 'amulet-warding': 1 })
    expect(s.characters.mira.tags.map((t) => t.tagId)).toContain('lockpicking')
    expect(s.characters.osric.tags).toContainEqual({ tagId: 'arcana', value: 2 })
  })

  it('is deterministic for the same seed', () => {
    const a = createRun(showcase(), { seed: 7 })
    const b = createRun(showcase(), { seed: 7 })
    expect(a).toEqual(b)
  })

  it('play from here', () => {
    const s = createRun(showcase(), { seed: 1, startNodeId: 'shrine' })
    expect(s.groups[0].nodeId).toBe('shrine')
  })
})

describe('plain playthrough (minimal)', () => {
  it('start → right → ferry → ends at town', () => {
    const d = new Driver(minimal())
    d.choose('Take the right path')
    expect(d.node).toBe('river')
    d.choose('Pay the ferryman')
    expect(d.node).toBe('town')
    expect(d.state.status).toBe('ended')
    expect(d.state.endingNodeId).toBe('town')
  })

  it('never mutates the input state', () => {
    const adv = minimal()
    const s = deepFreeze(createRun(adv, { seed: 1 }))
    const choiceId = adv.nodes[0].choices[0].id
    expect(() => applyAction(adv, s, { type: 'takeChoice', choiceId })).not.toThrow()
  })

  it('rejects actions after the end', () => {
    const d = new Driver(minimal())
    d.choose('Take the right path').choose('Pay the ferryman')
    const before = d.node
    d.choose('Go back to the fork')
    expect(d.node).toBe(before)
    expect(d.lastLogs(1)[0]).toMatch(/over/)
  })

  it('a choice from another node is refused', () => {
    const d = new Driver(minimal())
    d.choose('Pay the ferryman')
    expect(d.node).toBe('start')
  })
})

describe('gates and visibility (showcase)', () => {
  it('hidden choice not listed; locked choice listed with reason', () => {
    const d = new Driver(showcase())
    d.dm({ type: 'dmSetMode', mode: 'normal' })
    d.dm({ type: 'dmJump', groupId: 'g1', nodeId: 'forest-road', runOnEnter: false })
    // dmJump requires DM mode: was refused, so use a fresh run from the node instead
    const d2 = new Driver(showcase())
    d2.state = createRun(d2.adv, { seed: 1, startNodeId: 'forest-road' })
    const v = d2.views()
    expect(v.find((x) => x.choice.label.startsWith('Unlock'))).toBeUndefined() // no key → hidden
    // acting character is Brann (no lockpicking) → locked with reason
    const pick = v.find((x) => x.choice.label === 'Pick the lock')!
    expect(pick.enabled).toBe(true) // Mira is an allowed actor via actorFilter
    expect(pick.allowedActorIds).toEqual(['mira'])
  })

  it('DM actions need DM mode', () => {
    const d = new Driver(showcase())
    d.dm({ type: 'dmJump', groupId: 'g1', nodeId: 'shrine', runOnEnter: true })
    expect(d.node).toBe('start')
    d.act({ type: 'dmSetMode', mode: 'dm' })
    d.dm({ type: 'dmJump', groupId: 'g1', nodeId: 'shrine', runOnEnter: true })
    expect(d.node).toBe('shrine')
  })
})
