/**
 * "Test this block": run some effects against a fresh throwaway run (seeded) and report what happened.
 * Used by the editor; nothing is saved. Player-choice prompts are auto-answered with the first candidates.
 */
import { getCombatView } from './combat'
import { withDungeons } from './dungeon'
import type { Adventure, Effect, LogEntry, RunState } from '../schema'
import { applyAction, runToRest } from './applyAction'
import { indexAdventure, type EngineContext } from './context'
import { createRun } from './createRun'
import { createRng } from './rng'

export interface SandboxResult {
  log: LogEntry[]
  before: RunState
  after: RunState
}

export function testEffects(adventure: Adventure, effects: Effect[], opts: { seed?: number; nodeId?: string; selfId?: string } = {}): SandboxResult {
  const before = createRun(adventure, { seed: opts.seed ?? 1, mode: 'dm', startNodeId: opts.nodeId })
  const state = structuredClone(before)
  const startSeq = state.seq
  const ctx: EngineContext = { idx: indexAdventure(adventure), state, rng: createRng(state.rng.state), actor: 'dm', actionType: 'test' }
  state.execStack.push({ effects, index: 0, bindings: {}, context: { reactionDepth: 0, label: 'Test', selfId: opts.selfId ?? state.currentActorIds[0], sourceIds: state.currentActorIds } })
  runToRest(ctx)
  state.rng.state = ctx.rng.getState()
  let after: RunState = state
  for (let i = 0; i < 10 && after.status === 'awaitingInput' && after.pendingInput; i++) {
    const p = after.pendingInput
    if (p.kind === 'minigame') {
      after = applyAction(adventure, after, { type: 'minigameResult', resumeToken: p.resumeToken, success: true, score: 0 }, 'dm')
      continue
    }
    const n = typeof p.count === 'number' ? p.count : p.count.min
    after = applyAction(adventure, after, { type: 'provideInput', resumeToken: p.resumeToken, characterIds: p.candidates.slice(0, Math.max(1, n)) }, 'dm')
  }
  return { log: after.log.filter((l) => l.seq >= startSeq), before, after }
}

// ---------------------------------------------------------------------------
// Test lab: preset parties, starting at a scene or inside an encounter, simulation
// ---------------------------------------------------------------------------
import type { TestParty } from '../schema'
import { getChoiceViews } from './choices'
import { insertEncounter } from './encounters'
import { placementsHere } from './lore'

/** Apply a test party to a fresh run (characters filtered, overrides applied). */
export function applyTestParty(adventure: Adventure, run: RunState, party: TestParty | undefined): RunState {
  if (!party) return run
  const s = structuredClone(run)
  if (party.characterIds) {
    const keep = new Set(party.characterIds)
    for (const id of Object.keys(s.characters)) if (!keep.has(id)) delete s.characters[id]
    for (const g of s.groups) g.characterIds = g.characterIds.filter((id) => keep.has(id))
    s.currentActorIds = s.currentActorIds.filter((id) => keep.has(id))
    if (!s.currentActorIds.length && s.groups[0]?.characterIds[0]) s.currentActorIds = [s.groups[0].characterIds[0]]
  }
  const shared = adventure.settings.inventoryMode === 'shared'
  for (const [id, o] of Object.entries(party.overrides)) {
    const c = s.characters[id]
    if (!c) continue
    if (o.stats) c.stats = { ...c.stats, ...o.stats }
    if (c.hp) {
      if (o.maxHp !== undefined) c.hp.max = Math.max(1, o.maxHp)
      if (o.hp !== undefined) c.hp.current = Math.max(0, Math.min(c.hp.max, o.hp))
    }
    if (o.tags) {
      c.tags = structuredClone(o.tags)
      if (c.tags.some((t) => t.tagId === 'dead')) c.deathSeq ??= s.seq++
      else delete c.deathSeq
    }
    if (o.items) {
      if (shared) s.sharedItems = { ...s.sharedItems, ...o.items }
      else c.items = { ...o.items }
    }
    if (o.money) {
      if (shared) s.sharedMoney = { ...(s.sharedMoney ?? {}), ...o.money }
      else c.money = { ...o.money }
    }
  }
  if (party.gameTags) s.gameTags = structuredClone(party.gameTags)
  return s
}

