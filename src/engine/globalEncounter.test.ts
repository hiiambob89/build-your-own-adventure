import { describe, expect, it } from 'vitest'
import { adventure } from './testkit'
import { validateAdventure } from './validate'

describe('validator: encounters a global rule drops in', () => {
  it('"return to the path" from them counts as going back to the map, not a dead end', () => {
    const base = adventure()
    const adv = adventure({
      tags: [...base.tags, { id: 'haunted', name: 'Haunted', kind: 'plain', scopes: ['node'] }],
      nodes: [
        { id: 'a', type: 'start', title: 'Hall', text: '', position: { x: 0, y: 0 }, tags: [{ tagId: 'haunted' }], choices: [{ id: 'c', label: 'On', resolution: { type: 'goto', to: 'z' } }] },
        { id: 'z', type: 'ending', title: 'Out', text: '', position: { x: 0, y: 0 }, tags: [], choices: [] },
      ] as never,
      pools: [
        {
          id: 'ghosts',
          name: 'Ghosts',
          entries: [
            {
              id: 'g',
              name: 'A ghost',
              weight: 1,
              resolution: 'probabilistic',
              node: {
                id: 'enc-g',
                type: 'encounter',
                title: 'A ghost',
                text: '',
                position: { x: 0, y: 0 },
                tags: [],
                choices: [{ id: 'c-g', label: 'Hold still', resolution: { type: 'goto', to: '$return' } }],
              },
            },
          ],
        },
      ] as never,
      triggers: [
        { id: 't', name: 'Ghost', on: 'enterNode', chance: { base: 30 }, when: { type: 'hasTag', target: 'currentNode', tagId: 'haunted' }, effects: [{ type: 'triggerEncounter', poolId: 'ghosts' }] },
      ] as never,
    })
    expect(validateAdventure(adv).filter((p) => p.code === 'cannotFinish' || p.code === 'unreachable')).toEqual([])
  })
})
