/**
 * Random encounter insertion and the return stack.
 */
import type { NodeRef } from '../schema'
import { log, type EngineContext } from './context'
import { evaluate } from './conditions'
import { emit } from './events'
import { enterNode } from './lifecycle'
import { pickWeighted } from './odds'
import { activeGroup } from './state'

export const COMBAT_STUB_MESSAGE = 'Combat is not implemented yet. Choose how the fight turns out.'

/** Insert an encounter from a pool. Returns false if none was eligible (caller continues normally). */
export function insertEncounter(ctx: EngineContext, poolId: string, returnTo: NodeRef, forceEntryId?: string): boolean {
  const s = ctx.state
  const pool = ctx.idx.pools.get(poolId)
  if (!pool) {
    log(ctx, { kind: 'warning', message: `Unknown encounter pool "${poolId}".` })
    return false
  }
  const scope = { bindings: {}, sourceIds: s.currentActorIds }
  const eligible = pool.entries.filter((e) => !(e.unique && s.usedUniqueEncounters.includes(e.id)) && evaluate(ctx, e.eligibleIf, scope))
  let entry = forceEntryId ? pool.entries.find((e) => e.id === forceEntryId) : undefined
  const o = s.pendingOverride
  if (!entry && o?.type === 'encounterEntry') {
    const forced = pool.entries.find((e) => e.id === o.entryId)
    if (forced) {
      entry = forced
      s.pendingOverride = undefined
      log(ctx, { kind: 'override', message: `DM chose the encounter "${forced.name}".` })
    }
  }
  if (!entry) {
    if (!eligible.length) {
      log(ctx, { kind: 'system', message: `No eligible encounter in "${pool.name}".` })
      return false
    }
    entry = eligible[pickWeighted(ctx, eligible.map((e) => ({ weight: e.weight, modifiers: e.modifiers, label: e.name })), scope, `Encounter (${pool.name})`)]
  }
  const enemies = (entry.enemies ?? []).map((g) => {
    let n = typeof g.count === 'number' ? g.count : ctx.rng.int(g.count.min, g.count.max)
    for (const m of g.countModifiers ?? []) if (evaluate(ctx, m.when, scope)) n += m.add
    return { enemyId: g.enemyId, count: Math.max(0, n) }
  })
  const group = activeGroup(ctx)
  if (s.activeEncounter) s.encounterStack.push(s.activeEncounter)
  s.activeEncounter = { groupId: group.id, poolId, entryId: entry.id, initiatorIds: [...s.currentActorIds], enemies }
  if (entry.unique && !s.usedUniqueEncounters.includes(entry.id)) s.usedUniqueEncounters.push(entry.id)
  group.returnStack.push(returnTo)
  const enemyText = enemies.filter((e) => e.count > 0).map((e) => `${e.count}× ${ctx.idx.enemies.get(e.enemyId)?.name ?? e.enemyId}`)
  log(ctx, { kind: 'move', message: `Encounter: ${entry.name}${enemyText.length ? ` (${enemyText.join(', ')})` : ''}` })
  // order: onEnter, then enterNode triggers, then encounterStart triggers → push encounterStart first
  emit(ctx, 'encounterStart', { nodeId: entry.node.id })
  enterNode(ctx, group.id, entry.node.id, true, { silent: true })
  return true
}

/** Pop the active group's return stack; restores the outer encounter. Undefined if empty. */
export function popReturn(ctx: EngineContext): string | undefined {
  const s = ctx.state
  const group = activeGroup(ctx)
  const to = group.returnStack.pop()
  if (!to) {
    log(ctx, { kind: 'warning', message: '"Return to the path" used outside an encounter; staying here.' })
    return undefined
  }
  if (s.activeEncounter && s.activeEncounter.groupId === group.id) {
    emit(ctx, 'encounterEnd') // runs with the ending encounter still active? No: frames run later. Encounter triggers are collected NOW.
    s.activeEncounter = s.encounterStack.pop()
  }
  return to
}