export interface TestStart {
  party?: TestParty
  nodeId?: string // scene to start at (default: start)
  entryId?: string // start inside this encounter (returns to nodeId/start afterwards)
  seed?: number
  mode?: 'dm' | 'normal'
}

/** Build a run for the test lab. */
export function startTest(raw: Adventure, opts: TestStart): RunState {
  const seed = opts.seed ?? opts.party?.seed ?? 1
  const adventure = withDungeons(raw, seed)
  let run = createRun(adventure, { seed, mode: opts.mode ?? 'dm', startNodeId: opts.nodeId })
  run = applyTestParty(adventure, run, opts.party)
  if (opts.entryId) {
    const found = adventure.pools.find((p) => p.entries.some((e) => e.id === opts.entryId))
    if (found) {
      const state = structuredClone(run)
      const ctx: EngineContext = { idx: indexAdventure(adventure), state, rng: createRng(state.rng.state), actor: 'dm', actionType: 'test' }
      const group = state.groups.find((g) => g.id === state.activeGroupId)!
      insertEncounter(ctx, found.id, group.nodeId, opts.entryId)
      runToRest(ctx)
      state.rng.state = ctx.rng.getState()
      run = state
    }
  }
  run.log.push({ seq: run.seq++, actionType: 'test', kind: 'system', message: `Test run${opts.party ? ` with "${opts.party.name}"` : ''} (seed ${seed}).` })
  return run
}

export interface SimResult {
  runs: number
  endings: Record<string, number> // where each run stopped
  characters: { id: string; name: string; deaths: number; avgHpLost: number; avgHpEnd: number }[]
  tagsGained: Record<string, number> // tag name -> runs where someone gained it
  worldTags: Record<string, number> // world tag name -> runs where it ended up set
  avgSteps: number
  stuck: number // runs that hit the step limit
}

