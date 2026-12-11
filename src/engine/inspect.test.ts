import { describe, expect, it } from 'vitest'
import { adventure, Driver } from './testkit'

describe('inspect choices', () => {
  it('a choice that stays here with a description logs it as a pop-up and keeps the party in the scene', () => {
    const adv = adventure({
      nodes: [
        {
          id: 'room',
          type: 'start',
          title: 'Room',
          text: 'A room with a desk.',
          position: { x: 0, y: 0 },
          tags: [],
          choices: [
            { id: 'c-desk', label: 'Inspect the desk', resolution: { type: 'goto', to: '$stay', text: 'Ink stains, and a letter addressed to you.' } },
            { id: 'c-go', label: 'Leave', resolution: { type: 'goto', to: 'out', text: 'You leave.' } },
          ],
        },
        { id: 'out', type: 'ending', title: 'Out', text: '', position: { x: 0, y: 200 }, tags: [], choices: [] },
      ] as never,
    })
    const d = new Driver(adv, 1)
    d.choose('Inspect the desk')
    expect(d.state.groups[0].nodeId).toBe('room')
    const found = d.state.log.find((l) => l.message.startsWith('Ink stains'))
    expect(found?.detail?.popup).toBe('Inspect the desk')
    d.choose('Leave')
    const left = d.state.log.find((l) => l.message === 'You leave.')
    expect(left).toBeDefined()
    expect(left?.detail?.popup).toBeUndefined() // only staying choices pop up
  })
})
