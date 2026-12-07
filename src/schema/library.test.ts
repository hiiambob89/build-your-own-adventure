import { describe, expect, it } from 'vitest'
import starter from '../templates/starter.library.json'
import { createEmptyAdventure, describeMerge, extractLibrary, loadAdventure, loadLibrary, loadLibraryJson, mergeLibrary } from './index'

describe('library files', () => {
  it('starter pack loads and merges into an empty adventure that still validates', () => {
    const lib = loadLibrary(starter)
    expect(lib.ok).toBe(true)
    if (!lib.ok) return
    const { adventure, report } = mergeLibrary(createEmptyAdventure('x'), lib.data)
    expect(report.added.classes).toBe(4)
    expect(report.added.characters).toBe(4)
    expect(adventure.items.find((i) => i.id === 'healing-potion')).toBeTruthy()
    expect(loadAdventure(adventure).ok).toBe(true)
    expect(describeMerge(report)).toMatch(/Added/)
  })
  it('skip keeps existing defs, replace overwrites, system tags are never touched', () => {
    const lib = loadLibrary(starter)
    if (!lib.ok) throw new Error()
    const first = mergeLibrary(createEmptyAdventure('x'), lib.data).adventure
    first.items.find((i) => i.id === 'sword')!.name = 'My Sword'
    const skipped = mergeLibrary(first, lib.data, 'skip')
    expect(skipped.adventure.items.find((i) => i.id === 'sword')!.name).toBe('My Sword')
    expect(skipped.report.skipped.items).toBe(lib.data.items!.length)
    const replaced = mergeLibrary(first, lib.data, 'replace')
    expect(replaced.adventure.items.find((i) => i.id === 'sword')!.name).toBe('Sword')
    const sys = first.tags.find((t) => t.system)!
    const evil = { ...lib.data, tags: [{ ...sys, name: 'hacked' }] }
    expect(mergeLibrary(first, evil, 'replace').adventure.tags.find((t) => t.id === sys.id)!.name).toBe(sys.name)
  })
  it('extract → load roundtrip; leaves out system tags; rejects wrong kinds', () => {
    const adv = createEmptyAdventure('x')
    const lib = extractLibrary(adv, ['tags', 'items'])
    expect(lib.tags).toEqual([])
    expect(loadLibrary(JSON.parse(JSON.stringify(lib))).ok).toBe(true)
    expect(loadLibrary(adv).ok).toBe(false)
    expect(loadLibraryJson('{nope').ok).toBe(false)
  })
})

describe('starter pack adventure is playable', () => {
  it('a new-from-starter adventure can start a run', async () => {
    const { createRun } = await import('../engine')
    const lib = loadLibrary(starter)
    if (!lib.ok) throw new Error()
    const merged = mergeLibrary(createEmptyAdventure('x'), lib.data).adventure
    const adv = { ...merged, settings: { ...merged.settings, healthEnabled: true } }
    const run = createRun(adv, { seed: 1 })
    expect(Object.keys(run.characters)).toHaveLength(4)
    expect(run.characters['hero-fighter'].hp?.max).toBe(14)
    expect(run.sharedMoney?.gold ?? run.characters['hero-rogue'].money?.gold).toBeGreaterThanOrEqual(12)
  })
})
