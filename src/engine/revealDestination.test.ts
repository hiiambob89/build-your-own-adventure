import { describe, expect, it } from 'vitest'
import { getChoiceViews } from './choices'
import { adventure, Driver } from './testkit'

function adv(hideTitle = false) {
  return adventure({
    nodes: [
      {
        id: 'yard',
        type: 'start',
        title: 'Courtyard',
        text: '',
        position: { x: 0, y: 0 },
        tags: [],
        choices: [
          { id: 'c-path', label: 'Take the overgrown path', revealDestination: true, resolution: { type: 'goto', to: 'altar' } },
          { id: 'c-stair', label: 'Take the narrow stair', visitedLabel: 'Down to the trial again', resolution: { type: 'goto', to: 'trial' } },
        ],
      },
      { id: 'altar', type: 'story', title: 'The altar', hideTitle, text: '', position: { x: 0, y: 0 }, tags: [], choices: [{ id: 'c-back', label: 'Back', resolution: { type: 'goto', to: 'yard' } }] },
      { id: 'trial', type: 'story', title: 'The trial', text: '', position: { x: 0, y: 0 }, tags: [], choices: [{ id: 'c-back2', label: 'Back up', resolution: { type: 'goto', to: 'yard' } }] },
    ] as never,
  })
}
const view = (d: Driver, id: string) => getChoiceViews(d.adv, d.state).find((v) => v.choice.id === id)!

describe('revealing where a choice leads', () => {
  it('says nothing until they have been there, then "→ scene" / the visited label', () => {
    const d = new Driver(adv(), 1)
    expect(view(d, 'c-path')).toMatchObject({ label: 'Take the overgrown path', leadsTo: undefined })
    expect(view(d, 'c-stair').label).toBe('Take the narrow stair')
    d.choose('Take the overgrown path').choose('Back')
    expect(view(d, 'c-path').leadsTo).toBe('The altar')
    expect(view(d, 'c-stair').label).toBe('Take the narrow stair') // not been down there yet
    d.choose('Take the narrow stair').choose('Back up')
    expect(view(d, 'c-stair').label).toBe('Down to the trial again')
  })

  it("a scene with a hidden title isn't named to players (the DM still sees it)", () => {
    const d = new Driver(adv(true), 1)
    d.choose('Take the overgrown path').choose('Back')
    expect(view(d, 'c-path').leadsTo).toBeUndefined()
    const dm = new Driver(adv(true), 1, 'dm')
    dm.choose('Take the overgrown path').choose('Back')
    expect(view(dm, 'c-path').leadsTo).toBe('The altar')
  })
})
