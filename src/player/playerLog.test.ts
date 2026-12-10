/** What players see in "What happened": outcomes, never odds or roll numbers, never bookkeeping. */
import { describe, expect, it } from 'vitest'
import { Driver, load, showcase } from '../engine/testkit'
import vesper from '../templates/samples/vesper-house.adventure.json'
import { playerLog } from './viewModel'

describe('player-facing log', () => {
  const played = () => {
    const out: ReturnType<typeof playerLog> = []
    const dm: ReturnType<typeof playerLog> = []
    for (let seed = 1; seed <= 40; seed++) {
      const d = new Driver(seed % 2 ? showcase() : load(vesper), seed)
      for (let i = 0; i < 50 && d.state.status !== 'ended'; i++) {
        const p = d.state.pendingInput
        if (p?.kind === 'minigame') {
          d.act({ type: 'minigameResult', resumeToken: p.resumeToken, success: seed % 3 === 0, score: 1 })
          continue
        }
        if (p?.kind === 'chooseTarget') {
          d.act({ type: 'provideInput', resumeToken: p.resumeToken, characterIds: p.candidates.slice(0, typeof p.count === 'number' ? p.count : p.count.min || 1) })
          continue
        }
        if (d.state.combat) {
          const c = d.state.combat
          const h = c.heroIds.find((x) => !c.acted.includes(x) && (d.state.characters[x]?.hp?.current ?? 0) > 0)
          const e = c.enemyIds.find((x) => (d.state.characters[x]?.hp?.current ?? 0) > 0)
          if (h && e) d.act({ type: 'combatAct', actorId: h, act: 'attack', targetIds: [e] })
          else d.act({ type: 'combatEndTurn' })
          continue
        }
        const v = d.views().filter((x) => x.enabled)
        if (!v.length) {
          d.act({ type: 'advanceBeat' })
          continue
        }
        d.act({ type: 'takeChoice', choiceId: v[(seed * 7 + i) % v.length].choice.id })
      }
      out.push(...playerLog(d.state.log))
      dm.push(...playerLog(d.state.log, true))
    }
    return { out, dm }
  }
  const { out, dm } = played()
  it('never shows a percentage or a roll number', () => {
    const leaks = out.filter((l) => /%|rolled|chance/i.test(l.text))
    expect(leaks).toEqual([])
    expect(out.some((l) => l.kind === 'roll' && /: (Success|Failed|Hit|Miss)\.$/.test(l.text))).toBe(true)
  })
  it('hides encounter checks, world flags, weighted picks, round counters; enemies are defeated, not ghosts', () => {
    expect(
      out.filter((l) => /Random encounter|The world |Round \d|Option \d|ghost|Rule:|Clock|Dread/.test(l.text) && !/^(Brann|Mira|Osric|Rosa Quiñones|Theo Marsh|Ines Adeyemi) has died/.test(l.text)),
    ).toEqual([])
    expect(out.some((l) => / is defeated\.$/.test(l.text))).toBe(true)
  })
  it('the DM still sees every line in full', () => {
    expect(dm.some((l) => /% chance — .*rolled \d+/.test(l.text))).toBe(true)
    expect(dm.some((l) => /Random encounter/.test(l.text))).toBe(true)
  })
})
