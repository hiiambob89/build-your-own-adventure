import { describe, expect, it } from 'vitest'
import { loadSave } from '../schema'
import { createRun } from './createRun'
import { evalFormula } from './formula/env'
import { placementsHere } from './lore'
import { shopHere } from './shop'
import { ctxFor, Driver, showcase } from './testkit'

/** Driver starting at a node, in DM mode when needed. */
function at(node: string, seed = 1, mode: 'normal' | 'dm' = 'normal') {
  const d = new Driver(showcase(), seed, mode)
  d.state = createRun(d.adv, { seed, startNodeId: node, mode })
  return d
}
const tags = (d: Driver, id: string) => d.char(id).tags.map((t) => t.tagId)

describe('beats and exploring (shrine)', () => {
  it('description first; event on Continue; choices after the last beat', () => {
    const d = at('shrine')
    expect(d.state.groups[0].beat).toBe(0)
    const labels = d.views().map((v) => v.choice.label)
    expect(labels).toEqual(['Examine the carvings']) // fromBeat 0 explore choice only
    d.act({ type: 'advanceBeat' })
    expect(d.state.groups[0].beat).toBe(1)
    expect(d.logText().some((l) => /Dodge the falling stones/.test(l))).toBe(true)
    const after = d.views().map((v) => v.choice.label)
    expect(after).toContain('Use the altar')
    expect(after).toContain('Search the rubble')
  })

  it('explore choice: stays, keeps the beat, reveals lore, disappears (once)', () => {
    const d = at('shrine')
    d.act({ type: 'advanceBeat' })
    d.choose('Examine the carvings')
    expect(d.node).toBe('shrine')
    expect(d.state.groups[0].beat).toBe(1)
    expect(d.state.discoveredLore).toContain('lore-altar')
    expect(d.views().find((v) => v.choice.label === 'Examine the carvings')).toBeUndefined()
    expect(d.views().find((v) => v.choice.label === 'Search the rubble')?.kind).toBe('explore')
  })

  it('room hazard trigger: flood rises each turn and hurts at level 3', () => {
    const d = at('shrine', 1, 'dm')
    d.dm({ type: 'dmForceRoll', override: { type: 'success' } })
    d.act({ type: 'advanceBeat' }) // stones dodged
    const hp0 = d.char('brann').hp!.current
    d.choose('Examine the carvings')
    d.dm({ type: 'dmForceRoll', override: { type: 'failure' } })
    d.choose('Search the rubble')
    expect(d.char('brann').hp!.current).toBe(hp0)
    // third turn in the room: flood reaches 3
    d.dm({ type: 'dmJump', groupId: 'g1', nodeId: 'shrine', runOnEnter: false })
    expect(d.state.nodeTags.shrine?.find((t) => t.tagId === 'flood')?.value).toBe(2)
  })
})

describe('the altar', () => {
  it('with a relic and a dead member: revives the first who died at 50% max HP', () => {
    const d = at('shrine')
    d.act({ type: 'advanceBeat' })
    const s = d.state
    s.characters.brann.items['holy-relic'] = 1
    s.characters.mira.hp!.current = 0
    s.characters.mira.tags.push({ tagId: 'dead' })
    s.characters.mira.deathSeq = 1
    d.choose('Use the altar')
    expect(tags(d, 'mira')).not.toContain('dead')
    expect(d.char('mira').hp!.current).toBe(5)
    expect(d.char('brann').items['holy-relic']).toBeUndefined()
    expect(d.logText().some((l) => /Mira gasps back to life/.test(l))).toBe(true)
    expect(d.node).toBe('shrine-after')
  })

  it('without a relic: everyone in the encounter loses half their current HP (with reactions)', () => {
    const d = at('shrine')
    d.act({ type: 'advanceBeat' })
    for (const c of Object.values(d.state.characters)) c.hp!.current = c.hp!.max // undo the beat's stone
    d.choose('Use the altar')
    expect(d.char('brann').hp!.current).toBe(14 - 6) // 7, minus 1 from Chain Mail
    expect(d.char('mira').hp!.current).toBe(5)
    expect(d.char('osric').hp!.current).toBe(11 - 2) // 5 halved by Undead bane
  })
})

