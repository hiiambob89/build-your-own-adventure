import { describe, expect, it } from 'vitest'
import { createRun } from './createRun'
import { adventure } from './testkit'

describe('tag starting values', () => {
  it('the world and every character begin with tags that have a starting value', () => {
    const base = adventure()
    const adv = adventure({
      tags: [
        ...base.tags,
        { id: 'sanity', name: 'Sanity', kind: 'plain', scopes: ['character'], hasValue: true, start: 10 },
        { id: 'alarm', name: 'Alarm', kind: 'plain', scopes: ['game'], hasValue: true, start: 3 },
        { id: 'night', name: 'Night', kind: 'plain', scopes: ['game'], start: 1 },
        { id: 'unused', name: 'Unused', kind: 'plain', scopes: ['game'], hasValue: true },
      ],
      characters: [
        { id: 'a', name: 'A', stats: {}, tags: [], items: [] },
        { id: 'b', name: 'B', stats: {}, tags: [{ tagId: 'sanity', value: 4 }], items: [] },
      ],
    })
    const s = createRun(adv, { seed: 1 })
    expect(s.gameTags).toEqual([{ tagId: 'alarm', value: 3 }, { tagId: 'night' }])
    expect(s.characters.a.tags).toContainEqual({ tagId: 'sanity', value: 10 })
    expect(s.characters.b.tags).toContainEqual({ tagId: 'sanity', value: 4 }) // the character's own value wins
  })
})
