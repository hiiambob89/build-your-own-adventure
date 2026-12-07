import { describe, expect, it } from 'vitest'
import type { Adventure, Choice, StoryNode } from '../schema'
import { adventure, minimal, showcase } from './testkit'
import { validateAdventure } from './validate'
import { findUsages } from './walk'

const node = (id: string, type: StoryNode['type'], choices: Choice[] = [], extra: Partial<StoryNode> = {}): StoryNode => ({
  id,
  type,
  title: id,
  text: '',
  position: { x: 0, y: 0 },
  tags: [],
  choices,
  ...extra,
})
const go = (id: string, to: string, extra: Partial<Choice> = {}): Choice => ({ id, label: id, resolution: { type: 'goto', to }, ...extra })
const codes = (a: Adventure) => validateAdventure(a).map((p) => p.code)

describe('validation: samples are clean', () => {
  it('minimal and showcase have no errors', () => {
    for (const a of [minimal(), showcase()]) {
      const errors = validateAdventure(a).filter((p) => p.severity === 'error')
      expect(errors).toEqual([])
    }
  })
})

describe('validation: graph', () => {
  it('no start / multiple starts', () => {
    expect(codes(adventure({ nodes: [node('a', 'ending')] }))).toContain('noStart')
    expect(codes(adventure({ nodes: [node('a', 'start', [go('c', 'e')]), node('b', 'start', [go('d', 'e')]), node('e', 'ending')] }))).toContain('multipleStarts')
  })

  it('unreachable, dead end, cannot finish', () => {
    const a = adventure({
      nodes: [
        node('s', 'start', [go('c1', 'mid'), go('c2', 'stuck')]),
        node('mid', 'story', [go('c3', 'end')]),
        node('stuck', 'story'), // dead end
        node('island', 'story', [go('c4', 'end')]), // unreachable
        node('end', 'ending'),
      ],
    })
    const ps = validateAdventure(a)
    expect(ps.find((p) => p.code === 'deadEnd')?.nodeId).toBe('stuck')
    expect(ps.find((p) => p.code === 'unreachable')?.nodeId).toBe('island')
  })

  it('trapped loop vs a loop with an exit', () => {
    const trapped = adventure({
      nodes: [node('s', 'start', [go('c1', 'a'), go('c0', 'end')]), node('a', 'story', [go('c2', 'b')]), node('b', 'story', [go('c3', 'a')]), node('end', 'ending')],
    })
    expect(codes(trapped)).toContain('trappedLoop')
    const fine = adventure({
      nodes: [
        node('s', 'start', [go('c1', 'a')]),
        node('a', 'story', [go('c2', 'b')]),
        node('b', 'story', [go('c3', 'a'), go('c4', 'end')]),
        node('end', 'ending'),
      ],
    })
    expect(codes(fine)).not.toContain('trappedLoop')
    expect(codes(fine)).not.toContain('cannotFinish')
  })

  it('choices hidden behind a beat that does not exist make a dead end', () => {
    const a = adventure({ nodes: [node('s', 'start', [go('c1', 'e', { fromBeat: 3 })]), node('e', 'ending')] })
    expect(codes(a)).toContain('deadEnd')
    expect(codes(a)).toContain('beatOutOfRange')
  })

  it('$stay explore choices are not exits; gotoNode in onEnter is', () => {
    const a = adventure({
      nodes: [node('s', 'start', [go('look', '$stay')], { onEnter: [{ type: 'gotoNode', nodeId: 'e' }] }), node('e', 'ending')],
    })
    expect(codes(a)).not.toContain('deadEnd')
    expect(codes(a)).not.toContain('unreachable')
  })
})

describe('validation: references and logic', () => {
  it('broken refs, $return outside encounter, internal effects, choose in condition, unbound ref', () => {
    const a = adventure({
      nodes: [
        node('s', 'start', [
          go('c1', 'missing'),
          go('c2', '$return'),
          go('c3', 'e', {
            enabledIf: { type: 'hasItem', target: { type: 'choose', by: 'dm', from: 'group', prompt: '?' }, itemId: 'nope' },
            effects: [
              { type: '__emit', event: 'afterChoice' },
              { type: 'damage', target: { type: 'ref', name: 'ghosty' }, amount: 1 },
            ],
          }),
        ]),
        node('e', 'ending'),
      ],
    })
    const c = codes(a)
    expect(c).toContain('brokenRef')
    expect(c).toContain('returnOutsideEncounter')
    expect(c).toContain('internalEffect')
    expect(c).toContain('chooseInCondition')
    expect(c).toContain('unboundRef')
  })

  it('formulas and placeholders are checked', () => {
    const a = adventure({
      nodes: [
        node('s', 'start', [go('c1', 'e', { effects: [{ type: 'message', text: 'Hi {acting.name}, {= acting.NOPE} and {who.name}' }] })], {}),
        node('e', 'ending'),
      ],
    })
    const c = codes(a)
    expect(c).toContain('badPlaceholder')
  })

  it('a binding made earlier in the chain is fine (incl. into outcome effects)', () => {
    const a = adventure({
      nodes: [
        node('s', 'start', [
          {
            id: 'c1',
            label: 'x',
            effects: [{ type: 'bind', target: 'actingCharacter', as: 'hero' }],
            resolution: { type: 'goto', to: '$stay' },
          },
          {
            id: 'c2',
            label: 'y',
            effects: [{ type: 'bind', target: 'actingCharacter', as: 'hero' }],
            resolution: { type: 'check', chance: { base: 50 }, success: { to: 'e', effects: [{ type: 'message', text: '{hero.name} wins' }] }, failure: { to: 'e' } },
          },
        ]),
        node('e', 'ending'),
      ],
    })
    expect(codes(a)).not.toContain('unboundRef')
    expect(codes(a)).not.toContain('badPlaceholder')
  })

  it('health-off warnings', () => {
    const a = adventure({ nodes: [node('s', 'start', [go('c1', 'e', { effects: [{ type: 'damage', target: 'actingCharacter', amount: 2 }] })]), node('e', 'ending')] })
    expect(codes(a)).toContain('healthDisabled')
  })

  it('findUsages lists every place an item is used', () => {
    const uses = findUsages(showcase(), 'item', 'holy-relic')
    expect(uses.length).toBeGreaterThanOrEqual(3)
    expect(uses.some((u) => /Use the altar/.test(u.where))).toBe(true)
  })
})
