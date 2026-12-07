import { describe, expect, it } from 'vitest'
import adventureV1 from './fixtures/adventure.v1.json'
import saveV1 from './fixtures/save.v1.json'
import minimal from '../templates/samples/minimal.adventure.json'
import showcase from '../templates/samples/showcase.adventure.json'
import { createEmptyAdventure, loadAdventure, loadAdventureJson, loadSave, ADVENTURE_SCHEMA_VERSION } from './index'

describe('adventure loading', () => {
  it('loads the v1 fixture (fixtures are never deleted; every future version must still load them)', () => {
    const r = loadAdventure(adventureV1)
    expect(r.ok).toBe(true)
  })

  it('loads both sample adventures', () => {
    for (const sample of [minimal, showcase]) {
      const r = loadAdventure(sample)
      if (!r.ok) console.error(r.errors)
      expect(r.ok).toBe(true)
    }
  })

  it('createEmptyAdventure produces a valid adventure with system tags and one start node', () => {
    const a = createEmptyAdventure('Test')
    const r = loadAdventure(a)
    expect(r.ok).toBe(true)
    expect(a.tags.map((t) => t.id)).toEqual(expect.arrayContaining(['dead', 'ghost', 'allow-split']))
    expect(a.nodes.filter((n) => n.type === 'start')).toHaveLength(1)
  })

  it('rejects files from a newer app version with a clear message', () => {
    const r = loadAdventure({ ...adventureV1, schemaVersion: ADVENTURE_SCHEMA_VERSION + 1 })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors[0].message).toMatch(/newer version/)
  })

  it('rejects wrong kind, missing version and bad JSON', () => {
    expect(loadAdventure(saveV1).ok).toBe(false)
    const { schemaVersion: _v, ...noVersion } = adventureV1
    expect(loadAdventure(noVersion).ok).toBe(false)
    expect(loadAdventureJson('{not json').ok).toBe(false)
    expect(loadAdventure([]).ok).toBe(false)
  })

  it('reports readable paths for invalid content', () => {
    const bad = structuredClone(adventureV1) as Record<string, unknown>
    ;(bad.nodes as Array<Record<string, unknown>>)[0].type = 'banana'
    const r = loadAdventure(bad)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors.some((e) => e.path.startsWith('nodes.0.type'))).toBe(true)
  })

  it('accepts deeply nested logic (if → random → roll)', () => {
    const a = createEmptyAdventure()
    a.nodes[0].onEnter = [
      {
        type: 'if',
        when: { type: 'always' },
        then: [
          {
            type: 'random',
            options: [
              { weight: 1, effects: [{ type: 'roll', chance: { base: 50 }, success: [{ type: 'message', text: 'hi' }] }] },
            ],
          },
        ],
      },
    ]
    expect(loadAdventure(a).ok).toBe(true)
  })
})

describe('save loading', () => {
  it('loads the v1 save fixture', () => {
    const r = loadSave(saveV1)
    if (!r.ok) console.error(r.errors)
    expect(r.ok).toBe(true)
  })
})
