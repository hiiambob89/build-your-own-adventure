/** The "Play a mini-game" effect: pause → result → branch (and dodge damage). */
import { describe, expect, it } from 'vitest'
import { checkClientAction } from '../net/permissions'
import { loadSave, type Effect } from '../schema'
import { Driver, showcase } from './testkit'

function withGameChoice(effect: Effect) {
  const adv = showcase()
  const start = adv.nodes.find((n) => n.type === 'start')!
  start.choices.unshift({ id: 'c-game', label: 'Try the lock', resolution: { type: 'goto', to: '$stay' }, effects: [effect] })
  return adv
}

describe('mini-games', () => {
  const lock: Effect = {
    type: 'minigame',
    game: { kind: 'timing', zone: 15 },
    label: 'Pick the lock',
    success: [{ type: 'message', text: 'Click! It opens.' }],
    failure: [{ type: 'damage', target: 'actingCharacter', amount: 1 }],
  }

  it('pauses for the acting character, then runs the success branch', () => {
    const d = new Driver(withGameChoice(lock), 1)
    d.choose('Try the lock')
    const p = d.state.pendingInput
    expect(d.state.status).toBe('awaitingInput')
    expect(p).toMatchObject({ kind: 'minigame', game: { kind: 'timing' }, playerId: d.state.currentActorIds[0] })
    if (p?.kind !== 'minigame') throw new Error()
    expect(p.seed).toBeGreaterThan(0)
    d.act({ type: 'minigameResult', resumeToken: p.resumeToken, success: true, score: 1 })
    expect(d.state.status).toBe('playing')
    expect(d.lastLogs(3).join('\n')).toMatch(/Click! It opens\./)
  })

  it('failure branch; stale results are ignored; a paused game survives save/load', () => {
    const d = new Driver(withGameChoice(lock), 1)
    d.act({ type: 'setActingCharacter', characterId: 'mira' }) // Brann's Chain Mail would soak 1
    const hp = () => d.state.characters[d.state.currentActorIds[0]].hp!.current
    const before = hp()
    d.choose('Try the lock')
    const p = d.state.pendingInput
    if (p?.kind !== 'minigame') throw new Error()
    expect(loadSave(JSON.parse(JSON.stringify(d.state))).ok).toBe(true)
    d.act({ type: 'minigameResult', resumeToken: 'old', success: true, score: 0 })
    expect(d.state.status).toBe('awaitingInput')
    d.act({ type: 'minigameResult', resumeToken: p.resumeToken, success: false, score: 0 })
    expect(hp()).toBe(before - 1)
  })

  it('dodge: damage per hit to the player, then the branch', () => {
    const dodge: Effect = {
      type: 'minigame',
      game: { kind: 'dodge', damagePerHit: 2, allowedHits: 1 },
      success: [{ type: 'message', text: 'Barely a scratch.' }],
      failure: [{ type: 'message', text: 'Ouch.' }],
    }
    const d = new Driver(withGameChoice(dodge), 1)
    d.act({ type: 'setActingCharacter', characterId: 'mira' })
    const id = d.state.currentActorIds[0]
    const before = d.state.characters[id].hp!.current
    d.choose('Try the lock')
    const p = d.state.pendingInput
    if (p?.kind !== 'minigame') throw new Error()
    d.act({ type: 'minigameResult', resumeToken: p.resumeToken, success: false, score: 3 })
    expect(d.state.characters[id].hp!.current).toBe(before - 6)
    expect(d.lastLogs(4).join('\n')).toMatch(/3 hits/)
  })

  it('phones: only the player whose character is playing may report the result', () => {
    const d = new Driver(withGameChoice(lock), 1)
    d.choose('Try the lock')
    const p = d.state.pendingInput
    if (p?.kind !== 'minigame') throw new Error()
    const action = { type: 'minigameResult' as const, resumeToken: p.resumeToken, success: true, score: 1 }
    expect(checkClientAction(d.state, [p.playerId], action, true)).toEqual({ ok: true, propose: false })
    const other = Object.keys(d.state.characters).find((c) => c !== p.playerId)!
    expect(checkClientAction(d.state, [other], action, true)).toMatchObject({ ok: false })
  })

  it('start timing: "dm" waits until the DM starts it (phones can\'t), "ready" is recorded for the screen', () => {
    const d = new Driver(withGameChoice({ ...lock, start: 'dm' }), 1, 'dm')
    d.choose('Try the lock')
    const p = d.state.pendingInput
    if (p?.kind !== 'minigame') throw new Error()
    expect(p.start).toBe('dm')
    expect(p.started).toBeUndefined()
    expect(checkClientAction(d.state, [p.playerId], { type: 'minigameStart', resumeToken: p.resumeToken }, true).ok).toBe(false)
    d.act({ type: 'minigameStart', resumeToken: 'stale' })
    expect((d.state.pendingInput as { started?: boolean }).started).toBeUndefined()
    d.act({ type: 'minigameStart', resumeToken: p.resumeToken })
    expect((d.state.pendingInput as { started?: boolean }).started).toBe(true)
    d.act({ type: 'minigameResult', resumeToken: p.resumeToken, success: true, score: 1 })
    expect(d.state.status).toBe('playing')
    const r = new Driver(withGameChoice({ ...lock, start: 'ready' }), 1)
    r.choose('Try the lock')
    expect(r.state.pendingInput).toMatchObject({ kind: 'minigame', start: 'ready' })
  })

  it('a DM tool used while a game is in progress keeps the same game (same puzzle, same token)', () => {
    const d = new Driver(withGameChoice(lock), 1, 'dm')
    d.choose('Try the lock')
    const p = d.state.pendingInput
    if (p?.kind !== 'minigame') throw new Error()
    d.act({ type: 'dmSetConfirmTargets', on: true }, 'dm')
    expect(d.state.pendingInput).toMatchObject({ resumeToken: p.resumeToken, seed: p.seed })
    d.act({ type: 'minigameResult', resumeToken: p.resumeToken, success: true, score: 1 })
    expect(d.lastLogs(3).join('\n')).toMatch(/Click! It opens\./)
  })
})
