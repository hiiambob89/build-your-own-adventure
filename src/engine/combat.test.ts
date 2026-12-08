/** Round-based combat (engine/combat.ts). */
import { describe, expect, it } from 'vitest'
import type { Adventure, CombatSpec } from '../schema'
import { getChoiceViews } from './choices'
import { abilitiesOf, basicAttack, hitChance } from './combat'
import { Driver, ctxFor, showcase } from './testkit'

function fixture(opts: { spec?: Partial<CombatSpec>; wolves?: number; settings?: Adventure['settings']['combat'] } = {}): Adventure {
  const a = showcase()
  a.abilities = [
    { id: 'heal', name: 'Heal', target: 'ally', effects: [{ type: 'heal', target: { type: 'ref', name: 'target' }, amount: 3 }], usesPerCombat: 1 },
    { id: 'firebolt', name: 'Firebolt', target: 'allEnemies', roll: 'none', damage: 2 },
    { id: 'venom', name: 'Venom', target: 'enemy', roll: 'none', effects: [{ type: 'addTag', target: { type: 'ref', name: 'target' }, tagId: 'poisoned', value: 2 }] },
  ]
  a.classes.find((c) => c.id === 'cleric')!.abilities = ['heal']
  a.classes.find((c) => c.id === 'fighter')!.abilities = ['firebolt', 'venom']
  a.items.push({ id: 'axe', name: 'Axe', tags: [], damage: 4 })
  a.settings.combat = opts.settings
  a.pools[0].entries.push({
    id: 'brawl',
    name: 'Brawl',
    weight: 0,
    node: { id: 'brawl-node', type: 'encounter', title: 'Brawl', text: 'Wolves!', position: { x: 0, y: 0 }, tags: [], choices: [] },
    enemies: [{ enemyId: 'wolf', count: opts.wolves ?? 2 }],
    resolution: 'combat',
    combat: { victory: { to: '$return', text: 'The wolves are gone.' }, ...opts.spec },
  })
  return a
}

function intoFight(adv: Adventure, seed = 1) {
  const d = new Driver(adv, seed, 'dm')
  d.dm({ type: 'dmForceRoll', override: { type: 'encounterEntry', entryId: 'brawl' } })
  d.choose('Take the forest road')
  return d
}
const heroes = (d: Driver) => d.state.combat!.heroIds.filter((id) => !d.state.characters[id].tags.some((t) => t.tagId === 'dead'))
const enemies = (d: Driver) => d.state.combat?.enemyIds ?? []