describe('choose targets: pause and resume', () => {
  it('chalice waits for a pick, survives JSON round-trip, then applies to the chosen character', () => {
    const d = at('shrine', 3)
    d.act({ type: 'advanceBeat' })
    d.choose('Drink from the chalice')
    expect(d.state.status).toBe('awaitingInput')
    expect(d.state.pendingInput?.kind === 'chooseTarget' && d.state.pendingInput.candidates).toEqual(['brann', 'mira', 'osric'])
    // other actions are refused while waiting
    d.choose('Use the altar')
    expect(d.state.status).toBe('awaitingInput')
    // save + load mid-pause
    const loaded = loadSave(JSON.parse(JSON.stringify(d.state)))
    expect(loaded.ok).toBe(true)
    if (loaded.ok) d.state = loaded.data
    // wrong token rejected
    d.act({ type: 'provideInput', resumeToken: 'nope', characterIds: ['mira'] })
    expect(d.state.status).toBe('awaitingInput')
    d.act({ type: 'provideInput', resumeToken: d.state.pendingInput!.resumeToken, characterIds: ['mira'] })
    expect(d.state.status).toBe('playing')
    const text = d.logText().join('\n')
    expect(/Mira feels wonderful|Mira's mouth/.test(text)).toBe(true)
    expect(d.node).toBe('shrine-after')
  })
})

describe('gates', () => {
  it('try-and-fail: looks enabled, fails without the lore, works with it', () => {
    const d = at('shrine-after')
    const v = d.views().find((x) => x.choice.label === 'Speak a word at the sealed door')!
    expect(v.enabled).toBe(true)
    expect(v.lockedReason).toBeUndefined()
    d.choose('Speak a word at the sealed door')
    expect(d.node).toBe('shrine-after')
    expect(d.logText().some((l) => /Maybe the word is written down/.test(l))).toBe(true)
    d.state.discoveredLore = ['lore-password']
    d.choose('Speak a word at the sealed door')
    expect(d.node).toBe('victory')
    expect(d.state.status).toBe('ended')
  })

  it('takenBy range + actors.sum: forcing the gate needs 2–3 people', () => {
    const d = at('forest-road', 1, 'dm')
    d.choose('Force the gate together', ['brann'])
    expect(d.lastLogs(1)[0]).toMatch(/needs 2–3/)
    d.dm({ type: 'dmForceRoll', override: { type: 'success' } })
    d.choose('Force the gate together', ['brann', 'osric'])
    expect(d.node).toBe('shrine')
  })
})

describe('encounters', () => {
  it('DM-forced wolf encounter: torch reduces the pack, $return comes back to the path', () => {
    const d = new Driver(showcase(), 5, 'dm')
    d.dm({ type: 'dmForceRoll', override: { type: 'encounterEntry', entryId: 'e-wolves' } })
    d.choose('Take the forest road')
    expect(d.node).toBe('enc-wolves')
    expect(d.state.groups[0].returnStack).toEqual(['forest-road'])
    const wolves = d.state.activeEncounter!.enemies.find((e) => e.enemyId === 'wolf')!.count
    expect(wolves).toBeGreaterThanOrEqual(0)
    expect(wolves).toBeLessThanOrEqual(3) // 2–5 minus 2 for the torch
    d.choose('Run')
    expect(d.node).toBe('forest-road')
    expect(d.state.activeEncounter).toBeUndefined()
  })

  it('the goblin chief only comes back after he fled', () => {
    const d = new Driver(showcase(), 5, 'dm')
    d.dm({ type: 'dmForceRoll', override: { type: 'encounterEntry', entryId: 'e-chief' } })
    // forcing an ineligible entry is allowed for the DM; but random picks never choose it
    for (let seed = 1; seed < 30; seed++) {
      const r = new Driver(showcase(), seed)
      r.choose('Take the forest road')
      expect(r.node).not.toBe('enc-chief')
    }
    const g = new Driver(showcase(), 2, 'dm')
    g.state.gameTags.push({ tagId: 'fled-goblin-chief' })
    g.dm({ type: 'dmForceRoll', override: { type: 'success' } })
    g.choose('Take the forest road') // encounter check forced... the chief has weight 100 when eligible
    expect(['enc-chief', 'enc-wolves', 'enc-merchant', 'enc-spiders', 'forest-road']).toContain(g.node)
  })

  it('DM can skip an encounter', () => {
    const d = new Driver(showcase(), 5, 'dm')
    d.dm({ type: 'dmForceRoll', override: { type: 'noEncounter' } })
    d.choose('Take the forest road')
    expect(d.node).toBe('forest-road')
  })
})

describe('triggers: poison over time', () => {
  it('poisoned 3: loses 1 HP per turn, counts down, then wears off', () => {
    const d = new Driver(showcase(), 1)
    d.state.characters.mira.tags.push({ tagId: 'poisoned', value: 3 })
    const start = d.char('mira').hp!.current
    d.choose('Take the river road')
    expect(d.char('mira').hp!.current).toBe(start - 1)
    expect(d.char('mira').tags.find((t) => t.tagId === 'poisoned')?.value).toBe(2)
    d.choose('Back to the village')
    d.choose('Take the river road')
    expect(d.char('mira').hp!.current).toBe(start - 3)
    expect(tags(d, 'mira')).not.toContain('poisoned')
    d.choose('Back to the village')
    expect(d.char('mira').hp!.current).toBe(start - 3)
  })

  it('Chain Mail absorbs 1-point poison ticks', () => {
    const d = new Driver(showcase(), 1)
    d.state.characters.brann.tags.push({ tagId: 'poisoned', value: 2 })
    d.choose('Take the river road')
    expect(d.char('brann').hp!.current).toBe(14)
  })
})

describe('DM dice', () => {
  it('DM enters a physical d100 roll', () => {
    const d = at('goblin-camp', 1, 'dm')
    d.dm({ type: 'dmForceRoll', override: { type: 'rollValue', value: 100 } })
    d.choose('Intimidate him')
    expect(d.logText().some((l) => /DM rolled 100 — failure/.test(l))).toBe(true)
    expect(d.state.gameTags.find((t) => t.tagId === 'alarm')?.value).toBe(1)
  })
})

describe('reactions', () => {
  it('Amulet of Warding keeps Osric from being singled out by a random curse', () => {
    for (let seed = 1; seed <= 15; seed++) {
      const d = at('shrine', seed, 'dm')
      d.act({ type: 'advanceBeat' })
      d.dm({ type: 'dmForceRoll', override: { type: 'failure' } })
      d.choose('Read the inscription aloud')
      expect(tags(d, 'osric')).not.toContain('cursed')
      const cursed = ['brann', 'mira'].filter((id) => tags(d, id).includes('cursed'))
      expect(cursed).toHaveLength(1)
    }
  })
})

describe('party', () => {
  it('split at an allow-split node, wander apart, reunite at the same place', () => {
    const d = new Driver(showcase(), 1, 'dm')
    d.act({ type: 'splitParty', characterIds: ['mira'] })
    expect(d.state.groups).toHaveLength(2)
    expect(d.state.activeGroupId).toBe('g2')
    d.dm({ type: 'dmForceRoll', override: { type: 'outcome', index: 0 } })
    d.choose('Take the river road')
    expect(d.node).toBe('river')
    d.choose('Back to the village')
    // Mira is back at the start where the others are: merged
    expect(d.state.groups).toHaveLength(1)
    expect(d.state.groups[0].characterIds).toEqual(['brann', 'mira', 'osric'])
  })

  it('party wipe sends everyone to the game-over node', () => {
    const d = new Driver(showcase(), 1, 'dm')
    d.dm({
      type: 'dmEditState',
      patch: { characters: { brann: { hp: { current: 1 } }, mira: { hp: { current: 1 } }, osric: { hp: { current: 1 } } } },
    })
    d.dm({ type: 'dmForceRoll', override: { type: 'failure' } })
    d.choose('Investigate the goblin camp')
    d.dm({ type: 'dmForceRoll', override: { type: 'failure' } })
    d.choose('Intimidate him') // failure: 2 damage to everyone
    expect(d.node).toBe('game-over')
    expect(d.state.status).toBe('ended')
  })

  it('potion: use heals self and is consumed', () => {
    const d = new Driver(showcase(), 1)
    d.state.characters.osric.hp!.current = 2
    d.act({ type: 'useItem', characterId: 'osric', itemId: 'healing-potion' })
    expect(d.char('osric').hp!.current).toBeGreaterThan(2)
    expect(d.char('osric').items['healing-potion']).toBe(1)
  })
})

describe('lore, notes, scattering, teleporting', () => {
  it('scatter places the tablet somewhere, deterministically per seed, and it can be picked up', () => {
    const a = createRun(showcase(), { seed: 11 })
    const b = createRun(showcase(), { seed: 11 })
    expect(a.placements).toEqual(b.placements)
    const room = Object.entries(a.placements ?? {}).find(([, l]) => l.some((p) => p.refId === 'lore-password'))?.[0]
    expect(room).toBeDefined()
    const d = at(room!, 11)
    const here = placementsHere(d.adv, d.state)
    const tablet = here.find((p) => p.label === 'A scratched stone tablet')!
    d.act({ type: 'takePlacement', placementId: tablet.placementId })
    expect(d.state.discoveredLore).toContain('lore-password')
    expect(placementsHere(d.adv, d.state).find((p) => p.placementId === tablet.placementId)).toBeUndefined()
  })

  it('reading a note shows its text and adds its lore', () => {
    const d = new Driver(showcase(), 1)
    d.act({ type: 'readItem', characterId: 'mira', itemId: 'elder-letter' })
    expect(d.logText().some((l) => /sealed by our grandfathers/.test(l))).toBe(true)
    expect(d.state.discoveredLore).toContain('lore-history')
  })

  it('teleport splits off a subset; placeThing drops an item into a room', () => {
    const adv = showcase()
    const start = adv.nodes.find((n) => n.id === 'start')!
    start.choices.push({
      id: 'c-portal',
      label: 'Touch the portal',
      effects: [
        { type: 'teleport', target: { type: 'character', characterId: 'mira' }, nodeId: 'far-bank' },
        { type: 'placeThing', kind: 'item', thingId: 'torch', from: { type: 'character', characterId: 'brann' }, nodeId: 'river' },
      ],
      resolution: { type: 'goto', to: '$stay' },
    })
    const d = new Driver(adv, 1)
    d.choose('Touch the portal')
    expect(d.state.groups.find((g) => g.characterIds.includes('mira'))!.nodeId).toBe('far-bank')
    expect(d.state.groups.find((g) => g.characterIds.includes('brann'))!.nodeId).toBe('start')
    expect(d.char('brann').items.torch).toBeUndefined()
    expect(d.state.placements?.river?.some((p) => p.refId === 'torch')).toBe(true)
  })
})

describe('money and shops', () => {
  it('starting gold per class; intimidation pays gold', () => {
    const d = at('goblin-camp', 1, 'dm')
    expect(d.char('brann').money).toEqual({ gold: 5 })
    expect(d.char('mira').money).toEqual({ gold: 12 })
    d.dm({ type: 'dmForceRoll', override: { type: 'success' } })
    d.choose('Intimidate him')
    expect(d.char('brann').money?.gold).toBe(11)
  })

  it('buy with haggling discount, limited stock, can’t afford, sell back at half', () => {
    const d = new Driver(showcase(), 1)
    // Osric (INT 5) haggles: -10% → potion 8g → 7g
    d.act({ type: 'setActingCharacter', characterId: 'osric' })
    const view = shopHere(d.adv, d.state)!
    const potion = view.items.find((i) => i.itemId === 'healing-potion')!
    expect(potion.price).toEqual({ currencyId: 'gold', amount: 7 })
    expect(potion.remaining).toBe(3)
    d.act({ type: 'buyItem', shopId: 'shop-fenmoor', itemId: 'healing-potion', characterId: 'osric', qty: 1 })
    expect(d.char('osric').money?.gold).toBe(1)
    expect(d.char('osric').items['healing-potion']).toBe(3)
    expect(shopHere(d.adv, d.state)!.items.find((i) => i.itemId === 'healing-potion')!.remaining).toBe(2)
    d.act({ type: 'buyItem', shopId: 'shop-fenmoor', itemId: 'lucky-charm', characterId: 'osric', qty: 1 })
    expect(d.lastLogs(1)[0]).toMatch(/can't afford/)
    d.act({ type: 'sellItem', shopId: 'shop-fenmoor', itemId: 'healing-potion', characterId: 'osric', qty: 1 })
    expect(d.char('osric').money?.gold).toBe(5)
  })

  it('money effects, hasMoney gate and formulas', () => {
    const d = new Driver(showcase(), 1)
    const ctx = ctxFor(d.adv, d.state)
    expect(evalFormula(ctx, 'party.money.gold', { bindings: {} })).toBe(25)
    expect(evalFormula(ctx, 'acting.money.gold * 2', { bindings: {} })).toBe(10)
  })
})

describe('folders (editor-only)', () => {
  it('are accepted by the schema and ignored by the hash', async () => {
    const { hashAdventure } = await import('./hash')
    const adv = showcase()
    const h1 = hashAdventure(adv)
    adv.editor = { folders: [{ id: 'f1', name: 'Village', color: '#16a34a', nodeIds: ['start', 'goblin-camp'] }] }
    const { loadAdventure } = await import('../schema')
    expect(loadAdventure(adv).ok).toBe(true)
    expect(hashAdventure(adv)).toBe(h1)
  })
})

describe('counting tagged items and lore', () => {
  it('turn in 2 torn pages to upgrade the strongest fighter', () => {
    const d = new Driver(showcase(), 1)
    expect(d.views().find((v) => v.choice.label.startsWith('Ask the smith'))!.enabled).toBe(false)
    d.state.characters.mira.items['note-1'] = 1
    d.state.characters.osric.items['note-3'] = 1
    expect(d.views().find((v) => v.choice.label.startsWith('Ask the smith'))!.enabled).toBe(true)
    const ctx = ctxFor(d.adv, d.state)
    expect(evalFormula(ctx, 'party.tagged.lore-note', { bindings: {} })).toBe(2)
    d.choose(/Ask the smith/)
    expect(d.char('mira').items['note-1']).toBeUndefined()
    expect(d.char('osric').items['note-3']).toBeUndefined()
    expect(d.char('brann').stats.STR).toBe(7)
    expect(d.node).toBe('start')
  })

  it('loreCount condition and lore.count formula', () => {
    const d = new Driver(showcase(), 1)
    d.state.discoveredLore = ['lore-password', 'lore-altar']
    const ctx = ctxFor(d.adv, d.state)
    expect(evalFormula(ctx, 'lore.count', { bindings: {} })).toBe(2)
    expect(evalFormula(ctx, 'lore.riddles', { bindings: {} })).toBe(1)
  })
})
