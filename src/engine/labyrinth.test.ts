/**
 * The Crimson Labyrinth (Kaden's adventure, built from tools/generate-crimson-labyrinth.py): every route plays through.
 * If the adventure is edited later, update the expectations here with it.
 */
import { describe, expect, it } from 'vitest'
import raw from '../templates/projects/the-crimson-labyrinth.adventure.json'
import { parseLevel, solveLevel } from '../minigames/platform'
import { buildView, playerLog } from '../player/viewModel'
import { loadAdventure, type Adventure } from '../schema'
import { Driver } from './testkit'
import { getCombatView } from './combat'
import { averageHits, botDodge } from '../minigames/dodgeBot'
import { validateAdventure } from './validate'

const r = loadAdventure(raw)
if (!r.ok) throw new Error(JSON.stringify(r.errors.slice(0, 5)))
const adv = r.data as Adventure
const title = (d: Driver) => [...adv.nodes, ...adv.pools.flatMap((p) => p.entries.map((e) => e.node))].find((n) => n.id === d.node)?.title

/** Take a visible, enabled choice in the current scene by its label. */
function pick(d: Driver, label: string) {
  const v = d.views().find((x) => x.choice.label === label)
  if (!v)
    throw new Error(
      `"${label}" not offered in "${title(d)}". Offered: ${d
        .views()
        .map((x) => x.choice.label)
        .join(' | ')}`,
    )
  if (!v.enabled) throw new Error(`"${label}" is locked in "${title(d)}"`)
  d.act({ type: 'takeChoice', choiceId: v.choice.id })
  if (d.state.status === 'awaitingInput' && d.state.pendingInput?.kind !== 'minigame') throw new Error(`unexpected input: ${JSON.stringify(d.state.pendingInput)}`)
}
function game(d: Driver, success: boolean) {
  const p = d.state.pendingInput
  if (p?.kind !== 'minigame') throw new Error(`no mini-game pending in "${title(d)}"`)
  d.act({ type: 'minigameResult', resumeToken: p.resumeToken, success, score: 0 })
}
const at = (d: Driver, t: string) => expect(title(d)).toBe(t)
/** The current scene's text as players read it (conditional bits filled in). */
const renderSceneText = (d: Driver) => buildView(adv, d.state).slides[0]
/** Take a choice; if a phantom turns up on the way, keep still until it's gone. */
function walk(d: Driver, label: string) {
  pick(d, label)
  for (let i = 0; i < 5 && title(d) === 'A phantom'; i++) pick(d, 'Keep very still')
}
const phantomsLeft = (d: Driver) => d.state.gameTags.find((t) => t.tagId === 'phantoms_left')?.value ?? 0
/** Put the party in the structure's gatehouse (DM jump). */
function inStructure(seed: number) {
  const d = new Driver(adv, seed, 'dm')
  d.act({ type: 'dmJump', groupId: d.state.groups[0].id, nodeId: 'w-gate', runOnEnter: false }, 'dm')
  return d
}
/** Walk back and forth until a phantom appears. */
function meetPhantom(d: Driver) {
  for (let i = 0; i < 60 && title(d) !== 'A phantom'; i++) pick(d, title(d) === 'The gatehouse' ? 'Go through the left door' : 'Back to the gatehouse')
  at(d, 'A phantom')
}
const heroes = ['pc-1', 'pc-2', 'pc-3']
/** The shortest way through the maze: A1 → A2 → A3 → B3 → B4 → C4 → C3 → D3 → D4 → the pillar (the hinged floor in B4 can drop you back to B3). */
function throughMaze(d: Driver) {
  pick(d, 'Go down into the corridors')
  const route: [string, string][] = [
    ['Corridors A1', 'Go south'],
    ['Corridors A2', 'Go south'],
    ['Corridors A3', 'Go east'],
    ['Corridors B3', 'Go south'],
    ['Corridors B4', 'Go east'],
    ['Corridors C4', 'Go north'],
    ['Corridors C3', 'Go east'],
    ['Corridors D3', 'Go south'],
    ['Corridors D4', 'Go east'],
  ]
  for (let i = 0; i < 60 && title(d) !== 'A basin of still water' && d.state.status === 'playing'; i++) {
    const step = route.find(([room]) => room === title(d))
    if (!step) throw new Error(`lost in the maze at ${title(d)}`)
    pick(d, step[1])
  }
}
/**
 * The Warden fight, played like a person would: strikes land anywhere from a graze to a good hit (rarely dead centre),
 * and each dodge round takes the dodging bot's hits plus `sloppy` extra (a human misjudging). `mercy`: ACT and SPARE instead.
 */
