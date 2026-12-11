import { describe, expect, it } from 'vitest'
import { adventure, Driver } from './testkit'

/** The "Which Way?" case: Right goes right when flip1 is off, left when on; flip1 flips after each pick. */
function whichWay(numbered = false) {
  const base = adventure()
  const off = { type: 'tagValue', target: 'game', tagId: 'flip1', op: '==', value: 0 }
  const back = { id: 'c-back', label: 'Back', resolution: { type: 'goto', to: 'which' } }
  return adventure({
    tags: [...base.tags, { id: 'flip1', name: 'flip1', kind: 'plain', scopes: ['game'], ...(numbered ? { hasValue: true, start: 0 } : {}) }],
    nodes: [
      {
        id: 'which',
        type: 'start',
        title: 'Which Way?',
        text: '',
        position: { x: 0, y: 0 },
        tags: [],
        choices: [
          {
            id: 'c-right',
            label: 'Right',
            resolution: { type: 'branch', routes: [{ when: off, to: 'right' }], otherwise: { to: 'left' } },
            afterEffects: [{ type: 'toggleTag', target: 'game', tagId: 'flip1' }],
          },
        ],
      },
      { id: 'right', type: 'story', title: 'A Path (right)', text: '', position: { x: 0, y: 0 }, tags: [], choices: [back] },
      { id: 'left', type: 'story', title: 'A Path (left)', text: '', position: { x: 0, y: 0 }, tags: [], choices: [back] },
    ] as never,
  })
}

describe('flip a tag after the result', () => {
  for (const numbered of [false, true])
    it(`alternates right, left, right… (${numbered ? 'number tag 0 ↔ 1' : 'on/off tag'})`, () => {
      const d = new Driver(whichWay(numbered), 1)
      const went: string[] = []
      for (let i = 0; i < 4; i++) {
        d.choose('Right')
        went.push(d.state.groups[0].nodeId)
        d.choose('Back')
      }
      expect(went).toEqual(['right', 'left', 'right', 'left'])
    })
})
