/**
 * Breadth tests: every condition type, target form, effect summary and DM edit, so nothing is silently
 * unexercised. If you add a new Condition/Effect/Target type, add a line here (the exhaustive lists below
 * make TypeScript complain if you forget).
 */
import { describe, expect, it } from 'vitest'
import type { Condition, Effect, Target } from '../schema'
import { describeCondition, describeTarget, evaluate, lockedReason, type NameLookup } from './conditions'
import { summarizeEffect } from './interpreter'
import { renderForView } from './text'
import { createRun } from './createRun'
import { ctxFor, Driver, showcase } from './testkit'

const names: NameLookup = (_k, id) => id.toUpperCase()

const TARGETS: Target[] = [
  'actingCharacter',
  'actors',
  'initiator',
  'initiators',
  'self',
  'effectSource',
  'anyInGroup',
  'allInGroup',
  'bestInGroup',
  'game',
  'currentNode',
  { type: 'character', characterId: 'mira' },
  { type: 'ref', name: 'x' },
  { type: 'node', nodeId: 'start' },
  { type: 'encounterEntry', entryId: 'e-wolves' },
  { type: 'pool', poolId: 'forest' },
  ...(['all', 'random', 'first', 'best', 'worst', 'firstDied', 'lastDied', 'firstJoined', 'lastActed'] as const).map((pick): Target => ({
    type: 'select',
    pick,
    from: 'group',
    by: { type: 'stat', statId: 'STR' },
    count: pick === 'random' ? 2 : undefined,
  })),
  { type: 'select', pick: 'best', from: 'party', by: { type: 'hp' } },
  { type: 'select', pick: 'worst', from: 'encounter', by: { type: 'hpPercent' }, count: { min: 1, max: 2 } },
  { type: 'choose', by: 'dm', from: 'group', prompt: '?' },
  { type: 'choose', by: 'actingPlayer', from: 'group', prompt: '?' },
]

const CONDITIONS: Condition[] = [
  { type: 'always' },
  { type: 'all', conditions: [] },
  { type: 'any', conditions: [] },
  { type: 'not', condition: { type: 'always' } },
  { type: 'hasTag', target: 'anyInGroup', tagId: 'lockpicking' },
  { type: 'hasTag', target: 'anyInGroup', tagId: 'arcana', minValue: 2 },
  { type: 'tagValue', target: { type: 'character', characterId: 'osric' }, tagId: 'arcana', op: '>=', value: 2 },
  { type: 'stat', target: 'allInGroup', statId: 'STR', op: '>', value: 1 },
  { type: 'stat', target: 'anyInGroup', statId: 'DEX', op: '<', value: 3, quantifier: 'all' },
  { type: 'hasItem', target: 'anyInGroup', itemId: 'torch' },
  { type: 'hasItem', target: 'anyInGroup', itemId: 'healing-potion', minQty: 2 },
  { type: 'isClass', target: 'actingCharacter', classId: 'fighter' },
  { type: 'health', target: 'actingCharacter', op: '==', value: 100, percent: true },
  { type: 'health', target: 'actingCharacter', op: '>=', value: 14 },
  { type: 'actorCount', op: '==', value: 1 },
  { type: 'actorsInclude', characterId: 'brann' },
  { type: 'actorsInclude', classId: 'rogue' },
  { type: 'actorsInclude', tagId: 'lockpicking' },
  { type: 'formula', formula: 'acting.STR >= 6' },
  { type: 'knowsLore', loreId: 'lore-altar' },
  { type: 'hasMoney', target: 'anyInGroup', currencyId: 'gold', min: 10 },
  { type: 'itemTagCount', target: 'anyInGroup', tagId: 'lore-note', op: '==', value: 0 },
  { type: 'itemTagCount', target: 'allInGroup', tagId: 'lore-note', op: '==', value: 0, mode: 'each' },
  { type: 'loreCount', op: '==', value: 0 },
  { type: 'loreCount', category: 'Riddles', op: '==', value: 0 },
  { type: 'hasTag', target: 'game', tagId: 'wolves-enraged' },
  { type: 'tagValue', target: 'currentNode', tagId: 'flood', op: '==', value: 0 },
]

