import { describe, expect, it } from 'vitest'
import { adventure, Driver, showcase } from '../engine/testkit'
import type { Adventure, Choice } from '../schema'
import { choiceBranches } from './branches'
import { namesFor } from './logic/common'

const node = (id: string, title: string, choices: Choice[] = [], extra: object = {}) => ({
  id,
  type: id === 'fork' ? 'start' : 'story',
  title,
  text: title,
  position: { x: 0, y: 0 },
  tags: [],
  choices,
  ...extra,
})
const tagIs0 = { type: 'tagValue', target: 'game', tagId: 'deadYet', op: '==', value: 0 }

/** The screenshot case: "if Dead End Yet? = 0 → go to Dead End, otherwise → go to After Dead End", main result Dead End. */
function forkAdventure(extraChoice?: Partial<Choice>): Adventure {
  const choice = {
    id: 'c-new',
    label: 'New choice',
    effects: [{ type: 'if', when: tagIs0, then: [{ type: 'gotoNode', nodeId: 'dead' }], else: [{ type: 'gotoNode', nodeId: 'after' }] }],
    resolution: { type: 'goto', to: 'dead' },
    ...extraChoice,
  }
  const base = adventure()
  return adventure({
    tags: [...base.tags, { id: 'deadYet', name: 'Dead End Yet?', kind: 'plain', scopes: ['game'], hasValue: true }],
    nodes: [
      node('fork', 'Fork in the passage', [choice as Choice]),
      node('dead', 'Dead End', [], {
        onEnter: [
          { type: 'addTag', target: 'game', tagId: 'deadYet', value: 1 },
          { type: 'message', text: 'A wall. Dead end.' },
        ],
      }),
      node('after', 'After Dead End'),
    ] as never,
  })
}

describe('choice branches (canvas) match where the engine really goes', () => {
  it('if/otherwise go-tos are two branches; the replaced main result is not drawn', () => {
    const adv = forkAdventure()
    const bs = choiceBranches(adv.nodes[0].choices[0], namesFor(adv))
    expect(bs.map((b) => [b.to, b.label])).toEqual([
      ['dead', expect.stringMatching(/^if .*Dead End Yet\? (=|==) 0$/)],
      ['after', 'otherwise'],
    ])
  })

  it('engine: a go to in the choice logic replaces the result (the result scene is not entered on the way)', () => {
    const first = new Driver(forkAdventure(), 1)
    first.choose('New choice')
    expect(first.state.groups[0].nodeId).toBe('dead')
    expect(first.state.visits?.dead).toBe(1) // entered once, not twice
    // second time through: the tag is 1, so "otherwise" — straight to After Dead End without touching Dead End
    const adv = forkAdventure()
    const d = new Driver(adv, 1)
    d.state.gameTags = [{ tagId: 'deadYet', value: 1 }]
    d.choose('New choice')
    expect(d.state.groups[0].nodeId).toBe('after')
    expect(d.state.visits?.dead ?? 0).toBe(0)
    expect(d.state.log.some((l) => l.message.includes('Dead end.'))).toBe(false)
  })

  it('a path without a go to falls through to the main result; chance and checks are labelled', () => {
    const adv = forkAdventure({
      effects: [{ type: 'if', when: tagIs0 as never, then: [{ type: 'gotoNode', nodeId: 'after' }] }],
      resolution: {
        type: 'weighted',
        outcomes: [
          { to: 'dead', weight: 3 },
          { to: 'fork', weight: 1, label: 'loop' },
        ],
      },
    })
    const bs = choiceBranches(adv.nodes[0].choices[0], namesFor(adv))
    expect(bs.find((b) => b.to === 'after')?.label).toMatch(/^if /)
    expect(bs.find((b) => b.to === 'dead')?.label).toBe('otherwise, 75%')
    expect(bs.find((b) => b.to === 'fork')?.label).toBe('otherwise, loop 25%')
  })

  it('a go to inside an outcome replaces that outcome scene, in the engine too', () => {
    const adv = forkAdventure({
      effects: [],
      resolution: { type: 'check', chance: { base: 100 }, success: { to: 'dead', effects: [{ type: 'gotoNode', nodeId: 'after' }] }, failure: { to: 'fork' } } as never,
    })
    const bs = choiceBranches(adv.nodes[0].choices[0], namesFor(adv))
    expect(bs.map((b) => [b.to, b.label, b.kind])).toEqual([
      ['after', '✓', 'success'],
      ['fork', '✗', 'failure'],
    ])
    const d = new Driver(adv, 3)
    d.choose('New choice')
    expect(d.state.groups[0].nodeId).toBe('after')
    expect(d.state.visits?.dead ?? 0).toBe(0)
  })

  it('every sample choice gets at least one branch and no crash', () => {
    const adv = showcase()
    const names = namesFor(adv)
    for (const n of [...adv.nodes, ...adv.pools.flatMap((p) => p.entries.map((e) => e.node))]) for (const c of n.choices) expect(choiceBranches(c, names, adv.pools).length).toBeGreaterThan(0)
  })

  it('"Depends on…" result: first true row wins; each row is its own branch', () => {
    const resolution = {
      type: 'branch',
      routes: [
        { when: tagIs0, to: 'dead', label: 'first time' },
        { when: { type: 'always' }, to: 'after' },
      ],
      otherwise: { to: 'fork' },
    }
    const adv = forkAdventure({ effects: [], resolution: resolution as never })
    expect(choiceBranches(adv.nodes[0].choices[0], namesFor(adv)).map((b) => [b.to, b.label])).toEqual([
      ['dead', 'first time'],
      ['after', 'always'],
      ['fork', 'otherwise'],
    ])
    const d = new Driver(adv, 1)
    d.choose('New choice')
    expect(d.state.groups[0].nodeId).toBe('dead')
    const d2 = new Driver(adv, 1)
    d2.state.gameTags = [{ tagId: 'deadYet', value: 1 }]
    d2.choose('New choice')
    expect(d2.state.groups[0].nodeId).toBe('after')
  })
})

describe('validation', () => {
  it('warns when a "Depends on" row has no condition (everything after it is unreachable)', async () => {
    const { validateAdventure } = await import('../engine')
    const adv = forkAdventure({ effects: [], resolution: { type: 'branch', routes: [{ when: { type: 'always' }, to: 'after' }], otherwise: { to: 'dead' } } as never })
    expect(validateAdventure(adv).some((p) => p.code === 'routeAlways')).toBe(true)
  })
})
