import { describe, expect, it } from 'vitest'
import { strikeDamage } from './combat'
import { adventure, Driver } from './testkit'

/** A three-stage boss in a dodge-style fight with timing attacks. */
function bossAdventure() {
  const base = adventure()
  return adventure({
    settings: { ...base.settings, healthEnabled: true, defaultMaxHp: 20 },
    characters: [{ id: 'mira', name: 'Mira', stats: {}, tags: [], items: [] }] as never,
    enemies: [
      {
        id: 'keeper',
        name: 'The Keeper',
        stats: {},
        maxHp: 30,
        tags: [],
        damage: 2,
        lines: ['You should not be here.', 'Turn back.'],
        dodge: { patterns: ['rain'], seconds: 4 },
        acts: [
          { id: 'a-talk', name: 'Talk', mercy: 10 },
          { id: 'a-plead', name: 'Plead', mercy: 50, stages: [3] },
        ],
        stages: [
          { atHp: 20, name: 'The Keeper, unmasked', text: 'The mask splits down the middle.', lines: ['Look at me.'], dodge: { patterns: ['ring', 'walls'], seconds: 5 } },
          { atHp: 8, name: 'What the Keeper was', text: 'It sheds the robe.', lines: ['Please.'], spareAt: 60, dodge: { patterns: ['bounce', 'spiral'], speed: 1.2, seconds: 6 } },
        ],
      },
    ] as never,
    pools: [
      {
        id: 'boss',
        name: 'Boss',
        entries: [
          {
            id: 'fight',
            name: 'The Keeper',
            weight: 1,
            resolution: 'combat',
            node: { id: 'enc-fight', type: 'encounter', title: 'The Keeper', text: '', position: { x: 0, y: 0 }, tags: [], choices: [] },
            enemies: [{ enemyId: 'keeper', count: 1 }],
            combat: { style: 'dodge', attack: 'timing', victory: { to: 'won' }, pacifist: { to: 'spared' } },
          },
        ],
      },
    ] as never,
    nodes: [
      { id: 'a', type: 'start', title: 'Arena', text: '', position: { x: 0, y: 0 }, tags: [], choices: [{ id: 'c-go', label: 'Face it', resolution: { type: 'goto', to: '$stay' }, effects: [{ type: 'triggerEncounter', poolId: 'boss', entryId: 'fight' }] }] },
      { id: 'won', type: 'ending', title: 'Won', text: '', position: { x: 0, y: 0 }, tags: [], choices: [] },
      { id: 'spared', type: 'ending', title: 'Spared', text: '', position: { x: 0, y: 0 }, tags: [], choices: [] },
    ] as never,
  })
}
const boss = (d: Driver) => d.state.characters['keeper#1'] ?? Object.values(d.state.characters).find((c) => c.enemy)!
const bossId = (d: Driver) => Object.keys(d.state.characters).find((id) => d.state.characters[id].enemy)!
/** Finish the enemy's turn: the dodge round (no hits). */
const dodge = (d: Driver, hits = 0) => {
  const p = d.state.pendingInput
  if (p?.kind === 'minigame') d.act({ type: 'minigameResult', resumeToken: p.resumeToken, success: hits === 0, score: hits })
}
const strike = (d: Driver, power: number) => {
  d.act({ type: 'combatAct', actorId: 'mira', act: 'attack', targetIds: [bossId(d)], power })
  dodge(d)
}

describe('timing strikes', () => {
  it('accuracy scales damage; centre is a critical; the edges miss', () => {
    expect(strikeDamage(4, 0.02)).toEqual({ damage: 0, grade: 'miss' })
    expect(strikeDamage(4, 0.3).grade).toBe('graze')
    expect(strikeDamage(4, 0.7).grade).toBe('hit')
    expect(strikeDamage(4, 0.97)).toEqual({ damage: Math.round(4 * (0.5 + 1.5 * 0.97) * 2), grade: 'critical' })
    expect(strikeDamage(4, 0.3).damage).toBeLessThan(strikeDamage(4, 0.7).damage)
  })
})

