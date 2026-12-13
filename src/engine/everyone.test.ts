import { describe, expect, it } from 'vitest'
import { adventure, Driver } from './testkit'
import { checkClientAction } from '../net/permissions'

function trap(extra: Record<string, unknown> = {}) {
  const base = adventure()
  return adventure({
    settings: { ...base.settings, healthEnabled: true, defaultMaxHp: 10, playersNameCharacters: true },
    characters: [
      { id: 'a', name: 'Ann', stats: {}, tags: [], items: [] },
      { id: 'b', name: 'Bo', stats: {}, tags: [], items: [] },
      { id: 'c', name: 'Cy', stats: {}, tags: [], items: [] },
    ] as never,
    nodes: [
      {
        id: 's', type: 'start', title: 'Corridor', text: '', position: { x: 0, y: 0 }, tags: [],
        choices: [
          {
            id: 'run', label: 'Run it', resolution: { type: 'goto', to: '$stay' },
            effects: [{ type: 'minigame', everyone: true, game: { kind: 'dodge', damagePerHit: 1 }, success: [{ type: 'gotoNode', nodeId: 'win' }], failure: [{ type: 'gotoNode', nodeId: 'lose' }], ...extra }],
          },
        ],
      },
      { id: 'win', type: 'story', title: 'Through', text: '', position: { x: 0, y: 0 }, tags: [], choices: [] },
      { id: 'lose', type: 'story', title: 'Back', text: '', position: { x: 0, y: 0 }, tags: [], choices: [] },
    ] as never,
  })
}
const play = (d: Driver, success: boolean, score: number) => {
  const p = d.state.pendingInput
  if (p?.kind !== 'minigame') throw new Error('no game')
  const who = p.playerId
  d.act({ type: 'minigameResult', resumeToken: p.resumeToken, success, score })
  return who
}
const hp = (d: Driver) => ['a', 'b', 'c'].map((id) => d.state.characters[id].hp!.current)

describe('everyone plays a mini-game', () => {
  it('each living member plays in turn; each takes their own hits; all succeed → success', () => {
    const d = new Driver(trap(), 1)
    d.choose('Run it')
    expect([play(d, true, 0), play(d, false, 2), play(d, true, 1)]).toEqual(['a', 'b', 'c'])
    expect(hp(d)).toEqual([10, 8, 9])
    // one failed (Bo) → failure for the group
    expect(d.state.groups[0].nodeId).toBe('lose')
    expect(d.state.pendingInput).toBeUndefined()
  })
  it('all succeed → success; the dead sit it out; failDamage hits only the one who failed', () => {
    const d = new Driver(trap({ failDamage: 3 }), 2)
    d.state.characters['b'].tags.push({ tagId: 'dead' })
    d.choose('Run it')
    expect([play(d, true, 0), play(d, true, 0)]).toEqual(['a', 'c'])
    expect(d.state.groups[0].nodeId).toBe('win')
    const e = new Driver(trap({ failDamage: 3 }), 3)
    e.choose('Run it')
    play(e, true, 0), play(e, true, 0), play(e, false, 0)
    expect(hp(e)).toEqual([10, 10, 7])
  })
  it('someone killed by their own hits is skipped; the rest still play', () => {
    const d = new Driver(trap(), 4)
    d.state.characters['a'].hp!.current = 1
    d.choose('Run it')
    expect(play(d, false, 3)).toBe('a')
    expect(play(d, true, 0)).toBe('b')
    expect(play(d, true, 0)).toBe('c')
    expect(d.state.groups[0].nodeId).toBe('lose')
  })
})

describe('players name their characters', () => {
  it('renames, trims, marks named; empty is refused', () => {
    const d = new Driver(trap(), 1)
    d.act({ type: 'renameCharacter', characterId: 'a', name: '  Big   Jim  ' })
    expect(d.state.characters['a'].name).toBe('Big Jim')
    expect(d.state.characters['a'].named).toBe(true)
    expect(d.lastLogs(1)[0]).toBe('Ann is now called Big Jim.')
    d.act({ type: 'renameCharacter', characterId: 'b', name: '   ' })
    expect(d.state.characters['b'].name).toBe('Bo')
    d.act({ type: 'renameCharacter', characterId: 'c', name: 'Cy' })
    expect(d.state.characters['c'].named).toBe(true)
  })
  it('a character a player makes is already named (no second naming card)', () => {
    const adv = trap()
    adv.settings.allowPlayerCharacterCreation = true
    const d = new Driver(adv, 1)
    d.act({ type: 'addCharacter', name: 'Kayla' } as never)
    const made = Object.values(d.state.characters).find((c) => c.name === 'Kayla')
    expect(made?.named).toBe(true)
  })
  it('a phone may rename only its own character', () => {
    const d = new Driver(trap(), 1)
    expect(checkClientAction(d.state, ['a'], { type: 'renameCharacter', characterId: 'a', name: 'X' }, true)).toEqual({ ok: true, propose: false })
    expect(checkClientAction(d.state, ['a'], { type: 'renameCharacter', characterId: 'b', name: 'X' }, true).ok).toBe(false)
  })
})
