import { describe, expect, it } from 'vitest'
import { getChoiceViews } from './choices'
import { adventure, Driver } from './testkit'

function adv() {
  const base = adventure()
  return adventure({
    tags: [...base.tags, { id: 'blade', name: 'Blade', kind: 'plain', scopes: ['item'] }],
    settings: { ...base.settings, inventoryMode: 'shared', healthEnabled: true, defaultMaxHp: 10 },
    items: [
      { id: 'sword', name: 'Short sword', tags: [{ tagId: 'blade' }] },
      { id: 'hatchet', name: 'Hatchet', tags: [{ tagId: 'blade' }] },
      { id: 'powder', name: 'Grey-purple powder', tags: [] },
      { id: 'rope', name: 'Rope', tags: [] },
    ] as never,
    characters: [
      {
        id: 'rook',
        name: 'Rook',
        stats: {},
        tags: [],
        items: [
          { itemId: 'sword', qty: 1 },
          { itemId: 'powder', qty: 1 },
          { itemId: 'rope', qty: 1 },
        ],
      },
    ] as never,
    nodes: [
      {
        id: 'vines',
        type: 'start',
        title: 'Vines',
        text: '',
        position: { x: 0, y: 0 },
        tags: [],
        choices: [
          {
            id: 'c-vines',
            label: 'Deal with the vines',
            resolution: { type: 'goto', to: '$stay' },
            useItem: {
              routes: [
                { itemTag: 'blade', to: 'beyond', text: 'You hack through.' },
                {
                  itemIds: ['powder'],
                  consume: true,
                  to: 'beyond',
                  text: 'The vines hiss and wither, and the wind throws the powder back in your face.',
                  effects: [{ type: 'damage', target: 'actingCharacter', amount: 3 }],
                },
              ],
            },
          },
        ],
      },
      { id: 'beyond', type: 'ending', title: 'Beyond', text: '', position: { x: 0, y: 0 }, tags: [], choices: [] },
    ] as never,
  })
}
const take = (d: Driver, itemId?: string) => d.act({ type: 'takeChoice', choiceId: 'c-vines', ...(itemId ? { itemId } : {}) })

describe('use an item', () => {
  it('offers what they carry', () => {
    const d = new Driver(adv(), 1)
    expect(getChoiceViews(d.adv, d.state)[0].items?.map((i) => i.name)).toEqual(['Grey-purple powder', 'Rope', 'Short sword'])
  })
  it('a set-up item works (matched by its tag); the log names it', () => {
    const d = take(new Driver(adv(), 1), 'sword')
    expect(d.state.groups[0].nodeId).toBe('beyond')
    expect(d.lastLogs(4)).toContain('Rook: Deal with the vines (Short sword)')
    expect(d.state.sharedItems.sword).toBe(1) // not used up
  })
  it('the powder works too, but is used up and hurts whoever used it', () => {
    const d = take(new Driver(adv(), 1), 'powder')
    expect(d.state.groups[0].nodeId).toBe('beyond')
    expect(d.state.sharedItems.powder ?? 0).toBe(0)
    expect(d.char('rook').hp!.current).toBe(7)
  })
  it('anything else: nothing happens, they stay', () => {
    const d = take(new Driver(adv(), 1), 'rope')
    expect(d.state.groups[0].nodeId).toBe('vines')
    expect(d.lastLogs(1)[0]).toBe('Nothing happens.')
    expect(take(new Driver(adv(), 1)).state.groups[0].nodeId).toBe('vines') // nothing picked
  })
  it("can't use what you don't carry", () => {
    const d = take(new Driver(adv(), 1), 'hatchet')
    expect(d.state.groups[0].nodeId).toBe('vines')
    expect(d.lastLogs(1)[0]).toBe("You don't have that.")
  })
})
