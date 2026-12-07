/** Procedural dungeons (engine/dungeon.ts). */
import { describe, expect, it } from 'vitest'
import starter from '../templates/starter.library.json'
import { createEmptyAdventure, loadLibrary, mergeLibrary, type Adventure, type DungeonConfig } from '../schema'
import { defaultDungeonConfig, getDungeonMap, withDungeons } from './dungeon'
import { validateAdventure } from './validate'
import { Driver } from './testkit'

function dungeonAdventure(patch: Partial<DungeonConfig> = {}): Adventure {
  const lib = loadLibrary(starter)
  if (!lib.ok) throw new Error('starter')
  const a = mergeLibrary(createEmptyAdventure('Dive'), lib.data).adventure
  a.settings = { ...a.settings, healthEnabled: true }
  const start = a.nodes.find((n) => n.type === 'start')!
  start.title = 'The Old Mine'
  start.dungeon = { ...defaultDungeonConfig(a), ...patch }
  start.choices = []
  return a
}

describe('dungeon generation', () => {
  it('is deterministic per seed, different across seeds, fixed with a config seed', () => {
    const a = dungeonAdventure()
    const ids = (x: Adventure) => x.nodes.map((n) => `${n.id}:${n.generated?.kind ?? ''}`).join('|')
    expect(ids(withDungeons(a, 1))).toBe(ids(withDungeons(structuredClone(a), 1)))
    expect(ids(withDungeons(a, 1))).not.toBe(ids(withDungeons(a, 2)))
    const fixed = dungeonAdventure({ seed: 42 })
    expect(ids(withDungeons(fixed, 1))).toBe(ids(withDungeons(fixed, 99)))
    expect(withDungeons(a, 1)).toBe(withDungeons(a, 1)) // cached
  })

  it('every floor is connected, has an entrance and a way down / out, and room counts respect the config', () => {
    const a = dungeonAdventure({ floors: 3, roomsPerFloor: { min: 5, max: 8 } })
    for (let seed = 1; seed <= 25; seed++) {
      const x = withDungeons(a, seed)
      for (let f = 1; f <= 3; f++) {
        const rooms = x.nodes.filter((n) => n.generated?.floor === f)
        expect(rooms.length).toBeGreaterThanOrEqual(5)
        expect(rooms.length).toBeLessThanOrEqual(8)
        const seen = new Set([rooms.find((r) => r.generated!.kind === 'entrance')!.id])
        const q = [...seen]
        while (q.length) {
          const cur = q.shift()
          for (const l of x.nodes.find((n) => n.id === cur)!.generated!.links) if (!seen.has(l)) (seen.add(l), q.push(l))
        }
        expect(seen.size).toBe(rooms.length)
        const down = rooms.find((r) => r.generated!.kind === 'stairs' || r.generated!.kind === 'boss')!
        expect(down.choices.some((c) => /Go down|Leave/.test(c.label))).toBe(true)
      }
      expect(x.nodes.some((n) => n.generated?.kind === 'boss')).toBe(true)
    }
  })

  it('the authored adventure and the generated one both validate without errors', () => {
    const a = dungeonAdventure()
    expect(validateAdventure(a).filter((p) => p.severity === 'error')).toEqual([])
    for (const seed of [1, 7, 33]) expect(validateAdventure(withDungeons(a, seed)).filter((p) => p.severity === 'error')).toEqual([])
  })

  it('play: enter, walk the map, the map reveals rooms, depth is tracked', () => {
    const a = withDungeons(dungeonAdventure({ rooms: { empty: 1, monster: 0, treasure: 0, trap: 0, shrine: 0 } }), 5)
    const d = new Driver(a, 5, 'dm')
    d.choose(/^Enter/)
    expect(d.node).toBe('dg-start-f1-r0'.replace('start', a.nodes.find((n) => n.dungeon)!.id))
    expect(d.state.gameTags.find((t) => t.tagId === 'dg-depth')?.value).toBe(1)
    let map = getDungeonMap(a, d.state)!
    expect(map.floor).toBe(1)
    expect(map.rooms.filter((r) => r.seen)).toHaveLength(1)
    d.choose(/^Go /)
    map = getDungeonMap(a, d.state)!
    expect(map.rooms.filter((r) => r.seen)).toHaveLength(2)
    expect(map.rooms.find((r) => r.here)!.seen).toBe(true)
  })

  it('monster rooms start a fight once; clearing the room stops it from coming back', () => {
    const a = withDungeons(dungeonAdventure({ rooms: { empty: 0, monster: 1, treasure: 0, trap: 0, shrine: 0 }, enemiesPerRoom: { min: 1, max: 1 } }), 3)
    const d = new Driver(a, 3, 'dm')
    d.choose(/^Enter/)
    d.choose(/^Go /)
    expect(d.state.combat).toBeTruthy()
    const room = d.state.groups[0].returnStack.at(-1)!
    for (let i = 0; i < 30 && d.state.combat; i++) {
      const hero = d.state.combat.heroIds.find((h) => !d.state.combat!.acted.includes(h) && !d.state.characters[h].tags.some((t) => t.tagId === 'dead'))
      const foe = d.state.combat.enemyIds.find((e) => d.state.characters[e] && !d.state.characters[e].tags.some((t) => t.tagId === 'dead'))
      if (!hero || !foe) break
      d.dm({ type: 'dmForceRoll', override: { type: 'success' } })
      d.act({ type: 'combatAct', actorId: hero, act: 'attack', targetIds: [foe] })
    }
    expect(d.state.combat).toBeUndefined()
    expect(d.node).toBe(room)
    const back = a.nodes.find((n) => n.id === room)!.choices.find((c) => c.label.startsWith('Go '))!
    d.act({ type: 'takeChoice', choiceId: back.id })
    const again = a.nodes.find((n) => n.id === d.node)!.choices.find((c) => c.resolution.type === 'goto' && c.resolution.to === room)!
    d.act({ type: 'takeChoice', choiceId: again.id })
    expect(d.node).toBe(room)
    expect(d.state.combat).toBeUndefined()
  })
})