type Play = { mercy?: boolean; sloppy?: number; lo?: number; hi?: number }
function fightWarden(d: Driver, seed: number, play: Play = {}) {
  let r = seed * 2654435761
  const rand = () => ((r = (r * 1103515245 + 12345) >>> 0), r / 2 ** 32)
  const { lo = 0.3, hi = 0.95, sloppy = 1 } = play
  for (let i = 0; i < 400 && d.state.combat; i++) {
    const p = d.state.pendingInput
    if (p?.kind === 'minigame' && p.game.kind === 'dodge') {
      const g = p.game
      const hits = botDodge({ patterns: g.patterns ?? ['rain'], seconds: g.seconds, speed: g.speed, soul: g.soul, box: g.box, shrinkTo: g.shrinkTo }, 0, 0, seed * 31 + i) + (rand() < 0.7 ? sloppy : 0)
      d.act({ type: 'minigameResult', resumeToken: p.resumeToken, success: hits === 0, score: hits })
      continue
    }
    const cv = getCombatView(adv, d.state)!
    const hero = cv.heroes.find((h) => !h.dead && !h.acted)
    const foe = cv.enemies.find((e) => !e.dead && !e.spared)
    if (!hero || !foe || cv.phase !== 'heroes') throw new Error(`stuck in the fight: ${JSON.stringify(d.state.pendingInput ?? cv.phase)}`)
    if (play.mercy) {
      if (foe.mercy >= foe.spareAt) d.act({ type: 'combatAct', actorId: hero.id, act: 'spare', targetIds: [foe.id] })
      else if (foe.acts.length) d.act({ type: 'combatAct', actorId: hero.id, act: 'act', actId: foe.acts[foe.acts.length - 1].id, targetIds: [foe.id] })
      else d.act({ type: 'combatAct', actorId: hero.id, act: 'attack', targetIds: [foe.id], power: lo + rand() * (hi - lo) })
    } else d.act({ type: 'combatAct', actorId: hero.id, act: 'attack', targetIds: [foe.id], power: lo + rand() * (hi - lo) })
  }
}
const attackOnce = (d: Driver, actor: string) => {
  d.dm({ type: 'dmForceRoll', override: { type: 'success' } })
  d.act({ type: 'combatAct', actorId: actor, act: 'attack', targetIds: ['phantom#1'] })
}
const offered = (d: Driver, label: string) => d.views().some((v) => v.choice.label === label)
const has = (d: Driver, item: string) => (d.state.sharedItems?.[item] ?? 0) > 0 || Object.values(d.state.characters).some((c) => (c.items?.[item] ?? 0) > 0)
const on = (d: Driver, tag: string) => d.state.gameTags.some((t) => t.tagId === tag && (t.value ?? 1) !== 0)