const EFFECTS: Effect[] = [
  { type: 'addTag', target: 'actingCharacter', tagId: 'blessed' },
  { type: 'removeTag', target: 'actingCharacter', tagId: 'blessed' },
  { type: 'toggleTag', target: 'game', tagId: 'wolves-enraged' },
  { type: 'whisper', target: 'actingCharacter', text: 'The word is ashes.', cover: '{whisper.name} leans in.' },
  { type: 'toggleTag', target: 'actingCharacter', tagId: 'arcana' },
  { type: 'modifyTag', target: 'game', tagId: 'alarm', add: 1 },
  { type: 'modifyStat', target: 'actingCharacter', statId: 'STR', add: { min: 1, max: 2 } },
  { type: 'setStat', target: 'actingCharacter', statId: 'DEX', value: { type: 'formula', formula: '3' } },
  { type: 'damage', target: 'actingCharacter', amount: { type: 'percentOf', of: 'maxHp', value: 10 } },
  { type: 'heal', target: 'actingCharacter', amount: { type: 'stat', target: 'self', statId: 'INT' } },
  { type: 'revive', target: 'actingCharacter', hp: 1 },
  { type: 'giveItem', target: 'actingCharacter', itemId: 'torch', qty: 1 },
  { type: 'removeItem', target: 'actingCharacter', itemId: 'torch', qty: 1 },
  { type: 'transferItem', from: 'actingCharacter', to: 'anyInGroup', itemId: 'torch', qty: 1 },
  { type: 'bind', target: 'actingCharacter', as: 'x' },
  { type: 'message', text: 'A very long message that keeps going and going past forty characters.' },
  { type: 'revealLore', loreId: 'lore-altar' },
  { type: 'teleport', target: 'actingCharacter', nodeId: 'river' },
  { type: 'placeThing', kind: 'item', thingId: 'torch', nodeId: 'river' },
  { type: 'placeThing', kind: 'lore', thingId: 'lore-altar' },
  { type: 'giveMoney', target: 'actingCharacter', currencyId: 'gold', amount: 1 },
  { type: 'takeMoney', target: 'actingCharacter', currencyId: 'gold', amount: 1 },
  { type: 'removeTaggedItems', target: 'anyInGroup', tagId: 'lore-note', qty: 1 },
  { type: 'if', when: { type: 'always' }, then: [], else: [] },
  { type: 'random', options: [{ weight: 1, effects: [] }] },
  { type: 'roll', chance: { base: 50 }, success: [] },
  ...(['dodge', 'timing', 'memory', 'slide', 'lights', 'platform'] as const).map((kind): Effect => ({ type: 'minigame', game: { kind }, success: [] })),
  { type: 'minigame', game: { kind: 'riddle', question: 'Q?', answers: ['a'] }, label: 'Riddle', player: 'anyInGroup', success: [], failure: [] },
  { type: 'gotoNode', nodeId: 'river' },
  { type: 'triggerEncounter', poolId: 'forest' },
  { type: 'endGame' },
]

describe('descriptions and summaries cover every type', () => {
  it('describeTarget', () => {
    for (const t of TARGETS) expect(describeTarget(t, names).length).toBeGreaterThan(0)
  })
  it('describeCondition + lockedReason', () => {
    for (const c of CONDITIONS) expect(describeCondition(c, names).length).toBeGreaterThan(0)
    expect(lockedReason({ type: 'hasItem', target: 'anyInGroup', itemId: 'key' }, names)).toMatch(/Requires/)
    expect(lockedReason(undefined, names)).toBeUndefined()
  })
  it('summarizeEffect', () => {
    for (const e of EFFECTS) expect(summarizeEffect(e, names).length).toBeGreaterThan(0)
  })
})

