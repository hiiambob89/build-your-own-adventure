/**
 * Node entry, death, party wipe, group merge, ending detection.
 */
import { abandonCombat, checkCombat, startCombat } from './combat'
import { SYSTEM_TAGS, type ExecFrame } from '../schema'
import { log, type EngineContext } from './context'
import { COMBAT_STUB_MESSAGE, insertEncounter, popReturn } from './encounters'
import { evaluate } from './conditions'
import { emit } from './events'
import { renderText } from './text'
import { isDead, isGhost, livingMembers, setTag, sortByParty } from './state'

/**
 * Move a group to a node and queue its onEnter (+ enter/leave triggers). Never runs the stack itself.
 * Order of execution: leaveNode triggers (old node) → onEnter → enterNode triggers.
 */
export function enterNode(ctx: EngineContext, groupId: string, nodeId: string, runOnEnter = true, opts: { silent?: boolean } = {}): void {
  const group = ctx.state.groups.find((g) => g.id === groupId)
  const node = ctx.idx.nodes.get(nodeId)
  if (!group || !node) {
    log(ctx, { kind: 'warning', message: `Can't move to unknown scene "${nodeId}".` })
    return
  }
  const prev = group.nodeId
  abandonCombat(ctx, groupId, nodeId)
  group.nodeId = nodeId
  group.beat = 0
  ctx.state.visits = { ...ctx.state.visits, [nodeId]: (ctx.state.visits?.[nodeId] ?? 0) + 1 }
  ;(ctx.moved ??= new Set()).add(groupId)
  if (!opts.silent) log(ctx, { kind: 'move', message: `→ ${node.title}` })
  // enterNode triggers run LAST → push them first
  emit(ctx, 'enterNode', { nodeId })
  if (runOnEnter && node.onEnter?.length) {
    ctx.state.execStack.push({ effects: node.onEnter, index: 0, bindings: {}, context: { reactionDepth: 0, label: `Enter: ${node.title}` } })
  }
  // leaveNode triggers of the previous node run FIRST → push them last
  if (prev !== nodeId && ctx.idx.nodes.has(prev)) emit(ctx, 'leaveNode', { nodeId: prev })
  const entryId = ctx.idx.entryByNodeId.get(nodeId)
  if (entryId && ctx.idx.entries.get(entryId)?.entry.resolution === 'combat') {
    if (ctx.idx.entries.get(entryId)?.entry.combat) startCombat(ctx, entryId, groupId)
    else log(ctx, { kind: 'system', message: COMBAT_STUB_MESSAGE })
  }
}

/** Handles '$return' and encounter insertion for a resolved choice target. */
export function enterOrReturn(ctx: EngineContext, targetIn: string, groupId?: string, encounterPoolId?: string, forceEntryId?: string): void {
  const gid = groupId ?? ctx.state.activeGroupId
  let target = targetIn
  if (target === '$stay') {
    if (!encounterPoolId) return // stay put: no re-entry, beats keep their place
    target = ctx.state.groups.find((g) => g.id === gid)?.nodeId ?? target // encounter, then come back here
  }
  let dest: string | undefined = target
  if (encounterPoolId) {
    // the choice's normal destination is where we come back to after the encounter
    if (target === '$return') {
      // returning from one encounter straight into another: keep the outer return target
      const outer = popReturn(ctx)
      if (outer && insertEncounter(ctx, encounterPoolId, outer, forceEntryId)) return
      if (outer) return enterNode(ctx, gid, outer)
      return
    }
    if (insertEncounter(ctx, encounterPoolId, target, forceEntryId)) return
  }
  if (target === '$return') {
    dest = popReturn(ctx)
    if (!dest) return
  } else if (!ctx.idx.entryByNodeId.has(dest)) {
    // leaving an encounter for a regular scene (not "return to the path"): the encounter is over
    const g = ctx.state.groups.find((x) => x.id === gid)
    while (g && ctx.state.activeEncounter?.groupId === gid) {
      emit(ctx, 'encounterEnd')
      ctx.state.activeEncounter = ctx.state.encounterStack.pop()
      g.returnStack.pop()
    }
  }
  enterNode(ctx, gid, dest)
}