/** Opening → copper key (left) → chest (right) → back at Which Way? with the iron key and the glass orb. */
function opening(d: Driver) {
  ;(pick(d, 'Step inside'), at(d, 'Entrance hall'))
  ;(pick(d, 'Go deeper'), at(d, 'Fork in the passage'))
  ;(pick(d, 'Go straight'), at(d, 'Dead End'))
  pick(d, 'Read the note')
  expect(d.state.log.at(-1)?.detail?.popup).toBe('Read the note')
  ;(pick(d, 'Go back'), at(d, 'Fork in the passage'))
  ;(pick(d, 'Go straight'), at(d, 'After Dead End'))
  ;(pick(d, 'Continue'), at(d, 'Which Way?'))
  ;(pick(d, 'Try the iron-locked door'), at(d, 'Which Way?')) // won't budge yet
  ;(pick(d, 'East'), at(d, 'A Path (right)')) // flip1 starts on: right first
  ;(pick(d, 'Go to the nook'), at(d, 'The copper-locked chest'))
  pick(d, 'Force the chest open') // zap
  expect(offered(d, 'Unlock it with the copper key')).toBe(false)
  ;(pick(d, 'Go back'), pick(d, 'Go back'), at(d, 'Which Way?'))
  ;(pick(d, 'East'), at(d, 'A Path (left)')) // flipped: now left
  pick(d, 'Search the rubble')
  expect(has(d, 'copper-key')).toBe(true)
  ;(pick(d, 'Go back'), pick(d, 'East'), at(d, 'A Path (right)'))
  ;(pick(d, 'Go to the nook'), pick(d, 'Unlock it with the copper key'))
  expect(has(d, 'iron-key') && has(d, 'glass-orb') && !has(d, 'copper-key')).toBe(true)
  ;(pick(d, 'Go back'), pick(d, 'Go back'), at(d, 'Which Way?'))
}
function trialAndBody(d: Driver) {
  ;(pick(d, 'Take the narrow passage'), at(d, 'The sealed door'))
  ;(pick(d, 'Answer the door'), game(d, false)) // wrong: bitten, still here
  at(d, 'The sealed door')
  ;(pick(d, 'Answer the door'), game(d, true))
  at(d, 'A stripped man')
  pick(d, 'Pick up the body')
  expect(has(d, 'body')).toBe(true)
  ;(pick(d, 'Back to the courtyard'), at(d, 'The courtyard'))
}
function crossLedges(d: Driver) {
  ;(pick(d, 'Take the crumbling path'), at(d, 'The broken ledges'))
  ;(pick(d, 'Cross the ledges'), game(d, false))
  at(d, 'The broken ledges')
  ;(pick(d, 'Cross the ledges'), game(d, true))
  at(d, 'The merchant')
}