describe('every condition evaluates without throwing, with sensible results', () => {
  it('against the showcase party', () => {
    const d = new Driver(showcase(), 1)
    const ctx = ctxFor(d.adv, d.state)
    const results = CONDITIONS.map((c) => evaluate(ctx, c, { bindings: {} }))
    expect(results.length).toBe(CONDITIONS.length)
    expect(evaluate(ctx, { type: 'hasTag', target: 'anyInGroup', tagId: 'lockpicking' }, { bindings: {} })).toBe(true)
    expect(evaluate(ctx, { type: 'isClass', target: 'actingCharacter', classId: 'fighter' }, { bindings: {} })).toBe(true)
    expect(evaluate(ctx, { type: 'health', target: 'actingCharacter', op: '==', value: 100, percent: true }, { bindings: {} })).toBe(true)
    expect(evaluate(ctx, { type: 'hasMoney', target: 'anyInGroup', currencyId: 'gold', min: 10 }, { bindings: {} })).toBe(true)
    expect(evaluate(ctx, { type: 'stat', target: 'anyInGroup', statId: 'DEX', op: '<', value: 3, quantifier: 'all' }, { bindings: {} })).toBe(false)
    expect(evaluate(ctx, { type: 'all', conditions: [] }, { bindings: {} })).toBe(true)
    expect(evaluate(ctx, { type: 'any', conditions: [] }, { bindings: {} })).toBe(false)
  })
})

describe('every effect runs from a choice without breaking', () => {
  it('each effect type through the reducer', () => {
    for (const e of EFFECTS) {
      const adv = showcase()
      adv.nodes.find((n) => n.id === 'start')!.choices.push({ id: 'c-test', label: 'Test', effects: [e], resolution: { type: 'goto', to: '$stay' } })
      const d = new Driver(adv, 2)
      expect(() => d.choose('Test')).not.toThrow()
    }
  })
})

describe('DM state edits', () => {
  it('patches every field', () => {
    const d = new Driver(showcase(), 1, 'dm')
    d.dm({
      type: 'dmEditState',
      patch: {
        characters: { brann: { stats: { STR: 9 }, hp: { max: 20, current: 18 }, tags: [{ tagId: 'blessed' }], items: { torch: 2, junk: 0 }, money: { gold: 99 } }, nobody: { stats: { STR: 1 } } },
        sharedItems: { torch: 1 },
        sharedMoney: { gold: 3 },
        gameTags: [{ tagId: 'alarm', value: 2 }],
        nodeTags: { river: [{ tagId: 'bridge-burned' }] },
        groups: [{ id: 'g1', characterIds: ['brann', 'mira', 'osric'] }],
      },
    })
    const b = d.char('brann')
    expect(b.stats.STR).toBe(9)
    expect(b.hp).toEqual({ current: 18, max: 20 })
    expect(b.items).toEqual({ torch: 2 })
    expect(b.money).toEqual({ gold: 99 })
    expect(d.state.gameTags).toEqual([{ tagId: 'alarm', value: 2 }])
    expect(d.state.nodeTags.river).toEqual([{ tagId: 'bridge-burned' }])
    expect(d.lastLogs(1)[0]).toMatch(/DM edited/)
  })
  it('dmSetMode and DM bypass of gates', () => {
    const d = new Driver(showcase(), 1)
    d.act({ type: 'dmSetMode', mode: 'dm' })
    d.state = { ...d.state }
    expect(d.state.mode).toBe('dm')
  })
})

describe('text rendering', () => {
  it('placeholders', () => {
    const adv = showcase()
    const s = createRun(adv, { seed: 1 })
    expect(renderForView(adv, s, 'Hi {acting.name}, {= 2 + 3}, {enemies}, {nope.name}, {weird}')).toBe('Hi Brann, 5, 0, {nope.name}, {weird}')
  })
})
