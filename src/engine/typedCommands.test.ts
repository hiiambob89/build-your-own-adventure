import { describe, expect, it } from 'vitest'
import { choiceBranches } from '../editor/branches'
import { namesFor } from '../editor/logic/common'
import { matchTyped } from './commands'
import { validateAdventure } from './validate'
import { adventure, Driver } from './testkit'

/** One "Piano" choice, three typed commands: a pop-up, a find that needs a condition, and a new scene. */
function pianoAdventure() {
  const base = adventure()
  return adventure({
    tags: [...base.tags, { id: 'lit', name: 'Lamp lit', kind: 'plain', scopes: ['game'] }],
    items: [{ id: 'key', name: 'Small key', tags: [] }] as never,
    nodes: [
      {
        id: 'parlor',
        type: 'start',
        title: 'Parlor',
        text: 'A piano.',
        position: { x: 0, y: 0 },
        tags: [],
        choices: [
          {
            id: 'c-piano',
            label: 'Piano',
            secret: true,
            resolution: { type: 'goto', to: '$stay', text: 'An old upright.' },
            commands: [
              { id: 't-play', keywords: ['play piano', 'play'], to: '$stay', text: 'A waltz plays itself out.' },
              {
                id: 't-under',
                keywords: ['look under piano', 'under piano'],
                when: { type: 'hasTag', target: 'game', tagId: 'lit' },
                to: '$stay',
                text: 'A small key, taped underneath.',
                effects: [{ type: 'giveItem', target: 'actingCharacter', itemId: 'key', qty: 1 }],
              },
              { id: 't-lid', keywords: ['lift lid', 'open piano'], to: 'inside', text: 'You climb in. Of course you do.' },
            ],
          },
          { id: 'c-lamp', label: 'Light the lamp', resolution: { type: 'goto', to: '$stay' }, effects: [{ type: 'addTag', target: 'game', tagId: 'lit' }] },
        ],
      },
      { id: 'inside', type: 'ending', title: 'Inside the piano', text: '', position: { x: 0, y: 200 }, tags: [], choices: [] },
    ] as never,
    characters: [{ id: 'm', name: 'Mira', stats: {}, tags: [], items: [] }] as never,
  })
}

describe('typed command groups: different words, different results', () => {
  it('matches the right group', () => {
    const cs = pianoAdventure().nodes[0].choices
    expect(matchTyped('play the piano', cs)).toEqual({ choiceId: 'c-piano', commandId: 't-play' })
    expect(matchTyped('look under the piano', cs)).toEqual({ choiceId: 'c-piano', commandId: 't-under' })
    expect(matchTyped('lift the lid', cs)).toEqual({ choiceId: 'c-piano', commandId: 't-lid' })
    expect(matchTyped('piano', cs)).toEqual({ choiceId: 'c-piano' }) // the label alone → the choice's own result
  })

  it('two groups with the same words: the one whose condition passes right now answers (before / after)', () => {
    const adv = pianoAdventure()
    const piano = adv.nodes[0].choices[0]
    piano.commands = [
      { id: 't-dark', keywords: ['play piano'], when: { type: 'not', condition: { type: 'hasTag', target: 'game', tagId: 'lit' } }, to: '$stay', text: 'You can’t see the keys.' },
      { id: 't-light', keywords: ['play piano'], when: { type: 'hasTag', target: 'game', tagId: 'lit' }, to: '$stay', text: 'A waltz.' },
    ]
    const d = new Driver(adv, 1)
    d.act({ type: 'tryCommand', text: 'play the piano' })
    expect(d.lastLogs(1)[0]).toBe('You can’t see the keys.')
    d.choose('Light the lamp')
    d.act({ type: 'tryCommand', text: 'play the piano' })
    expect(d.lastLogs(1)[0]).toBe('A waltz.')
  })

  it('each group runs its own result; a condition decides whether it works', () => {
    const d = new Driver(pianoAdventure(), 1)
    d.act({ type: 'tryCommand', text: 'play piano' })
    expect(d.state.log.find((l) => l.message === 'A waltz plays itself out.')?.detail?.popup).toBe('Play piano') // titled by what was typed for, not the choice label
    d.act({ type: 'tryCommand', text: 'look under the piano' })
    expect(d.lastLogs(1)[0]).toMatch(/nothing happens/) // lamp not lit
    expect(d.state.sharedItems.key ?? 0).toBe(0)
    d.choose('Light the lamp')
    d.act({ type: 'tryCommand', text: 'look under the piano' })
    expect(d.state.log.some((l) => l.message === 'A small key, taped underneath.')).toBe(true)
    expect(d.state.sharedItems.key ?? d.state.characters.m.items.key).toBe(1)
    d.act({ type: 'tryCommand', text: 'lift lid' })
    expect(d.state.groups[0].nodeId).toBe('inside')
  })

  it('the map shows a branch for a group that leaves; validation counts it as a link', () => {
    const adv = pianoAdventure()
    const bs = choiceBranches(adv.nodes[0].choices[0], namesFor(adv))
    expect(bs.find((b) => b.to === 'inside')?.label).toBe('“lift lid”')
    expect(validateAdventure(adv).filter((p) => p.code === 'unreachable')).toEqual([])
  })
})