describe('combat', () => {
  it('starts a fight: enemies spawn as combatants, scene choices are replaced, the party list ignores them', () => {
    const d = intoFight(fixture())
    expect(d.state.combat).toMatchObject({ round: 1, phase: 'heroes' })
    expect(enemies(d)).toEqual(['wolf#1', 'wolf#2'])
    expect(d.state.characters['wolf#1']).toMatchObject({ name: 'Wolf 1', hp: { current: 5, max: 5 }, enemy: { enemyId: 'wolf' } })
    expect(getChoiceViews(d.adv, d.state)).toEqual([])
  })

  it('attack: forced hit damages the target; misses are logged', () => {
    const d = intoFight(fixture())
    d.dm({ type: 'dmForceRoll', override: { type: 'success' } })
    d.act({ type: 'combatAct', actorId: 'brann', act: 'attack', targetIds: ['wolf#1'] })
    expect(d.state.characters['wolf#1'].hp!.current).toBeLessThan(5)
    d.dm({ type: 'dmForceRoll', override: { type: 'failure' } })
    d.act({ type: 'combatAct', actorId: 'mira', act: 'attack', targetIds: ['wolf#2'] })
    expect(d.state.characters['wolf#2'].hp!.current).toBe(5)
    expect(d.state.log.some((l) => /Mira attacks Wolf 2/.test(l.message))).toBe(true)
  })

  it('a hero acts once per round; after everyone acts the enemies go and round 2 starts', () => {
    const d = intoFight(fixture())
    d.act({ type: 'combatAct', actorId: 'brann', act: 'defend' })
    d.act({ type: 'combatAct', actorId: 'brann', act: 'defend' })
    expect(d.state.log.at(-1)!.message).toMatch(/already acted/)
    d.act({ type: 'combatAct', actorId: 'mira', act: 'defend' })
    d.act({ type: 'combatAct', actorId: 'osric', act: 'defend' })
    expect(d.state.combat).toMatchObject({ round: 2, phase: 'heroes', acted: [], defending: [] })
    expect(d.state.log.filter((l) => l.kind === 'roll').length).toBeGreaterThanOrEqual(2) // two wolf attacks
  })

  it('DM can end the heroes’ turn early', () => {
    const d = intoFight(fixture())
    d.act({ type: 'combatEndTurn' }, 'dm')
    expect(d.state.combat!.round).toBe(2)
  })

  it('victory: enemies removed, outcome text, back on the path', () => {
    const d = intoFight(fixture({ wolves: 1 }))
    for (let i = 0; i < 6 && d.state.combat; i++) {
      d.dm({ type: 'dmForceRoll', override: { type: 'success' } })
      d.act({ type: 'combatAct', actorId: heroes(d).find((h) => !d.state.combat!.acted.includes(h))!, act: 'attack', targetIds: ['wolf#1'] })
    }
    expect(d.state.combat).toBeUndefined()
    expect(d.state.characters['wolf#1']).toBeUndefined()
    expect(d.state.log.some((l) => l.message === 'The wolves are gone.')).toBe(true)
    expect(d.state.groups[0].nodeId).toBe('forest-road')
    expect(d.state.activeEncounter).toBeUndefined()
  })

  it('flee: success leaves the fight and tags the game with the survivors', () => {
    const d = intoFight(fixture({ spec: { flee: { chance: { base: 100 }, outcome: { to: 'start' }, fledTag: 'alarm' } } }))
    d.adv.tags.push({ id: 'alarm', name: 'Alarm', kind: 'plain', scopes: ['game'], hasValue: true })
    d.act({ type: 'combatAct', actorId: 'mira', act: 'flee' })
    expect(d.state.combat).toBeUndefined()
    expect(d.state.groups[0].nodeId).toBe('start')
    expect(d.state.activeEncounter).toBeUndefined()
    expect(d.state.gameTags.find((t) => t.tagId === 'alarm')?.value).toBe(2)
  })

  it('flee is refused when the encounter has no flee outcome', () => {
    const d = intoFight(fixture())
    d.act({ type: 'combatAct', actorId: 'mira', act: 'flee' })
    expect(d.state.log.at(-1)!.message).toMatch(/no escaping/)
    expect(d.state.combat!.acted).toEqual([])
  })

  it('defeat: a full wipe with a defeat outcome wakes everyone at 1 HP somewhere else', () => {
    const adv = fixture({ spec: { defeat: { to: 'start', text: 'You wake up in the village.' } }, settings: { minChance: 100, enemyDamage: 50 } })
    adv.enemies.find((e) => e.id === 'wolf')!.damage = 50
    const d = intoFight(adv)
    for (let i = 0; i < 4 && d.state.combat; i++) d.act({ type: 'combatEndTurn' }, 'dm')
    expect(d.state.combat).toBeUndefined()
    expect(d.state.status).toBe('playing')
    expect(d.state.groups[0].nodeId).toBe('start')
    expect(d.state.activeEncounter).toBeUndefined()
    for (const id of ['brann', 'mira', 'osric']) {
      expect(d.state.characters[id].hp!.current).toBe(1)
      expect(d.state.characters[id].tags.some((t) => t.tagId === 'dead')).toBe(false)
    }
  })

  it('abilities: area damage without a roll, statuses on enemies tick each round, uses per fight', () => {
    const d = intoFight(fixture({ wolves: 2 }))
    d.act({ type: 'combatAct', actorId: 'brann', act: 'ability', abilityId: 'firebolt' })
    expect(d.state.characters['wolf#1'].hp!.current).toBe(3)
    expect(d.state.characters['wolf#2'].hp!.current).toBe(3)
    d.act({ type: 'combatAct', actorId: 'osric', act: 'ability', abilityId: 'heal', targetIds: ['mira'] })
    d.act({ type: 'combatAct', actorId: 'mira', act: 'defend' })
    // round 2: heal is used up
    d.act({ type: 'combatAct', actorId: 'osric', act: 'ability', abilityId: 'heal', targetIds: ['mira'] })
    expect(d.state.log.at(-1)!.message).toMatch(/used up/)
    d.act({ type: 'combatAct', actorId: 'brann', act: 'ability', abilityId: 'venom', targetIds: ['wolf#1'] })
    const before = d.state.characters['wolf#1'].hp!.current
    d.act({ type: 'combatEndTurn' }, 'dm')
    // poison (showcase: 1 damage after each choice, decays) ticked at the round end
    expect(d.state.characters['wolf#1'].hp!.current).toBeLessThan(before)
  })

  it('numbers: hit chance from stats, clamped; best weapon is used', () => {
    const adv = fixture({ settings: { baseHitChance: 50, perStatPoint: 10, minChance: 10, maxChance: 90, attackStat: 'STR', defenseStat: 'DEX' } })
    const d = intoFight(adv)
    const ctx = ctxFor(d.adv, d.state)
    const str = ctx.state.characters.brann.stats.STR
    expect(hitChance(ctx, 'brann', 'wolf#1')).toBe(Math.max(10, Math.min(90, 50 + 10 * (str + 0 - 5))) || expect.any(Number))
    ctx.state.characters.brann.items.axe = 1
    expect(basicAttack(ctx, 'brann')).toMatchObject({ damage: 4, with: 'Axe' })
    expect(abilitiesOf(ctx, 'osric').map((a) => a.id)).toEqual(['heal'])
    expect(abilitiesOf(ctx, 'wolf#1')).toEqual([])
  })

  it('validates the actor and target', () => {
    const d = intoFight(fixture())
    d.act({ type: 'combatAct', actorId: 'brann', act: 'attack', targetIds: ['mira'] })
    expect(d.state.log.at(-1)!.message).toMatch(/Pick an enemy/)
    d.act({ type: 'combatAct', actorId: 'wolf#1', act: 'defend' })
    expect(d.state.log.at(-1)!.message).toMatch(/can't act/)
  })
})

describe('combat validation', () => {
  it('flags broken ability refs, bad fight destinations and fights without outcomes', async () => {
    const { validateAdventure } = await import('./validate')
    const a = fixture()
    a.classes[0].abilities = ['nope']
    const brawl = a.pools[0].entries.find((e) => e.id === 'brawl')!
    brawl.combat!.defeat = { to: 'missing-scene' }
    a.pools[0].entries.push({ ...structuredClone(brawl), id: 'brawl2', name: 'Brawl 2', node: { ...structuredClone(brawl.node), id: 'b2', choices: [] }, combat: undefined })
    const codes = validateAdventure(a).map((p) => `${p.code}:${p.message}`)
    expect(codes.some((c) => c.startsWith('brokenRef') && c.includes('ability "nope"'))).toBe(true)
    expect(codes.some((c) => c.includes('missing-scene'))).toBe(true)
    expect(codes.some((c) => c.startsWith('combatNoSpec'))).toBe(true)
    const clean = validateAdventure(fixture()).filter((p) => (p.code.startsWith('combat') && !p.message.includes('Goblin Chief')) || p.message.includes('Ability'))
    expect(clean.map((p) => p.message)).toEqual([])
  })
})

describe('Undertale-style fights', () => {
  function utFixture() {
    const a = fixture({ wolves: 1, spec: { style: 'dodge', pacifist: { to: '$return', text: 'The wolf wanders off, happy.' } } })
    const wolf = a.enemies.find((e) => e.id === 'wolf')!
    wolf.acts = [
      { id: 'pet', name: 'Pet', text: 'The wolf wags its tail.', mercy: 60 },
      { id: 'growl', name: 'Growl', mercy: -20 },
    ]
    wolf.dodge = { seconds: 4, damagePerHit: 2 }
    return a
  }
  it('ACT builds mercy; SPARE fails until ready, then the wolf leaves; all spared → pacifist outcome', () => {
    const d = intoFight(utFixture())
    d.act({ type: 'combatAct', actorId: 'brann', act: 'act', actId: 'pet', targetIds: ['wolf#1'] })
    expect(d.state.combat!.mercy!['wolf#1']).toBe(60)
    d.act({ type: 'combatAct', actorId: 'mira', act: 'spare', targetIds: ['wolf#1'] })
    expect(d.lastLogs(1)[0]).toMatch(/isn’t ready/)
    d.act({ type: 'combatAct', actorId: 'osric', act: 'act', actId: 'pet', targetIds: ['wolf#1'] })
    expect(d.state.log.some((l) => /doesn’t want to fight/.test(l.message))).toBe(true)
    // round over → the wolf attacks as a dodge round on someone's device
    const p = d.state.pendingInput
    expect(p?.kind).toBe('minigame')
    if (p?.kind !== 'minigame') throw new Error()
    expect(p.game).toMatchObject({ kind: 'dodge', damagePerHit: 2, seconds: 4 })
    const target = p.playerId
    const hp = d.state.characters[target].hp!.current
    d.act({ type: 'minigameResult', resumeToken: p.resumeToken, success: false, score: 2 })
    expect(d.state.characters[target].hp!.current).toBeLessThan(hp)
    expect(d.state.combat!.round).toBe(2)
    d.act({ type: 'combatAct', actorId: 'brann', act: 'spare', targetIds: ['wolf#1'] })
    expect(d.state.combat).toBeUndefined()
    expect(d.state.log.some((l) => /Everyone was spared/.test(l.message))).toBe(true)
    expect(d.state.log.some((l) => l.message === 'The wolf wanders off, happy.')).toBe(true)
  })
  it('killing instead of sparing gives the normal victory; unknown ACTs are refused', () => {
    const d = intoFight(utFixture())
    d.act({ type: 'combatAct', actorId: 'brann', act: 'act', actId: 'nope', targetIds: ['wolf#1'] })
    expect(d.lastLogs(1)[0]).toMatch(/no such ACT/)
    for (let i = 0; i < 6 && d.state.combat; i++) {
      if (d.state.pendingInput?.kind === 'minigame') {
        d.act({ type: 'minigameResult', resumeToken: d.state.pendingInput.resumeToken, success: true, score: 0 })
        continue
      }
      d.dm({ type: 'dmForceRoll', override: { type: 'success' } })
      const hero = d.state.combat.heroIds.find((h) => !d.state.combat!.acted.includes(h))!
      d.act({ type: 'combatAct', actorId: hero, act: 'attack', targetIds: ['wolf#1'] })
    }
    expect(d.state.combat).toBeUndefined()
    expect(d.state.log.some((l) => l.message === 'Victory!')).toBe(true)
  })
})