/**
 * Continue: advance the active group to the next slide whose showIf passes, and queue its effects.
 * If no later slide qualifies, jump to the last slide (so choices appear). Returns false if already at the end.
 */
export function advanceBeat(ctx: EngineContext): boolean {
  const s = ctx.state
  const g = s.groups.find((x) => x.id === s.activeGroupId)
  const node = g ? ctx.idx.nodes.get(g.nodeId) : undefined
  if (!g || !node) return false
  const beats = node.beats ?? []
  const cur = g.beat ?? 0
  if (cur >= beats.length) return false
  for (let i = cur + 1; i <= beats.length; i++) {
    const b = beats[i - 1]
    if (!evaluate(ctx, b.showIf, { bindings: {} })) continue
    g.beat = i
    log(ctx, { kind: 'message', message: renderText(ctx, b.text, { bindings: {} }) })
    if (b.effects?.length) s.execStack.push({ effects: b.effects, index: 0, bindings: {}, context: { reactionDepth: 0, label: `${node.title} (beat ${i})` } })
    return true
  }
  g.beat = beats.length
  return true
}

/**
 * Move characters to a room. Whole groups move (with onEnter); a subset of a group splits off into a new
 * group at the destination (its onEnter is not run, since logic targets the active group).
 */
export function teleport(ctx: EngineContext, ids: string[], nodeId: string): void {
  const s = ctx.state
  const node = ctx.idx.nodes.get(nodeId)
  if (!node || ids.length === 0) {
    log(ctx, { kind: 'effect', message: node ? 'Teleport: nobody to move.' : `Teleport: unknown scene "${nodeId}".` })
    return
  }
  for (const g of [...s.groups]) {
    const moving = g.characterIds.filter((id) => ids.includes(id))
    if (!moving.length) continue
    const names = moving.map((id) => s.characters[id]?.name ?? id).join(', ')
    if (moving.length === g.characterIds.length) {
      log(ctx, { kind: 'move', message: `${names} vanish and reappear in "${node.title}".` })
      g.returnStack = []
      if (s.activeEncounter?.groupId === g.id) s.activeEncounter = undefined
      enterNode(ctx, g.id, nodeId, true, { silent: true })
    } else {
      const n = Math.max(0, ...s.groups.map((x) => Number(x.id.replace(/\D/g, '')) || 0)) + 1
      g.characterIds = g.characterIds.filter((id) => !moving.includes(id))
      s.groups.push({ id: `g${n}`, characterIds: moving, nodeId, returnStack: [], beat: 0 })
      ;(ctx.moved ??= new Set()).add(`g${n}`)
      log(ctx, { kind: 'move', message: `${names} vanish and reappear in "${node.title}", separated from the others.` })
    }
  }
}

/** Mark a character dead (and ghost if enabled). Queues characterDied triggers. */
export function markDead(ctx: EngineContext, id: string): void {
  const c = ctx.state.characters[id]
  if (!c) return
  setTag(ctx, { scope: 'character', id }, SYSTEM_TAGS.dead)
  c.deathSeq = ctx.state.seq++
  const ghosts = ctx.idx.adventure.settings.ghostsEnabled && !c.enemy // enemies are defeated, they don't haunt the party
  if (ghosts) setTag(ctx, { scope: 'character', id }, SYSTEM_TAGS.ghost)
  log(ctx, { kind: 'effect', message: c.enemy ? `${c.name} is defeated.` : `${c.name} has died${ghosts ? ' and lingers as a ghost' : ''}.` })
  emit(ctx, 'characterDied', { subjectId: id })
}