/** Play many times with random choices. For an encounter test, a run stops when the encounter returns. */
export function simulate(raw: Adventure, opts: TestStart & { runs: number; maxSteps?: number }): SimResult {
  const maxSteps = opts.maxSteps ?? 60
  let adventure = raw
  const result: SimResult = { runs: opts.runs, endings: {}, characters: [], tagsGained: {}, worldTags: {}, avgSteps: 0, stuck: 0 }
  const charAgg = new Map<string, { name: string; deaths: number; lost: number; end: number }>()
  const tagName = (id: string) => adventure.tags.find((t) => t.id === id)?.name ?? id
  const nodeTitle = (id: string) => adventure.nodes.find((n) => n.id === id)?.title ?? adventure.pools.flatMap((p) => p.entries).find((e) => e.node.id === id)?.node.title ?? id
  let totalSteps = 0
  for (let r = 0; r < opts.runs; r++) {
    const seed = (opts.seed ?? opts.party?.seed ?? 1) + r
    const pick = createRng(seed * 7919 + 13)
    adventure = withDungeons(raw, seed)
    let run = startTest(adventure, { ...opts, seed, mode: 'dm' })
    const start = run
    let steps = 0
    const inEncounter = () => !!run.activeEncounter
    const done = () => run.status === 'ended' || run.status === 'gameOver' || (opts.entryId !== undefined && !inEncounter())
    while (!done() && steps < maxSteps) {
      steps++
      if (run.status === 'awaitingInput' && run.pendingInput) {
        const p = run.pendingInput
        if (p.kind === 'minigame') {
          // the simulator plays mini-games as a coin flip (dodge: 0–3 hits)
          const ok = pick.int(0, 1) === 1
          run = applyAction(adventure, run, { type: 'minigameResult', resumeToken: p.resumeToken, success: ok, score: p.game.kind === 'dodge' ? pick.int(0, 3) : ok ? 1 : 0 }, 'dm')
          continue
        }
        const n = typeof p.count === 'number' ? p.count : p.count.min
        run = applyAction(adventure, run, { type: 'provideInput', resumeToken: p.resumeToken, characterIds: pick.shuffle(p.candidates).slice(0, Math.max(1, n)) }, 'dm')
        continue
      }
      const fight = getCombatView(adventure, run)
      if (fight) {
        const hero = fight.heroes.find((h) => !h.dead && !h.acted)
        const foes = fight.enemies.filter((e) => !e.dead).map((e) => e.id)
        if (!hero || !foes.length || fight.phase !== 'heroes') {
          run = applyAction(adventure, run, { type: 'combatEndTurn' }, 'dm')
          continue
        }
        const usable = hero.abilities.filter((a) => a.usesLeft !== 0)
        const a = usable.length && pick.int(0, 2) === 0 ? pick.pick(usable) : undefined
        const friends = fight.heroes.filter((h) => !h.dead).map((h) => h.id)
        run = a
          ? applyAction(adventure, run, { type: 'combatAct', actorId: hero.id, act: 'ability', abilityId: a.id, targetIds: [pick.pick(a.target === 'ally' ? friends : foes)] }, 'player')
          : applyAction(adventure, run, { type: 'combatAct', actorId: hero.id, act: 'attack', targetIds: [pick.pick(foes)] }, 'player')
        continue
      }
      const g = run.groups.find((x) => x.id === run.activeGroupId)!
      const node = adventure.nodes.find((n) => n.id === g.nodeId) ?? adventure.pools.flatMap((p) => p.entries).find((e) => e.node.id === g.nodeId)?.node
      if ((g.beat ?? 0) < (node?.beats?.length ?? 0)) {
        run = applyAction(adventure, run, { type: 'advanceBeat' }, 'player')
        continue
      }
      const views = getChoiceViews(adventure, run).filter((v) => v.enabled)
      const things = placementsHere(adventure, run)
      if (!views.length && !things.length) break
      if (things.length && (pick.int(0, 3) === 0 || !views.length)) {
        run = applyAction(adventure, run, { type: 'takePlacement', placementId: pick.pick(things).placementId }, 'player')
        continue
      }
      const v = pick.pick(views)
      const n = Math.max(v.minActors, Math.min(v.maxActors, v.allowedActorIds.length))
      run = applyAction(adventure, run, { type: 'takeChoice', choiceId: v.choice.id, actorIds: v.allowedActorIds.length ? pick.shuffle(v.allowedActorIds).slice(0, n) : undefined }, 'player')
    }
    if (!done()) result.stuck++
    totalSteps += steps
    const endLabel =
      run.status === 'gameOver' ? 'Party wiped' : run.status === 'ended' ? `Ending: ${nodeTitle(run.endingNodeId ?? '')}` : opts.entryId && !inEncounter() ? `Returned to: ${nodeTitle(run.groups.find((g) => g.id === run.activeGroupId)!.nodeId)}` : `Stopped at: ${nodeTitle(run.groups.find((g) => g.id === run.activeGroupId)!.nodeId)}`
    result.endings[endLabel] = (result.endings[endLabel] ?? 0) + 1
    const gained = new Set<string>()
    for (const [id, c] of Object.entries(run.characters)) {
      if (c.enemy) continue
      const s0 = start.characters[id]
      const a = charAgg.get(id) ?? { name: c.name, deaths: 0, lost: 0, end: 0 }
      if (c.tags.some((t) => t.tagId === 'dead')) a.deaths++
      if (c.hp && s0?.hp) {
        a.lost += Math.max(0, s0.hp.current - c.hp.current)
        a.end += c.hp.current
      }
      charAgg.set(id, a)
      for (const t of c.tags) if (!s0?.tags.some((x) => x.tagId === t.tagId) && t.tagId !== 'dead' && t.tagId !== 'ghost') gained.add(tagName(t.tagId))
    }
    for (const t of gained) result.tagsGained[t] = (result.tagsGained[t] ?? 0) + 1
    for (const t of run.gameTags) result.worldTags[tagName(t.tagId)] = (result.worldTags[tagName(t.tagId)] ?? 0) + 1
  }
  result.avgSteps = opts.runs ? Math.round((totalSteps / opts.runs) * 10) / 10 : 0
  result.characters = [...charAgg.entries()].map(([id, a]) => ({
    id,
    name: a.name,
    deaths: a.deaths,
    avgHpLost: Math.round((a.lost / opts.runs) * 10) / 10,
    avgHpEnd: Math.round((a.end / opts.runs) * 10) / 10,
  }))
  return result
}

