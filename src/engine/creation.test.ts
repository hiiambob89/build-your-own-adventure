/** Player-made characters (addCharacter). */
import { describe, expect, it } from 'vitest'
import { Driver, showcase } from './testkit'

describe('addCharacter', () => {
  it('players need the setting; the DM can always add', () => {
    const d = new Driver(showcase(), 1, 'dm')
    d.act({ type: 'addCharacter', name: 'Tess', classId: 'rogue' })
    expect(d.lastLogs(1)[0]).toMatch(/turned off/)
    d.dm({ type: 'addCharacter', name: 'Tess', classId: 'rogue' })
    expect(d.state.characters['pc-tess']).toMatchObject({ name: 'Tess', classId: 'rogue' })
    expect(d.state.groups[0].characterIds).toContain('pc-tess')
  })
  it('builds from the class, spends bonus points within the budget and stat caps, de-duplicates ids', () => {
    const adv = showcase()
    adv.settings.allowPlayerCharacterCreation = true
    adv.settings.creationPoints = 2
    const d = new Driver(adv, 1)
    d.act({ type: 'addCharacter', name: 'Tess', classId: 'rogue', bonus: { DEX: 3 } })
    expect(d.lastLogs(1)[0]).toMatch(/only spend 2/)
    d.act({ type: 'addCharacter', name: 'Tess', classId: 'rogue', bonus: { DEX: 2 } })
    const rogue = adv.classes.find((c) => c.id === 'rogue')!
    const tess = d.state.characters['pc-tess']
    expect(tess.stats.DEX).toBe(Math.min(10, (rogue.baseStats.DEX ?? 3) + 2))
    expect(tess.hp?.max).toBe(rogue.baseMaxHp ?? adv.settings.defaultMaxHp)
    d.act({ type: 'addCharacter', name: 'Tess' })
    expect(d.state.characters['pc-tess-2']).toBeTruthy()
    d.act({ type: 'addCharacter', name: 'Bad', classId: 'nope' })
    expect(d.lastLogs(1)[0]).toMatch(/Unknown class/)
    d.act({ type: 'addCharacter', name: 'Bad', bonus: { LUCK: 1 } })
    expect(d.lastLogs(1)[0]).toMatch(/Unknown stat/)
  })
  it('an adventure with no premade characters can start empty and fill up', () => {
    const adv = showcase()
    adv.characters = []
    adv.settings.allowPlayerCharacterCreation = true
    const d = new Driver(adv, 1)
    expect(d.state.groups[0].characterIds).toEqual([])
    d.act({ type: 'addCharacter', name: 'Solo', classId: 'fighter' })
    expect(d.state.currentActorIds).toEqual(['pc-solo'])
  })
})