describe('The Crimson Labyrinth', () => {
  it('loads without repairs and has no problems', () => {
    expect(r.ok && r.repaired).toBeFalsy()
    expect(validateAdventure(adv).map((p) => `${p.severity}: ${p.message}`)).toEqual([])
  })

  it('the ledges level can be beaten', () => {
    const g = adv.nodes.find((n) => n.title === 'The broken ledges')!.choices[0].effects![0] as { game: { level: string[] } }
    expect(solveLevel(parseLevel(g.game.level))).toBeDefined()
  })

  it('crimson door → revive the man (whisper, half HP) → quiet hole → the end', () => {
    const d = new Driver(adv, 3)
    opening(d)
    pick(d, 'Look closely at the door frame')
    expect(d.state.log.at(-1)?.message).toContain('blue')
    ;(pick(d, 'East'), at(d, 'A Path (left)'))
    pick(d, 'Look closely at the door frame')
    expect(d.state.log.at(-1)?.message).toContain('crimson')
    ;(pick(d, 'Try the iron-locked door'), at(d, 'The crimson room'))
    expect(has(d, 'iron-key')).toBe(false) // melted
    expect(d.views().find((v) => v.choice.label === 'Leave through the archway')?.enabled).toBe(false)
    pick(d, 'Set the glass orb on the pedestal')
    expect(has(d, 'crimson-orb')).toBe(true)
    ;(pick(d, 'Leave through the archway'), at(d, 'The courtyard'))
    ;(pick(d, 'Try the heavy door'), at(d, 'The courtyard')) // won't budge yet
    trialAndBody(d)
    ;(pick(d, 'Take the overgrown path'), at(d, 'The altar'))
    pick(d, 'Examine the altar')
    const before = Object.values(d.state.characters).map((c) => c.hp!.current)
    d.act({ type: 'tryCommand', text: 'lay the body on the altar' })
    Object.values(d.state.characters).forEach((c, i) => expect(c.hp!.current).toBe(before[i] - Math.trunc(before[i] / 2)))
    expect(on(d, 'man-revived') && on(d, 'spell-true')).toBe(true)
    // the whisper: the acting player sees it; another player and the TV don't
    const actor = d.state.currentActorIds[0]
    const other = Object.keys(d.state.characters).find((id) => id !== actor)!
    const seen = (viewer: string[]) =>
      playerLog(buildView(adv, d.state, viewer).recent)
        .map((l) => l.text)
        .join('\n')
    expect(seen([actor])).toContain("don't trust him")
    expect(seen([other])).not.toContain("don't trust him")
    expect(seen([other])).toContain('whispers something only they can hear')
    expect(seen([])).not.toContain("don't trust him")
    pick(d, 'Back to the courtyard')
    // paths they've walked now say where they go; the one they haven't doesn't
    const lead = (l: string) => d.views().find((v) => v.choice.label === l)?.leadsTo
    expect([lead('Take the overgrown path'), lead('Take the narrow passage'), lead('Take the crumbling path')]).toEqual(['The altar', 'The sealed door', undefined])
    ;(pick(d, 'Try the heavy door'), at(d, 'Two sealed holes'))
    expect(d.views().some((v) => v.choice.label.startsWith("Speak the merchant's"))).toBe(false)
    pick(d, "Speak the stranger's words over the right hole")
    ;(pick(d, 'Climb down the quiet hole'), at(d, 'The quiet tunnel'))
    ;(pick(d, 'Follow the tunnel'), at(d, 'Onwards and upwards'))
    // the wooden structure: phantoms may turn up on the way; keep still and carry on
    for (const l of ['Go into the wooden structure', 'Climb the ladder', 'Go up', 'Push the heavy door']) walk(d, l)
    at(d, 'Beyond the structure')
    throughMaze(d)
    at(d, 'A basin of still water')
    pick(d, 'Drink from the basin')
    ;(pick(d, 'Follow the slope down'), at(d, 'The hall before the pillar'))
    pick(d, 'Step into the ring')
    expect(d.state.combat).toBeDefined()
    fightWarden(d, 7, { mercy: true })
    at(d, 'The red pillar')
    expect(on(d, 'warden-spared')).toBe(true)
    d.act({ type: 'takeChoice', choiceId: 'c-pillar-orb', itemId: 'crimson-orb' })
    at(d, 'Through the red pillar')
    expect(d.state.status).toBe('ended')
  })

  it('blue door → hand the body to the merchant → whistling hole; the powder blows back', () => {
    const d = new Driver(adv, 5)
    opening(d)
    ;(pick(d, 'Try the iron-locked door'), at(d, 'The blue room'))
    pick(d, 'Set the glass orb on the pedestal')
    expect(has(d, 'blue-orb')).toBe(true)
    ;(pick(d, 'Leave through the archway'), at(d, 'The courtyard'))
    crossLedges(d)
    expect(offered(d, 'Hand over the body')).toBe(false)
    pick(d, 'Talk to him')
    expect(has(d, 'powder')).toBe(true)
    pick(d, 'Ask about the powder')
    pick(d, 'Head back to the courtyard')
    trialAndBody(d)
    crossLedges(d)
    pick(d, 'Hand over the body')
    expect(on(d, 'body-burned') && on(d, 'spell-merchant') && !has(d, 'body')).toBe(true)
    pick(d, 'Head back to the courtyard')
    // the body is gone for good
    ;(pick(d, 'Take the narrow passage'), pick(d, 'Go through'), at(d, 'A stripped man'))
    expect(offered(d, 'Pick up the body')).toBe(false)
    pick(d, 'Back to the courtyard')
    ;(pick(d, 'Try the heavy door'), at(d, 'Two sealed holes'))
    pick(d, "Speak the merchant's words over the left hole")
    ;(pick(d, 'Climb down the whistling hole'), at(d, 'The whistling tunnel'))
    // the vines: no "use the powder" button; you pick what to use
    expect(d.views().some((v) => /powder/i.test(v.choice.label))).toBe(false)
    expect(d.views().find((v) => v.choice.label === 'Push on into the wind')?.enabled).toBe(false)
    const vines = d.views().find((v) => v.choice.label === 'Deal with the vines')!
    expect(vines.items?.map((i) => i.id)).toEqual(expect.arrayContaining(['short-sword', 'hatchet', 'powder', 'blue-orb']))
    d.act({ type: 'takeChoice', choiceId: vines.choice.id, itemId: 'blue-orb' })
    expect(d.lastLogs(1)[0]).toBe('That does nothing to the vines.')
    const actor = d.state.currentActorIds[0] ?? 'pc-1'
    const h0 = d.char(actor).hp!.current
    d.act({ type: 'takeChoice', choiceId: vines.choice.id, itemId: 'powder' }) // works, but the wind blows it back
    expect(d.char(actor).hp!.current).toBe(h0 - 3)
    expect(has(d, 'powder')).toBe(false)
    expect(on(d, 'vines-cleared')).toBe(true)
    for (let i = 0; i < 20 && title(d) === 'The whistling tunnel' && d.state.status === 'playing'; i++) pick(d, 'Push on into the wind')
    expect(['Onwards and upwards', 'Lost in the labyrinth']).toContain(title(d))
  })

  it('revive the man, then lie to the merchant: both holes open and the party can split', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const d = new Driver(adv, seed)
      opening(d)
      ;(pick(d, 'Try the iron-locked door'), pick(d, 'Set the glass orb on the pedestal'), pick(d, 'Leave through the archway'))
      crossLedges(d)
      ;(pick(d, 'Talk to him'), pick(d, 'Head back to the courtyard'))
      trialAndBody(d)
      pick(d, 'Take the overgrown path')
      d.act({ type: 'tryCommand', text: 'put the body on the altar' })
      expect(on(d, 'spell-true')).toBe(true)
      pick(d, 'Back to the courtyard')
      crossLedges(d)
      expect(offered(d, 'Hand over the body')).toBe(false)
      pick(d, 'Tell him his brother is dead')
      if (!on(d, 'spell-merchant')) {
        expect(on(d, 'merchant-cold')).toBe(true) // caught: he won't deal again
        expect(offered(d, 'Tell him his brother is dead')).toBe(false)
        continue
      }
      ;(pick(d, 'Head back to the courtyard'), pick(d, 'Try the heavy door'), at(d, 'Two sealed holes'))
      ;(pick(d, "Speak the merchant's words over the left hole"), pick(d, "Speak the stranger's words over the right hole"))
      d.act({ type: 'splitParty', characterIds: ['pc-1'] })
      expect(d.state.groups.length).toBe(2)
      return
    }
    throw new Error('no seed believed the lie')
  })

  it('reviving a fallen companion at the altar costs everyone half their HP', () => {
    const d = new Driver(adv, 2, 'dm')
    d.act({ type: 'dmJump', groupId: d.state.groups[0].id, nodeId: 'Xav9aeOEuG', runOnEnter: false }, 'dm')
    d.state.characters['pc-3'].hp!.current = 0
    d.state.characters['pc-3'].tags.push({ tagId: 'dead' })
    d.act({ type: 'tryCommand', text: 'revive our friend', actorIds: ['pc-1'] })
    const p = d.state.pendingInput
    if (p?.kind === 'chooseTarget') d.act({ type: 'provideInput', resumeToken: p.resumeToken, characterIds: ['pc-3'] })
    expect(d.state.characters['pc-3'].tags.some((t) => t.tagId === 'dead')).toBe(false)
    expect(d.char('pc-1').hp!.current).toBe(5)
    expect(d.lastLogs(6)).toContain('Rook: “revive our friend”')
    expect(d.lastLogs(6).join('\n')).not.toContain('Examine the altar')
  })

  it('a blade cuts the vines without hurting anyone', () => {
    const d = new Driver(adv, 4, 'dm')
    d.act({ type: 'dmJump', groupId: d.state.groups[0].id, nodeId: 'whistling-tunnel', runOnEnter: false }, 'dm')
    const hp = Object.values(d.state.characters).map((c) => c.hp!.current)
    d.act({ type: 'takeChoice', choiceId: 'c-hard-vines', itemId: 'hatchet' })
    expect(on(d, 'vines-cleared')).toBe(true)
    expect(Object.values(d.state.characters).map((c) => c.hp!.current)).toEqual(hp)
    expect(has(d, 'hatchet')).toBe(true) // not used up
    expect(d.views().find((v) => v.choice.label === 'Push on into the wind')?.enabled).toBe(true)
  })

  it('phantoms turn up in the wooden structure (only there) until none are left', () => {
    const d = inStructure(11)
    let met = 0
    for (let i = 0; i < 40; i++) {
      pick(d, title(d) === 'The gatehouse' ? 'Go through the left door' : 'Back to the gatehouse')
      if (title(d) === 'A phantom') {
        met++
        pick(d, 'Keep very still')
        expect(['The gatehouse', 'The long hall']).toContain(title(d)) // back where they were going
      }
    }
    expect(met).toBeGreaterThan(2)
    expect(met).toBeLessThan(25) // not every room
    d.state.gameTags = d.state.gameTags.map((t) => (t.tagId === 'phantoms_left' ? { ...t, value: 0 } : t))
    for (let i = 0; i < 40; i++) {
      pick(d, title(d) === 'The gatehouse' ? 'Go through the left door' : 'Back to the gatehouse')
      expect(title(d)).not.toBe('A phantom')
    }
  })

  it('ordinary weapons pass through a phantom; the encrusted sword from the well destroys it', () => {
    const d = inStructure(7)
    meetPhantom(d)
    pick(d, 'Fight it')
    expect(d.state.combat).toBeDefined()
    attackOnce(d, 'pc-1') // short sword
    expect(d.state.characters['phantom#1'].hp!.current).toBe(7)
    expect(d.state.log.some((l) => l.message.includes('passes straight through it'))).toBe(true)
    expect(d.state.log.some((l) => /Untouchable blocks it\./.test(l.message))).toBe(true)
    expect(d.state.log.some((l) => /Phantom's Phantom/.test(l.message))).toBe(false)
    // the sword from the well
    d.state.sharedItems = { ...d.state.sharedItems, encrusted_sword: 1 }
    for (let i = 0; i < 12 && d.state.combat; i++) {
      const who = heroes.find((h) => !d.state.combat!.acted.includes(h) && !d.state.characters[h].tags.some((t) => t.tagId === 'dead'))
      if (!who) d.dm({ type: 'combatEndTurn' })
      else attackOnce(d, who)
    }
    expect(d.state.combat).toBeUndefined()
    expect(phantomsLeft(d)).toBe(3)
    expect(['The gatehouse', 'The long hall']).toContain(title(d))
  })

  it('running from a phantom usually works, but sometimes it gets a hit in', () => {
    let hit = 0
    let clean = 0
    for (let seed = 1; seed <= 16; seed++) {
      const d = inStructure(seed)
      meetPhantom(d)
      pick(d, 'Fight it')
      d.dm({ type: 'dmForceRoll', override: { type: 'success' } })
      d.act({ type: 'combatAct', actorId: 'pc-1', act: 'flee' })
      expect(d.state.combat).toBeUndefined()
      if (d.state.log.some((l) => l.message.includes('rakes a cold hand'))) hit++
      else clean++
      expect(phantomsLeft(d)).toBe(4) // running doesn't destroy it
    }
    expect(hit).toBeGreaterThan(0)
    expect(clean).toBeGreaterThan(0)
  })

  it('the well: climbing down can hurt, and finds the encrusted sword', () => {
    const d = inStructure(5)
    d.act({ type: 'dmJump', groupId: d.state.groups[0].id, nodeId: 'w-well', runOnEnter: false }, 'dm')
    for (let i = 0; i < 5 && title(d) === 'A phantom'; i++) pick(d, 'Keep very still')
    pick(d, 'Look into the well')
    d.dm({ type: 'dmForceRoll', override: { type: 'failure' } })
    pick(d, 'Climb down the well')
    expect(has(d, 'encrusted_sword')).toBe(false)
    d.dm({ type: 'dmForceRoll', override: { type: 'success' } })
    pick(d, 'Climb down the well')
    expect(has(d, 'encrusted_sword')).toBe(true)
    expect(d.views().find((v) => v.choice.label === 'Climb down the well')?.hiddenFromPlayers).toBe(true) // DM still sees it, players don't
  })

  it('the maze: marks are remembered, traps can be spotted or searched out, the hinged floor drops you back', () => {
    const d = new Driver(adv, 9, 'dm')
    d.act({ type: 'dmJump', groupId: d.state.groups[0].id, nodeId: 'm00', runOnEnter: true }, 'dm')
    at(d, 'Corridors A1')
    expect(renderSceneText(d)).not.toContain('scratched an X')
    pick(d, 'Scratch a mark on the wall')
    ;(pick(d, 'Go east'), at(d, 'Corridors B1')) // darts
    ;(pick(d, 'Go west'), at(d, 'Corridors A1'))
    expect(renderSceneText(d)).toContain('scratched an X')
    // a trap that is searched out stays safe
    d.act({ type: 'dmJump', groupId: d.state.groups[0].id, nodeId: 'm13', runOnEnter: false }, 'dm')
    d.dm({ type: 'dmForceRoll', override: { type: 'success' } })
    pick(d, 'Search for traps')
    const hp = Object.values(d.state.characters).map((c) => c.hp!.current)
    ;(pick(d, 'Go north'), pick(d, 'Go south')) // B4 → B3 → B4 again: no slide now
    at(d, 'Corridors B4')
    expect(Object.values(d.state.characters).map((c) => c.hp!.current)).toEqual(hp)
    // the hinged floor (unsearched copy in a fresh run): a missed spot drops them back to B3
    const e = new Driver(adv, 9, 'dm')
    e.act({ type: 'dmJump', groupId: e.state.groups[0].id, nodeId: 'm12', runOnEnter: false }, 'dm')
    e.dm({ type: 'dmForceRoll', override: { type: 'failure' } })
    pick(e, 'Go south')
    at(e, 'Corridors B3')
    expect(e.state.log.some((l) => l.message.includes('slide back down'))).toBe(true)
  })

  it('the skeleton has a flask that heals', () => {
    const d = new Driver(adv, 3, 'dm')
    d.act({ type: 'dmJump', groupId: d.state.groups[0].id, nodeId: 'm03', runOnEnter: false }, 'dm')
    pick(d, 'Search the skeleton')
    expect(has(d, 'flask')).toBe(true)
    d.state.characters['pc-1'].hp!.current = 3
    d.act({ type: 'useItem', characterId: 'pc-1', itemId: 'flask' } as never)
    expect(d.char('pc-1').hp!.current).toBe(7)
    expect(has(d, 'flask')).toBe(false)
  })

  describe('the Warden (boss before the pillar)', () => {
    const atHall = (seed: number) => {
      const d = new Driver(adv, seed, 'dm')
      d.act({ type: 'dmJump', groupId: d.state.groups[0].id, nodeId: 'warden-hall', runOnEnter: false }, 'dm')
      return d
    }
    const warden = (d: Driver) => Object.values(d.state.characters).find((c) => c.enemy?.enemyId === 'warden')
    it("there's no way to the pillar but through the Warden (not even a DM-only one); afterwards the slope leads straight there", () => {
      const d = atHall(1)
      expect(d.views().map((v) => v.choice.label)).toEqual(['Step into the ring', 'Back up the slope'])
      pick(d, 'Back up the slope')
      expect(d.views().map((v) => v.choice.label)).not.toContain('Go through the arch')
      pick(d, 'Follow the slope down')
      at(d, 'The hall before the pillar')
      d.state.gameTags.push({ tagId: 'warden-down' }) // (as if it were beaten)
      pick(d, 'Back up the slope')
      pick(d, 'Follow the slope down')
      at(d, 'The red pillar')
    })
    it('three forms, each with its own scripted attacks (warned in the log), a new heart and a new box', () => {
      const d = atHall(2)
      pick(d, 'Step into the ring')
      const forms: string[] = []
      const rounds: { form: string; patterns: string; soul?: string; box?: number; shrinkTo?: number }[] = []
      for (let i = 0; i < 300 && d.state.combat; i++) {
        const w = warden(d)
        if (w && forms[forms.length - 1] !== w.name) forms.push(w.name)
        const p = d.state.pendingInput
        if (p?.kind === 'minigame' && p.game.kind === 'dodge') {
          rounds.push({ form: w!.name, patterns: (p.game.patterns ?? []).join('+'), soul: p.game.soul, box: p.game.box, shrinkTo: p.game.shrinkTo })
          d.act({ type: 'minigameResult', resumeToken: p.resumeToken, success: true, score: 0 })
          continue
        }
        const cv = getCombatView(adv, d.state)!
        const hero = cv.heroes.find((h) => !h.acted)!
        // gentle strikes, so every form gets a few turns
        d.act({ type: 'combatAct', actorId: hero.id, act: 'attack', targetIds: [cv.enemies[0].id], power: 0.25 })
      }
      expect(forms).toEqual(['The Warden', 'The Warden, unmasked', 'What the Warden kept'])
      const of = (f: string) => rounds.filter((x) => x.form === f)
      expect(of('The Warden').map((x) => x.patterns).slice(0, 3)).toEqual(['lances', 'rain+lances', 'sweep+aimed'])
      expect(of('The Warden').every((x) => !x.soul && !x.box)).toBe(true)
      expect(of('The Warden, unmasked').map((x) => x.patterns).slice(0, 2)).toEqual(['bones', 'bones+lances'])
      expect(of('The Warden, unmasked').every((x) => x.soul === 'blue' && x.box === 70)).toBe(true)
      expect(of('What the Warden kept')[0]).toEqual({ form: 'What the Warden kept', patterns: 'colors', soul: undefined, box: 85, shrinkTo: 55 })
      expect(d.state.log.some((l) => l.message.startsWith('Your heart is heavy and blue.'))).toBe(true)
      expect(d.state.log.some((l) => l.message.startsWith('The walls of the ring close in.'))).toBe(true)
      const popups = d.state.log.filter((l) => l.detail?.popup).map((l) => l.detail!.popup)
      expect(popups).toEqual(expect.arrayContaining(['The Warden, unmasked', 'What the Warden kept']))
      at(d, 'The red pillar')
      expect(on(d, 'warden-down') && !on(d, 'warden-spared')).toBe(true)
    })
    it("ACTs follow the form: kneeling early, the stranger's words only if you know them, lowering your weapon only at the end", () => {
      const d = atHall(3)
      pick(d, 'Step into the ring')
      const acts = () => getCombatView(adv, d.state)!.enemies[0].acts.map((a) => a.name)
      expect(acts()).toEqual(['Kneel'])
      d.state.gameTags.push({ tagId: 'spell-true' }) // (as if they'd revived the stranger)
      expect(acts()).toEqual(['Kneel'])
      warden(d)!.enemy!.stage = 2 // (straight to the last form for this check)
      expect(acts()).toEqual(["Speak the stranger's words", 'Lower your weapon'])
    })
    it('every one of its attacks can be survived with the keyboard (dodging bot, human reaction time)', () => {
      const w = adv.enemies.find((e) => e.id === 'warden')!
      const all = [...(w.attacks ?? []), ...(w.stages ?? []).flatMap((st) => st.attacks ?? [])]
      expect(all.length).toBe(8)
      for (const a of all) expect(averageHits({ patterns: a.patterns!, seconds: a.seconds, speed: a.speed, soul: a.soul, box: a.box, shrinkTo: a.shrinkTo }, 0, 0, 10), a.text).toBeLessThan(1.5)
    })
    it('it is beatable by an ordinary player: most fights are won from a full-health party', () => {
      let won = 0
      const runs = 24
      for (let seed = 1; seed <= runs; seed++) {
        const d = atHall(100 + seed)
        pick(d, 'Step into the ring')
        fightWarden(d, seed, { sloppy: 1 })
        if (on(d, 'warden-down')) won++
      }
      expect(won / runs).toBeGreaterThanOrEqual(0.75)
    })
    it("but it isn't a pushover: a careless player (weak strikes, two extra hits a round) usually loses", () => {
      let won = 0
      for (let seed = 1; seed <= 16; seed++) {
        const d = atHall(200 + seed)
        pick(d, 'Step into the ring')
        fightWarden(d, seed, { sloppy: 3, lo: 0.05, hi: 0.55 })
        if (on(d, 'warden-down')) won++
      }
      expect(won).toBeLessThan(8)
    })
    it('losing is not the end: you wake by the basin, it has refilled, and you can try again', () => {
      const d = atHall(9)
      pick(d, 'Step into the ring')
      for (let i = 0; i < 200 && d.state.combat; i++) {
        const p = d.state.pendingInput
        if (p?.kind === 'minigame') d.act({ type: 'minigameResult', resumeToken: p.resumeToken, success: false, score: 6 })
        else {
          const cv = getCombatView(adv, d.state)!
          d.act({ type: 'combatAct', actorId: cv.heroes.find((h) => !h.dead && !h.acted)!.id, act: 'defend' })
        }
      }
      at(d, 'A basin of still water')
      expect(d.state.status).toBe('playing')
      expect(d.views().map((v) => v.choice.label)).toContain('Drink from the basin')
      pick(d, 'Drink from the basin')
      expect(heroes.every((h) => d.char(h).hp!.current === d.char(h).hp!.max)).toBe(true)
      ;(pick(d, 'Follow the slope down'), pick(d, 'Step into the ring'))
      expect(d.state.combat).toBeDefined()
    })
  })

  it('the red pillar: the blue orb harvests everyone; anything else does nothing', () => {
    const d = new Driver(adv, 3, 'dm')
    d.act({ type: 'dmJump', groupId: d.state.groups[0].id, nodeId: 'pillar', runOnEnter: false }, 'dm')
    d.state.sharedItems = { ...d.state.sharedItems, 'blue-orb': 1 }
    d.act({ type: 'takeChoice', choiceId: 'c-pillar-orb', itemId: 'short-sword' })
    at(d, 'The red pillar')
    expect(d.lastLogs(1)[0]).toBe('It sits in the cup. Nothing happens.')
    d.act({ type: 'takeChoice', choiceId: 'c-pillar-orb', itemId: 'blue-orb' })
    at(d, 'The harvest')
    expect(d.state.status).toBe('ended')
  })
})