/** Differences between two run states, for the "what changed" panel. */
export interface RunDiff {
  characters: { name: string; changes: string[] }[]
  world: string[]
}
export function diffRuns(adventure: Adventure, before: RunState, after: RunState): RunDiff {
  const tagName = (id: string) => adventure.tags.find((t) => t.id === id)?.name ?? id
  const itemName = (id: string) => adventure.items.find((t) => t.id === id)?.name ?? id
  const fmtTag = (t: { tagId: string; value?: number }) => `${tagName(t.tagId)}${t.value !== undefined ? ` ${t.value}` : ''}`
  const out: RunDiff = { characters: [], world: [] }
  for (const [id, a] of Object.entries(after.characters)) {
    const b = before.characters[id]
    if (!b) continue
    const ch: string[] = []
    if (a.hp && b.hp && a.hp.current !== b.hp.current) ch.push(`HP ${b.hp.current} → ${a.hp.current}`)
    for (const [k, v] of Object.entries(a.stats)) if (b.stats[k] !== v) ch.push(`${adventure.stats.find((s) => s.id === k)?.name ?? k} ${b.stats[k] ?? '–'} → ${v}`)
    for (const t of a.tags) {
      const old = b.tags.find((x) => x.tagId === t.tagId)
      if (!old) ch.push(`+ ${fmtTag(t)}`)
      else if (old.value !== t.value) ch.push(`${tagName(t.tagId)} ${old.value ?? '✓'} → ${t.value ?? '✓'}`)
    }
    for (const t of b.tags) if (!a.tags.some((x) => x.tagId === t.tagId)) ch.push(`− ${tagName(t.tagId)}`)
    const items = new Set([...Object.keys(a.items), ...Object.keys(b.items)])
    for (const k of items) if ((a.items[k] ?? 0) !== (b.items[k] ?? 0)) ch.push(`${itemName(k)} ${b.items[k] ?? 0} → ${a.items[k] ?? 0}`)
    const cur = new Set([...Object.keys(a.money ?? {}), ...Object.keys(b.money ?? {})])
    for (const k of cur) if ((a.money?.[k] ?? 0) !== (b.money?.[k] ?? 0)) ch.push(`${k} ${b.money?.[k] ?? 0} → ${a.money?.[k] ?? 0}`)
    if (ch.length) out.characters.push({ name: a.name, changes: ch })
  }
  for (const t of after.gameTags) {
    const old = before.gameTags.find((x) => x.tagId === t.tagId)
    if (!old) out.world.push(`+ ${fmtTag(t)}`)
    else if (old.value !== t.value) out.world.push(`${tagName(t.tagId)} ${old.value ?? '✓'} → ${t.value ?? '✓'}`)
  }
  for (const t of before.gameTags) if (!after.gameTags.some((x) => x.tagId === t.tagId)) out.world.push(`− ${tagName(t.tagId)}`)
  const items = new Set([...Object.keys(after.sharedItems), ...Object.keys(before.sharedItems)])
  for (const k of items) if ((after.sharedItems[k] ?? 0) !== (before.sharedItems[k] ?? 0)) out.world.push(`Shared ${itemName(k)} ${before.sharedItems[k] ?? 0} → ${after.sharedItems[k] ?? 0}`)
  if ((after.discoveredLore?.length ?? 0) !== (before.discoveredLore?.length ?? 0)) out.world.push(`Journal: ${before.discoveredLore?.length ?? 0} → ${after.discoveredLore?.length ?? 0} entries`)
  return out
}
