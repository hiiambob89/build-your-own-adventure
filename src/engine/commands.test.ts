/** Typed commands and secret choices. */
import { describe, expect, it } from 'vitest'
import { commandWords, matchCommand } from './commands'
import { availableChoices } from './choices'
import { Driver, ctxFor, showcase } from './testkit'
import type { Adventure } from '../schema'

const choices = [
  { id: 'piano', label: 'Play something on the piano', keywords: ['piano', 'play keys'] },
  { id: 'bed', label: 'Look under the bed', keywords: ['look bed', 'under bed'] },
  { id: 'leave', label: 'Back to the foyer' },
]
describe('matching what players type', () => {
  it('folds case, punctuation, plurals, filler words and synonyms', () => {
    expect(commandWords('  INSPECT the Pianos!! ')).toEqual(['look', 'piano'])
    expect(commandWords('examine at a bed')).toEqual(['look', 'bed'])
  })
  it('a trigger phrase matches when all its words were typed; a label matches when every typed word is in it', () => {
    expect(matchCommand('play the piano', choices)).toBe('piano')
    expect(matchCommand('tinkle on the keys and play', choices)).toBe('piano')
    expect(matchCommand('inspect bed', choices)).toBe('bed')
    expect(matchCommand('check under the bed', choices)).toBe('bed')
    expect(matchCommand('back foyer', choices)).toBe('leave')
    expect(matchCommand('lick the wallpaper', choices)).toBeUndefined()
    expect(matchCommand('the', choices)).toBeUndefined()
  })
})

/** Showcase with a secret on the first scene. */
function withSecret(staysFound?: boolean): Adventure {
  const a = showcase()
  const start = a.nodes.find((n) => n.type === 'start')!
  start.choices.push({
    id: 'secret-well',
    label: 'Peer down the old well',
    secret: true,
    keywords: ['well', 'look down'],
    staysFound,
    resolution: { type: 'goto', to: '$stay' },
    effects: [{ type: 'message', text: 'A coin glints far below.' }],
  })
  return a
}

describe('secret choices', () => {
  it('players never see a secret; the DM does, marked secret', () => {
    const player = new Driver(withSecret(), 1)
    expect(player.views().map((v) => v.choice.id)).not.toContain('secret-well')
    const dm = new Driver(withSecret(), 1, 'dm')
    expect(dm.views().find((v) => v.choice.id === 'secret-well')?.secret).toBe(true)
  })
  it('taking a secret directly is refused; typing its trigger finds it', () => {
    const d = new Driver(withSecret(), 1)
    d.act({ type: 'takeChoice', choiceId: 'secret-well' })
    expect(d.lastLogs(1)[0]).toMatch(/isn't available/)
    d.act({ type: 'tryCommand', text: 'Look down the WELL' })
    expect(d.state.log.some((l) => l.message === 'A coin glints far below.')).toBe(true)
  })
  it("typing nothing that matches says so, and doesn't use up the turn", () => {
    const d = new Driver(withSecret(), 1)
    const turns = d.state.turns ?? 0
    d.act({ type: 'tryCommand', text: 'lick the wallpaper' })
    expect(d.lastLogs(1)[0]).toBe('“lick the wallpaper”: nothing happens.')
    expect(d.state.turns ?? 0).toBe(turns)
  })
  it('"stays found" turns a discovered secret into a normal choice for the rest of the game', () => {
    const d = new Driver(withSecret(true), 1)
    d.act({ type: 'tryCommand', text: 'well' })
    expect(d.views().map((v) => v.choice.id)).toContain('secret-well')
    const plain = new Driver(withSecret(false), 1)
    plain.act({ type: 'tryCommand', text: 'well' })
    expect(plain.views().map((v) => v.choice.id)).not.toContain('secret-well')
    void ctxFor
    void availableChoices
  })
  it("typing an ordinary choice's label takes it", () => {
    const d = new Driver(showcase(), 1)
    const first = d.views()[0].choice
    d.act({ type: 'tryCommand', text: first.label.toUpperCase() })
    expect(d.state.log.some((l) => l.kind === 'move' && l.message.endsWith(first.label))).toBe(true)
  })
})
