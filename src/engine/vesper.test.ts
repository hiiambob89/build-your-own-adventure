/** Vesper House sample: validates, and every ending is reachable through ordinary play. */
import { describe, expect, it } from 'vitest'
import vesper from '../templates/samples/vesper-house.adventure.json'
import { validateAdventure } from './validate'
import { Driver, load } from './testkit'
import { getCombatView } from './combat'

const adv = () => load(vesper)
const where = (d: Driver) => d.state.groups[0].nodeId
const g = (d: Driver, t: string) => d.state.gameTags.find((x) => x.tagId === t)
const has = (d: Driver, item: string) => Object.values(d.state.characters).some((c) => !c.enemy && (c.items[item] ?? 0) > 0) || (d.state.sharedItems[item] ?? 0) > 0

/** Answers whatever the game is waiting on. Returns true if it did something. */
function settle(d: Driver, win: boolean, fight: 'mercy' | 'attack'): boolean {
  const p = d.state.pendingInput
  if (p?.kind === 'minigame') {
    d.act({ type: 'minigameResult', resumeToken: p.resumeToken, success: win, score: win ? 1 : 3 })
    return true
  }
  if (p?.kind === 'chooseTarget') {
    d.act({ type: 'provideInput', resumeToken: p.resumeToken, characterIds: p.candidates.slice(0, 1) })
    return true
  }
  const c = d.state.combat
  if (c) {
    const enemy = c.enemyIds[0]
    const hero = c.heroIds.find((h) => !c.acted.includes(h) && (d.state.characters[h]?.hp?.current ?? 0) > 0) ?? c.heroIds.find((h) => !c.acted.includes(h))
    if (!hero) return (d.act({ type: 'combatEndTurn' }), true)
    if (fight === 'attack') return (d.act({ type: 'combatAct', actorId: hero, act: 'attack', targetIds: [enemy] }), true)
    if ((c.mercy?.[enemy] ?? 0) >= 100) return (d.act({ type: 'combatAct', actorId: hero, act: 'spare', targetIds: [enemy] }), true)
    const used = new Set(d.state.log.filter((l) => / · (Hum the lullaby|Show her the photograph|Say his name) →/.test(l.message)).map((l) => l.message.split(' · ')[1].split(' →')[0]))
    const next = [
      ['hum', 'Hum the lullaby'],
      ['photo', 'Show her the photograph'],
      ['name', 'Say his name'],
    ].find(([, n]) => !used.has(n))
    d.act({ type: 'combatAct', actorId: hero, act: 'act', actId: next ? next[0] : 'fault', targetIds: [enemy] })
    return true
  }
  return false
}

function take(d: Driver, id: string) {
  const before = d.state.log.length
  d.act({ type: 'takeChoice', choiceId: id })
  if (d.state.log.length === before) throw new Error(`choice ${id} did nothing at ${where(d)}`)
}

function play(d: Driver, pick: (d: Driver) => string, opts: { win?: boolean; fight?: 'mercy' | 'attack'; max?: number } = {}) {
  for (let i = 0; i < (opts.max ?? 400) && d.state.status !== 'ended'; i++) {
    if (settle(d, opts.win ?? true, opts.fight ?? 'mercy')) continue
    const visible = d
      .views()
      .filter((v) => v.enabled)
      .map((v) => v.choice.id)
    if (!visible.length) {
      d.act({ type: 'advanceBeat' })
      continue
    }
    const id = pick(d)
    take(d, visible.includes(id) ? id : visible[0])
  }
  return where(d)
}

/** Goes after the three memories and the key, then the attic. Lights a candle when dread gets high, like a person would. */
const seeker = (d: Driver): string => {
  if ((g(d, 'dread')?.value ?? 0) >= 7 && has(d, 'candle') && !d.state.combat && !d.state.pendingInput) d.act({ type: 'useItem', characterId: 'ines', itemId: 'candle' })
  const need = !g(d, 'memsong') ? 'nursery' : !g(d, 'memphoto') ? 'study' : !g(d, 'memname') ? 'bedroom' : undefined
  const key = has(d, 'brass-key')
  const visits = d.state.visits ?? {}
  switch (where(d)) {
    case 'start':
      return 'c-in'
    case 'foyer':
      return !need && !key ? 'c-kitchen' : 'c-upstairs'
    case 'kitchen':
      return key ? 'c-kitchen-back' : 'c-cellar'
    case 'cellar':
      return key ? 'c-cellar-up' : 'c-jar'
    case 'hallway':
      if (!need) return key ? 'c-attic' : 'c-hall-down'
      return visits[need] ? `c-to-${need}` : 'c-walk'
    case 'nursery':
      return g(d, 'memsong') ? 'c-nursery-out' : 'c-musicbox'
    case 'study':
      return g(d, 'memphoto') ? 'c-study-out' : 'c-puzzle'
    case 'bedroom':
      return g(d, 'memname') ? 'c-bedroom-out' : 'c-mirror'
    case 'red-room':
      return 'c-red-out'
    case 'rewind':
      return 'c-rewind-up'
    default:
      return 'c-parlor-back'
  }
}