describe('scripted attacks', () => {
  it('one attack per turn in order (with its warning line), and a new form starts its own list from the top', () => {
    const adv = bossAdventure()
    const keeper = adv.enemies[0]
    keeper.dodge = undefined
    keeper.attacks = [
      { text: 'Spears.', patterns: ['lances'] },
      { text: 'Rain.', patterns: ['rain'], box: 60 },
    ]
    keeper.stages![0].dodge = undefined
    keeper.stages![0].attacks = [{ text: 'Heavy heart.', patterns: ['bones'], soul: 'blue', box: 70 }]
    const d = new Driver(adv, 6)
    d.choose('Face it')
    const seen: string[] = []
    for (let i = 0; i < 4; i++) {
      d.act({ type: 'combatAct', actorId: 'mira', act: 'defend' })
      const p = d.state.pendingInput
      if (p?.kind === 'minigame' && p.game.kind === 'dodge') seen.push(`${p.game.patterns?.join('+')}${p.game.soul ? ':' + p.game.soul : ''}${p.game.box ? '@' + p.game.box : ''}`)
      dodge(d)
    }
    expect(seen).toEqual(['lances', 'rain@60', 'lances', 'rain@60'])
    expect(d.state.log.filter((l) => l.message === 'Spears.' || l.message === 'Rain.').length).toBe(4)
    for (let i = 0; i < 4 && (boss(d).enemy?.stage ?? 0) === 0; i++) strike(d, 1)
    expect(boss(d).enemy?.stage).toBe(1)
    d.act({ type: 'combatAct', actorId: 'mira', act: 'defend' })
    const p = d.state.pendingInput
    expect(p?.kind === 'minigame' && p.game.kind === 'dodge' && [p.game.patterns, p.game.soul, p.game.box]).toEqual([['bones'], 'blue', 70])
    expect(d.lastLogs(4)).toContain('Heavy heart.')
  })
})

describe('a boss with stages', () => {
  it("changes form at each threshold; a big hit can't skip a stage; lines and attacks follow the stage", () => {
    const d = new Driver(bossAdventure(), 2)
    d.choose('Face it')
    expect(d.state.combat).toBeDefined()
    // a huge critical from full HP stops at the next stage
    for (let i = 0; i < 3 && (boss(d).enemy?.stage ?? 0) === 0; i++) strike(d, 1)
    expect(boss(d).enemy?.stage).toBe(1)
    expect(boss(d).hp!.current).toBeLessThanOrEqual(20)
    expect(boss(d).name).toBe('The Keeper, unmasked')
    expect(d.state.log.find((l) => l.message === 'The mask splits down the middle.')?.detail?.popup).toBe('The Keeper, unmasked')
    // its line this turn comes from the new stage, and its attack uses the new patterns
    expect(d.state.log.some((l) => l.message === 'The Keeper, unmasked: “Look at me.”')).toBe(true)
    d.act({ type: 'combatAct', actorId: 'mira', act: 'defend' })
    const p = d.state.pendingInput
    expect(p?.kind === 'minigame' && p.game.kind === 'dodge' && p.game.patterns).toEqual(['ring', 'walls'])
    dodge(d)
  })

  it('the last stage unlocks its own ACT, lowers the spare threshold, and can be spared (pacifist ending)', () => {
    const d = new Driver(bossAdventure(), 3)
    d.choose('Face it')
    for (let i = 0; i < 12 && (boss(d).enemy?.stage ?? 0) < 2; i++) strike(d, 0.8)
    expect(boss(d).enemy?.stage).toBe(2)
    expect(boss(d).hp!.current).toBeGreaterThan(0)
    d.act({ type: 'combatAct', actorId: 'mira', act: 'act', actId: 'a-plead', targetIds: [bossId(d)] })
    dodge(d)
    d.act({ type: 'combatAct', actorId: 'mira', act: 'act', actId: 'a-plead', targetIds: [bossId(d)] })
    dodge(d)
    d.act({ type: 'combatAct', actorId: 'mira', act: 'spare', targetIds: [bossId(d)] })
    dodge(d)
    expect(d.state.combat).toBeUndefined()
    expect(d.state.groups[0].nodeId).toBe('spared')
  })

  it('the stage-3 ACT is not offered (or accepted) in stage 1', () => {
    const d = new Driver(bossAdventure(), 4)
    d.choose('Face it')
    d.act({ type: 'combatAct', actorId: 'mira', act: 'act', actId: 'a-plead', targetIds: [bossId(d)] })
    expect(d.lastLogs(1)[0]).toBe("Mira can't do that yet.")
  })

  it('killing it in the last stage wins', () => {
    const d = new Driver(bossAdventure(), 5)
    d.choose('Face it')
    for (let i = 0; i < 40 && d.state.combat; i++) strike(d, 0.9)
    expect(d.state.groups[0].nodeId).toBe('won')
  })
})
