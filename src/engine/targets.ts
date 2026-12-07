/**
 * Target resolution: shorthands, explicit characters, bindings, world holders, select, choose.
 */
import type { CharacterPool, Condition, Range, SelectBy, Target } from '../schema'
import type { EngineContext } from './context'
import { evaluate } from './conditions'
import { evalFormula } from './formula/env'
import {
  activeGroup,
  effectiveStat,
  getTagValue,
  hp,
  inventoryOf,
  isDead,
  livingMembers,
  partyOrder,
  sortByParty,
  type TagHolder,
} from './state'

/** Per-evaluation scope: bindings from `as`, and who `self` / `effectSource` are. */
export interface Scope {
  bindings: Record<string, string[]>
  selfId?: string
  sourceIds?: string[]
}

export const emptyScope = (): Scope => ({ bindings: {} })

export type Resolved =
  | { kind: 'characters'; ids: string[]; selected?: boolean; remaining?: string[] }
  | { kind: 'holders'; holders: TagHolder[] }
  | {
      kind: 'needsInput'
      prompt: string
      candidates: string[]
      count: number | Range
      by: 'actingPlayer' | 'dm' | 'dmOrPlayer'
      preselected?: string[]
    }

export interface ResolveOptions {
  purpose: 'condition' | 'effect'
  statHint?: string
  includeDead?: boolean // e.g. revive
  answer?: string[] // human answer for a `choose` target
  confirmable?: boolean // caller can pause: DM-06 may turn a `select` into a confirm prompt
}

const chars = (ids: (string | undefined)[], extra: Partial<Extract<Resolved, { kind: 'characters' }>> = {}): Resolved => ({
  kind: 'characters',
  ids: ids.filter((x): x is string => !!x),
  ...extra,
})

export function resolveTarget(ctx: EngineContext, target: Target, scope: Scope, opts: ResolveOptions): Resolved {
  const s = ctx.state
  const alive = (ids: string[]) => (opts.includeDead ? ids : ids.filter((id) => !isDead(ctx, id)))
  if (typeof target === 'string') {
    switch (target) {
      case 'actingCharacter':
        return chars(alive(s.currentActorIds.slice(0, 1)))
      case 'actors':
        return chars(alive(s.currentActorIds))
      case 'initiator':
        return chars(alive((s.activeEncounter?.initiatorIds ?? s.currentActorIds).slice(0, 1)))
      case 'initiators':
        return chars(alive(s.activeEncounter?.initiatorIds ?? s.currentActorIds))
      case 'self':
        return chars(scope.selfId ? [scope.selfId] : [])
      case 'effectSource':
        return chars(scope.sourceIds ?? [])
      case 'anyInGroup':
      case 'allInGroup': {
        const g = activeGroup(ctx)
        return chars(opts.includeDead ? sortByParty(ctx, g.characterIds) : livingMembers(ctx, g.id))
      }
      case 'bestInGroup': {
        const members = livingMembers(ctx, activeGroup(ctx).id)
        if (!opts.statHint) return chars(alive(s.currentActorIds.slice(0, 1)))
        let best: string | undefined
        let bestV = -Infinity
        for (const id of members) {
          const v = effectiveStat(ctx, id, opts.statHint)
          if (v > bestV) {
            bestV = v
            best = id
          }
        }
        return chars([best])
      }
      case 'game':
        return { kind: 'holders', holders: [{ scope: 'game' }] }
      case 'currentNode':
        return { kind: 'holders', holders: [{ scope: 'node', id: activeGroup(ctx).nodeId }] }
    }
  }
  switch (target.type) {
    case 'character':
      return chars(s.characters[target.characterId] ? [target.characterId] : [])
    case 'ref':
      return chars(scope.bindings[target.name] ?? [])
    case 'node':
      return { kind: 'holders', holders: [{ scope: 'node', id: target.nodeId }] }
    case 'encounterEntry':
      return { kind: 'holders', holders: [{ scope: 'encounterEntry', id: target.entryId }] }
    case 'pool':
      return { kind: 'holders', holders: [{ scope: 'pool', id: target.poolId }] }
    case 'select': {
      if (opts.answer) {
        // DM-06 resume: the DM confirmed (or changed) the pick
        let all = poolMembers(ctx, target.from)
        if (!(target.includeDead || opts.includeDead)) all = all.filter((id) => !isDead(ctx, id))
        const valid = opts.answer.filter((id) => all.includes(id))
        return chars(valid, { selected: true, remaining: all.filter((c) => !valid.includes(c)) })
      }
      const { picked, remaining } = selectCharacters(ctx, target, scope, opts.includeDead)
      if (opts.confirmable && s.dmConfirmTargets && s.mode === 'dm' && picked.length && remaining.length) {
        return { kind: 'needsInput', prompt: `Confirm target: ${picked.map((id) => s.characters[id]?.name ?? id).join(', ')}`, candidates: sortByParty(ctx, [...picked, ...remaining]), count: picked.length, by: 'dm', preselected: picked }
      }
      return chars(picked, { selected: true, remaining })
    }
    case 'choose': {
      let candidates = poolMembers(ctx, target.from)
      if (!(target.includeDead || opts.includeDead)) candidates = candidates.filter((id) => !isDead(ctx, id))
      candidates = filterCandidates(ctx, candidates, target.filter, scope)
      const count = target.count ?? 1
      if (opts.answer) {
        const valid = opts.answer.filter((id) => candidates.includes(id))
        return chars(valid, { selected: true, remaining: candidates.filter((c) => !valid.includes(c)) })
      }
      if (opts.purpose === 'condition') return chars(candidates) // choose inside a condition: treat as "any candidate" (validation flags it)
      if (candidates.length === 0) return chars([])
      if (typeof count === 'number' && candidates.length <= count) return chars(candidates, { selected: true, remaining: [] })
      return { kind: 'needsInput', prompt: target.prompt, candidates, count, by: target.by }
    }
  }
}

