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
const pending = (d: Driver) => {
  const p = d.state.pendingInput
  if (p?.kind !== 'minigame') throw new Error('no game')
  return p
}
const finish = (d: Driver, playerId: string, success: boolean, score: number) => d.act({ type: 'minigameResult', resumeToken: pending(d).resumeToken, success, score, playerId })
const hp = (d: Driver) => ['a', 'b', 'c'].map((id) => d.state.characters[id].hp!.current)

describe('everyone plays a mini-game, all at once', () => {
  it('every living member gets it at the same time; results come in any order; each takes their own hits', () => {
    const d = new Driver(trap(), 1)
    d.choose('Run it')
    expect(pending(d).playerIds).toEqual(['a', 'b', 'c'])
    finish(d, 'c', true, 1)
    finish(d, 'a', true, 0)
    expect(pending(d).results).toMatchObject({ a: { success: true }, c: { success: true } }) // still waiting on Bo
    expect(hp(d)).toEqual([10, 10, 10]) // nothing lands until everyone is done
    finish(d, 'b', false, 2)
    expect(hp(d)).toEqual([10, 8, 9])
    expect(d.state.groups[0].nodeId).toBe('lose') // one failed → failure for the group
    expect(d.state.pendingInput).toBeUndefined()
  })
  it('all succeed → success; the dead sit it out; failDamage hits only the one who failed', () => {
    const d = new Driver(trap({ failDamage: 3 }), 2)
    d.state.characters['b'].tags.push({ tagId: 'dead' })
    d.choose('Run it')
    expect(pending(d).playerIds).toEqual(['a', 'c'])
    finish(d, 'a', true, 0)
    finish(d, 'c', true, 0)
    expect(d.state.groups[0].nodeId).toBe('win')
    const e = new Driver(trap({ failDamage: 3 }), 3)
    e.choose('Run it')
    finish(e, 'a', true, 0)
    finish(e, 'b', true, 0)
    finish(e, 'c', false, 0)
    expect(hp(e)).toEqual([10, 10, 7])
  })
  it('a result for someone already done (or no one named) goes to whoever is still playing; stale tokens are ignored', () => {
    const d = new Driver(trap(), 4)
    d.choose('Run it')
    finish(d, 'a', true, 0)
    finish(d, 'a', true, 0) // a again → counts for b
    d.act({ type: 'minigameResult', resumeToken: 'old', success: false, score: 0 })
    expect(Object.keys(pending(d).results!)).toEqual(['a', 'b'])
    d.act({ type: 'minigameResult', resumeToken: pending(d).resumeToken, success: true, score: 0 }) // DM pass, no one named → c
    expect(d.state.groups[0].nodeId).toBe('win')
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
  it('everyone-at-once: a phone reports only its own character’s result, once', () => {
    const d = new Driver(trap(), 1)
    d.choose('Run it')
    const tok = pending(d).resumeToken
    const r = (playerId?: string) => checkClientAction(d.state, ['a'], { type: 'minigameResult', resumeToken: tok, success: true, score: 0, playerId }, true)
    expect(r('a').ok).toBe(true)
    expect(r('b').ok).toBe(false)
    expect(r(undefined).ok).toBe(false)
    finish(d, 'a', true, 0)
    expect(r('a').ok).toBe(false)
  })
  it('a phone may rename only its own character', () => {
    const d = new Driver(trap(), 1)
    expect(checkClientAction(d.state, ['a'], { type: 'renameCharacter', characterId: 'a', name: 'X' }, true)).toEqual({ ok: true, propose: false })
    expect(checkClientAction(d.state, ['a'], { type: 'renameCharacter', characterId: 'b', name: 'X' }, true).ok).toBe(false)
  })
})