/**
 * Run after the stack empties. May queue new work (game-over node, pending goto) — applyAction loops.
 */
export function afterSettle(ctx: EngineContext): boolean {
  const s = ctx.state
  const settings = ctx.idx.adventure.settings
  if (s.status !== 'playing') return false
  // 1. death sweep (catches HP set to 0 by setStat-like edits)
  if (settings.healthEnabled && settings.deathAtZeroHealth) {
    for (const c of Object.values(s.characters)) if (c.hp && c.hp.current <= 0 && !isDead(ctx, c.id)) markDead(ctx, c.id)
    if (s.execStack.length) return true // let characterDied triggers run first
  }
  // 1b. combat: next phase or end of the fight
  if (checkCombat(ctx)) return true
  // 2. party wipe
  const all = Object.keys(s.characters).filter((id) => !s.characters[id].enemy)
  if (all.length && all.every((id) => isDead(ctx, id))) {
    const go = settings.gameOverNodeId
    if (go && ctx.idx.nodes.has(go) && !s.groups.every((g) => g.nodeId === go)) {
      log(ctx, { kind: 'system', message: 'The whole party has fallen.' })
      for (const g of s.groups) if (g.id !== s.activeGroupId) g.nodeId = go
      enterNode(ctx, s.activeGroupId, go)
      return true
    }
    if (!go) {
      s.status = 'gameOver'
      log(ctx, { kind: 'system', message: 'Game over: the whole party has fallen.' })
      return false
    }
  }
  // 3. pending goto
  if (s.pendingGoto) {
    const { nodeId, group } = s.pendingGoto
    s.pendingGoto = undefined
    const ids = group === 'all' ? s.groups.map((g) => g.id) : [s.activeGroupId]
    for (const gid of ids) enterNode(ctx, gid, nodeId)
    return true
  }
  // 4. merge groups that moved into the same node (same return stack)
  mergeGroups(ctx)
  ctx.moved?.clear()
  // 5. ending: every group stands on an ending node
  if (s.groups.every((g) => ctx.idx.nodes.get(g.nodeId)?.type === 'ending')) {
    s.status = 'ended'
    s.endingNodeId = s.groups.find((g) => g.id === s.activeGroupId)?.nodeId
    const n = s.endingNodeId ? ctx.idx.nodes.get(s.endingNodeId) : undefined
    log(ctx, { kind: 'system', message: n?.hideTitle ? 'The End.' : `The End: ${n?.title ?? ''}` })
    return false
  }
  // 6. acting character must be able to act
  const g = s.groups.find((x) => x.id === s.activeGroupId)
  const actor = s.currentActorIds[0]
  if (g && (!actor || !g.characterIds.includes(actor) || (isDead(ctx, actor) && !isGhost(ctx, actor)))) {
    const living = livingMembers(ctx, g.id)
    s.currentActorIds = living.length ? [living[0]] : g.characterIds.filter((id) => isGhost(ctx, id)).slice(0, 1)
  }
  return false
}

export function mergeGroups(ctx: EngineContext): void {
  const s = ctx.state
  if (s.groups.length < 2) return
  const keep: typeof s.groups = []
  for (const g of [...s.groups].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))) {
    const moved = ctx.moved ?? new Set<string>()
    const into = keep.find((k) => k.nodeId === g.nodeId && JSON.stringify(k.returnStack) === JSON.stringify(g.returnStack) && (moved.has(k.id) || moved.has(g.id)))
    if (into) {
      into.characterIds = sortByParty(ctx, [...into.characterIds, ...g.characterIds])
      if (s.activeGroupId === g.id) s.activeGroupId = into.id
      if (s.combat?.groupId === g.id) s.combat.groupId = into.id // the fight goes on with the merged party
      log(ctx, { kind: 'system', message: 'The party is reunited.' })
    } else keep.push(g)
  }
  s.groups = keep
}

export type { ExecFrame }