describe('Vesper House', () => {
  it('validates with no errors or warnings', () => {
    expect(validateAdventure(adv()).map((p) => p.message)).toEqual([])
  })
  it('laid to rest: find the music box, the photograph and his name, then ACT and SPARE (several seeds)', () => {
    for (const seed of process.env.PACING ? Array.from({ length: 40 }, (_, i) => i + 1) : [1, 2, 3, 4, 5, 6]) {
      const d = new Driver(adv(), seed)
      const end = play(d, seeker)
      if (process.env.PACING) console.log(`seed ${seed}: ${end} · choices ${d.state.turns} · rewinds ${g(d, 'loops')?.value} · dread ${g(d, 'dread')?.value}`)
      expect(end, `seed ${seed}: ${d.lastLogs(5).join(' | ')}`).toBe('end-rest')
    }
  })
  it('exorcised: go up with only the key and fight her', () => {
    const d = new Driver(adv(), 2)
    const end = play(
      d,
      (d) => {
        const key = has(d, 'brass-key')
        const w = where(d)
        if (w === 'start') return 'c-in'
        if (w === 'foyer') return key ? 'c-upstairs' : 'c-kitchen'
        if (w === 'kitchen') return key ? 'c-kitchen-back' : 'c-cellar'
        if (w === 'cellar') return key ? 'c-cellar-up' : 'c-jar'
        if (w === 'hallway') return 'c-attic'
        return 'c-rewind-up'
      },
      { fight: 'attack' },
    )
    expect(end).toBe('end-exorcised')
  })
  it('without the memories her ACT options are missing: only "it wasn\'t your fault" and the flashlight', () => {
    const d = new Driver(adv(), 2)
    play(
      d,
      (d) => {
        const key = has(d, 'brass-key')
        const w = where(d)
        if (w === 'start') return 'c-in'
        if (w === 'foyer') return key ? 'c-upstairs' : 'c-kitchen'
        if (w === 'kitchen') return key ? 'c-kitchen-back' : 'c-cellar'
        if (w === 'cellar') return key ? 'c-cellar-up' : 'c-jar'
        return 'c-attic'
      },
      { max: 12 },
    )
    expect(d.state.combat).toBeDefined()
    const view = getCombatView(d.adv, d.state)
    expect(view?.enemies[0].acts.map((a) => a.id).sort()).toEqual(['fault', 'light'])
    const r = d.act({ type: 'combatAct', actorId: d.state.combat!.heroIds[0], act: 'act', actId: 'hum', targetIds: [d.state.combat!.enemyIds[0]] })
    expect(d.lastLogs(1)[0]).toMatch(/can't do that yet/)
    void r
  })
  it('part of the house: dread reaches 10', () => {
    const d = new Driver(adv(), 3)
    const end = play(
      d,
      (d) => {
        const w = where(d)
        const v = d
          .views()
          .filter((x) => x.enabled)
          .map((x) => x.choice.id)
        if (w === 'start') return 'c-in'
        if (w === 'foyer') return v.includes('c-door') ? 'c-door' : 'c-dining'
        if (w === 'dining') return v.find((x) => x === 'c-milk' || x === 'c-chair') ?? 'c-dining-back'
        return v[0]
      },
      { win: false },
    )
    expect(end).toBe('end-kept')
    expect(g(d, 'dread')?.value).toBeGreaterThanOrEqual(10)
  })
  it('walking away: after the first rewind the front door opens', () => {
    const d = new Driver(adv(), 4)
    const end = play(d, (d) => {
      const w = where(d)
      if (w === 'start') return 'c-in'
      if (w === 'rewind') return 'c-rewind-up'
      if (w === 'foyer') return (g(d, 'loops')?.value ?? 0) >= 1 ? 'c-leave' : 'c-parlor'
      return 'c-parlor-back'
    })
    expect(end).toBe('end-walkaway')
    expect(g(d, 'loops')?.value).toBe(1)
  })
  it('midnight, again: the third rewind keeps you', () => {
    const d = new Driver(adv(), 5)
    const end = play(d, (d) => {
      const w = where(d)
      if (w === 'start') return 'c-in'
      if (w === 'rewind') return 'c-rewind-up'
      if (w === 'foyer') return 'c-parlor'
      return 'c-parlor-back'
    })
    expect(end).toBe('end-loop')
    expect(g(d, 'loops')?.value).toBe(3)
  })
  it('secrets: typing finds them (winding the clock back buys time); players never see them listed', () => {
    const d = new Driver(adv(), 1)
    d.act({ type: 'advanceBeat' })
    take(d, 'c-in')
    take(d, 'c-parlor')
    take(d, 'c-parlor-back')
    expect(d.views().map((v) => v.choice.id)).not.toContain('s-clock')
    const before = g(d, 'clock')?.value ?? 0
    d.act({ type: 'tryCommand', text: 'Wind the clock back' })
    expect(d.state.log.some((l) => /bought some time/.test(l.message))).toBe(true)
    expect(g(d, 'clock')?.value).toBeLessThan(before)
    d.act({ type: 'tryCommand', text: 'wind clock' })
    expect(d.lastLogs(1)[0]).toMatch(/nothing happens/) // once only
  })

  it('counting the doors pops up a description with the numbers filled in', () => {
    const d = new Driver(adv(), 1)
    d.act({ type: 'advanceBeat' })
    take(d, 'c-in')
    take(d, 'c-upstairs')
    expect(d.state.groups[0].nodeId).toBe('hallway')
    d.act({ type: 'tryCommand', text: 'count the doors' })
    const pop = d.state.log.find((l) => l.detail?.popup === 'Count the doors')
    expect(pop?.message).toMatch(/^You count them out loud\. \d+\. You count again\. \d+\./)
  })
})
