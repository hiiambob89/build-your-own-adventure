import { describe, expect, it } from 'vitest'
import { playerLog } from '../player/viewModel'
import { adventure, Driver } from './testkit'

describe('hidden scene titles', () => {
  it('an ending with a hidden title does not name itself to players', () => {
    const adv = adventure({
      nodes: [
        { id: 'a', type: 'start', title: 'Start', text: '', position: { x: 0, y: 0 }, tags: [], choices: [{ id: 'c', label: 'Go', resolution: { type: 'goto', to: 'z' } }] },
        { id: 'z', type: 'ending', title: 'The Secret Ending', hideTitle: true, text: 'Done.', position: { x: 0, y: 100 }, tags: [], choices: [] },
      ] as never,
    })
    const d = new Driver(adv, 1)
    d.choose('Go')
    expect(d.state.status).toBe('ended')
    expect(playerLog(d.state.log).filter((l) => l.text.includes('The Secret Ending'))).toEqual([])
  })
})
