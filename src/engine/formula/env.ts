/**
 * Builds a FormulaEnv over the engine state.
 *
 * Variables (first path segment):
 *   initiator | acting | self | source | <binding>  → character fields:
 *       .hp .maxHp .alive  |  .<statId> (effective)  |  .<tagId> (tag value, 0 if absent)  |  .items.<itemId>
 *   game.<tagId>  node.<tagId> (active group's node)
 *   encounter.enemies  (total)  encounter.enemies.<enemyId>
 *   actors.count  group.count group.alive  party.count party.alive
 *   amount  (reaction modifyAmount only; pass extras.amount)
 */
import type { EngineContext } from '../context'
import { activeGroup, effectiveStat, getTagValue, hp, inventoryOf, isDead, livingMembers, loreCount, moneyOf, partyOrder, taggedItemCount, taggedItemTotal } from '../state'
import type { Scope } from '../targets'
import { evaluateFormula, type FormulaEnv } from './index'

export function charRoot(ctx: EngineContext, scope: Scope, root: string): string | undefined | null {
  const s = ctx.state
  switch (root) {
    case 'initiator':
      return s.activeEncounter?.initiatorIds[0] ?? s.currentActorIds[0]
    case 'acting':
      return s.currentActorIds[0]
    case 'self':
      return scope.selfId
    case 'source':
      return scope.sourceIds?.[0]
  }
  if (root in scope.bindings) return scope.bindings[root][0]
  return null // not a character root
}

function charField(ctx: EngineContext, id: string | undefined, field: string | undefined, rest: string[]): number | undefined {
  if (!id || !ctx.state.characters[id]) return 0 // a root that resolves to nobody evaluates to 0
  if (field === undefined) return undefined
  if (field === 'hp') return hp(ctx, id)?.current ?? 0
  if (field === 'maxHp') return hp(ctx, id)?.max ?? 0
  if (field === 'alive') return isDead(ctx, id) ? 0 : 1
  if (field === 'items') return rest[0] ? (inventoryOf(ctx, id)[rest[0]] ?? 0) : undefined
  if (field === 'money') return rest[0] ? (moneyOf(ctx, id)[rest[0]] ?? 0) : undefined
  if (field === 'tagged') return rest[0] ? taggedItemCount(ctx, id, rest[0]) : undefined
  if (ctx.idx.stats.has(field)) return effectiveStat(ctx, id, field)
  if (ctx.idx.tags.has(field)) return getTagValue(ctx, { scope: 'character', id }, field) ?? 0
  return undefined
}

function membersOf(ctx: EngineContext, root: string, aliveOnly: boolean): string[] {
  let ids: string[]
  if (root === 'actors') ids = ctx.state.currentActorIds
  else if (root === 'group') ids = activeGroup(ctx).characterIds
  else ids = partyOrder(ctx)
  return aliveOnly ? ids.filter((id) => !isDead(ctx, id)) : ids
}

export function makeEnv(ctx: EngineContext, scope: Scope, extras: { amount?: number } = {}, calcStack: string[] = []): FormulaEnv {
  const env: FormulaEnv = {
    variable(parts) {
      const [root, field, ...rest] = parts
      if (root === 'calc') {
        const calc = field ? ctx.idx.adventure.calcs?.find((c) => c.id === field) : undefined
        if (!calc) return undefined
        if (calcStack.includes(calc.id) || calcStack.length >= 12) {
          env.warn(`Calculation "${calc.name}" uses itself (${[...calcStack, calc.id].join(' → ')}); counted as 0.`)
          return 0
        }
        return evaluateFormula(calc.formula, makeEnv(ctx, scope, extras, [...calcStack, calc.id]))
      }
      const cr = charRoot(ctx, scope, root)
      if (cr !== null) return charField(ctx, cr, field, rest)
      if (root === 'visits') return field ? (ctx.state.visits?.[field] ?? 0) : undefined
      if (root === 'turns' && !field) return ctx.state.turns ?? 0
      if (root === 'game') return field ? (getTagValue(ctx, { scope: 'game' }, field) ?? 0) : undefined
      if (root === 'node') return field ? (getTagValue(ctx, { scope: 'node', id: activeGroup(ctx).nodeId }, field) ?? 0) : undefined
      if (root === 'encounter' && field === 'enemies') {
        const enemies = ctx.state.activeEncounter?.enemies ?? []
        if (rest[0]) return enemies.filter((e) => e.enemyId === rest[0]).reduce((a, e) => a + e.count, 0)
        return enemies.reduce((a, e) => a + e.count, 0)
      }
      if (root === 'actors' && field === 'count') return ctx.state.currentActorIds.length
      if ((root === 'group' || root === 'party') && field === 'count') return membersOf(ctx, root, false).length
      if (root === 'lore') {
        if (field === 'count' || field === undefined) return loreCount(ctx)
        return loreCount(ctx, [field, ...rest].join('.').replace(/-/g, ' '))
      }
      if ((root === 'party' || root === 'group' || root === 'actors') && field === 'tagged' && rest[0]) {
        return taggedItemTotal(ctx, membersOf(ctx, root, false), rest[0])
      }
      if (root === 'party' && field === 'money' && rest[0]) {
        if (ctx.idx.adventure.settings.inventoryMode === 'shared') return ctx.state.sharedMoney?.[rest[0]] ?? 0
        return Object.values(ctx.state.characters)
          .filter((c) => !c.enemy)
          .reduce((a, c) => a + (c.money?.[rest[0]] ?? 0), 0)
      }
      if ((root === 'group' || root === 'party') && field === 'alive') {
        if (root === 'group') return livingMembers(ctx, activeGroup(ctx).id).length
        return membersOf(ctx, root, true).length
      }
      if (root === 'amount' && parts.length === 1 && extras.amount !== undefined) return extras.amount
      return undefined
    },
    aggregate(root, fn, statId) {
      if (!ctx.idx.stats.has(statId)) return undefined
      const vals = membersOf(ctx, root, true).map((id) => effectiveStat(ctx, id, statId))
      if (vals.length === 0) return 0
      if (fn === 'sum') return vals.reduce((a, v) => a + v, 0)
      if (fn === 'avg') return vals.reduce((a, v) => a + v, 0) / vals.length
      if (fn === 'max') return Math.max(...vals)
      return Math.min(...vals)
    },
    rand: (a, b) => ctx.rng.int(a, b),
    warn: (message) => {
      ctx.state.log.push({ seq: ctx.state.seq++, actionType: ctx.actionType, actor: ctx.actor, kind: 'warning', message })
    },
  }
  return env
}

/** Evaluate a formula against the engine state. */
export function evalFormula(ctx: EngineContext, src: string, scope: Scope, extras: { amount?: number } = {}): number {
  return evaluateFormula(src, makeEnv(ctx, scope, extras))
}