/** Members of a character pool in party order (including the dead; callers filter). */
export function poolMembers(ctx: EngineContext, from: CharacterPool): string[] {
  if (from === 'party') return partyOrder(ctx)
  if (from === 'enemies' || from === 'combatants') {
    const cb = ctx.state.combat
    const enemies = (cb?.enemyIds ?? []).filter((id) => ctx.state.characters[id])
    return from === 'enemies' ? enemies : [...sortByParty(ctx, cb?.heroIds ?? []), ...enemies]
  }
  if (from === 'encounter' && ctx.state.activeEncounter) {
    const g = ctx.state.groups.find((x) => x.id === ctx.state.activeEncounter!.groupId)
    if (g) return sortByParty(ctx, g.characterIds)
  }
  return sortByParty(ctx, activeGroup(ctx).characterIds)
}

/** Characters passing a filter condition as `self`. */
export function filterCandidates(ctx: EngineContext, ids: string[], filter: Condition | undefined, scope: Scope): string[] {
  if (!filter) return ids
  return ids.filter((id) => evaluate(ctx, filter, { ...scope, selfId: id }))
}

function byValue(ctx: EngineContext, id: string, by: SelectBy | undefined, scope: Scope): number {
  if (!by) return 0
  switch (by.type) {
    case 'stat':
      return effectiveStat(ctx, id, by.statId)
    case 'hp':
      return hp(ctx, id)?.current ?? 0
    case 'maxHp':
      return hp(ctx, id)?.max ?? 0
    case 'hpPercent': {
      const h = hp(ctx, id)
      return h && h.max > 0 ? (h.current / h.max) * 100 : 0
    }
    case 'tagValue':
      return getTagValue(ctx, { scope: 'character', id }, by.tagId) ?? 0
    case 'itemQty':
      return inventoryOf(ctx, id)[by.itemId] ?? 0
    case 'formula':
      return evalFormula(ctx, by.formula, { ...scope, selfId: id })
  }
}

function resolveCount(ctx: EngineContext, count: number | Range | undefined): number {
  if (count === undefined) return 1
  if (typeof count === 'number') return count
  return ctx.rng.int(count.min, count.max)
}

/**
 * Select characters. Returns picked ids AND the remaining ordered candidates (used when a targeted
 * reaction blocks someone and the next candidate must be pulled in).
 */
export function selectCharacters(
  ctx: EngineContext,
  t: Extract<Target, { type: 'select' }>,
  scope: Scope,
  forceIncludeDead = false,
): { picked: string[]; remaining: string[] } {
  let cands = poolMembers(ctx, t.from)
  if (!(t.includeDead || forceIncludeDead)) cands = cands.filter((id) => !isDead(ctx, id))
  cands = filterCandidates(ctx, cands, t.filter, scope)
  const order = new Map(partyOrder(ctx).map((id, i) => [id, i]))
  const po = (id: string) => order.get(id) ?? 0
  let ordered: string[]
  switch (t.pick) {
    case 'all':
      return { picked: cands, remaining: [] }
    case 'first':
      ordered = cands
      break
    case 'random':
      ordered = ctx.rng.shuffle(cands)
      break
    case 'best':
    case 'worst': {
      const dir = t.pick === 'best' ? -1 : 1
      const vals = new Map(cands.map((id) => [id, byValue(ctx, id, t.by, scope)]))
      ordered = [...cands].sort((a, b) => dir * (vals.get(a)! - vals.get(b)!) || po(a) - po(b))
      break
    }
    case 'firstDied':
    case 'lastDied': {
      const dir = t.pick === 'firstDied' ? 1 : -1
      ordered = cands
        .filter((id) => ctx.state.characters[id]?.deathSeq !== undefined)
        .sort((a, b) => dir * (ctx.state.characters[a].deathSeq! - ctx.state.characters[b].deathSeq!))
      break
    }
    case 'firstJoined':
      ordered = [...cands].sort((a, b) => ctx.state.characters[a].joinOrder - ctx.state.characters[b].joinOrder)
      break
    case 'lastActed': {
      const last = ctx.state.lastActorId
      ordered = last && cands.includes(last) ? [last, ...cands.filter((c) => c !== last)] : cands
      break
    }
  }
  const n = resolveCount(ctx, t.count)
  return { picked: ordered.slice(0, n), remaining: ordered.slice(n) }
}
