/**
 * Condition evaluation and human-readable descriptions.
 */
import type { Cmp, Condition, Target } from '../schema'
import type { EngineContext } from './context'
import { evalFormula } from './formula/env'
import { effectiveStat, getTagValue, hp, inventoryOf, loreCount, moneyOf, taggedItemCount, taggedItemTotal, type TagHolder } from './state'
import { resolveTarget, type Scope } from './targets'

export function compare(a: number, op: Cmp, b: number): boolean {
  switch (op) {
    case '<':
      return a < b
    case '<=':
      return a <= b
    case '==':
      return a === b
    case '!=':
      return a !== b
    case '>=':
      return a >= b
    case '>':
      return a > b
  }
}

type Leaf = Extract<Condition, { target: Target }>

/** Evaluate a per-character predicate over a target, with any/all quantifier. Holders allowed for tag conditions. */
function quantified(ctx: EngineContext, cond: Leaf, scope: Scope, test: (holder: TagHolder) => boolean, statHint?: string): boolean {
  const r = resolveTarget(ctx, cond.target, scope, { purpose: 'condition', statHint })
  let holders: TagHolder[]
  if (r.kind === 'characters') holders = r.ids.map((id) => ({ scope: 'character', id }))
  else if (r.kind === 'holders') holders = r.holders
  else return false
  if (holders.length === 0) return false
  const q = cond.target === 'allInGroup' ? 'all' : (cond.quantifier ?? 'any')
  return q === 'all' ? holders.every(test) : holders.some(test)
}

const charId = (h: TagHolder) => (h.scope === 'character' ? h.id : undefined)

export function evaluate(ctx: EngineContext, cond: Condition | undefined, scope: Scope): boolean {
  if (!cond) return true
  switch (cond.type) {
    case 'always':
      return true
    case 'all':
      return cond.conditions.every((c) => evaluate(ctx, c, scope))
    case 'any':
      return cond.conditions.some((c) => evaluate(ctx, c, scope))
    case 'not':
      return !evaluate(ctx, cond.condition, scope)
    case 'hasTag':
      return quantified(ctx, cond, scope, (h) => {
        const v = getTagValue(ctx, h, cond.tagId)
        return v !== undefined && (cond.minValue === undefined || v >= cond.minValue)
      })
    case 'tagValue':
      return quantified(ctx, cond, scope, (h) => compare(getTagValue(ctx, h, cond.tagId) ?? 0, cond.op, cond.value))
    case 'stat':
      return quantified(
        ctx,
        cond,
        scope,
        (h) => {
          const id = charId(h)
          return !!id && compare(effectiveStat(ctx, id, cond.statId), cond.op, cond.value)
        },
        cond.statId,
      )
    case 'hasItem':
      return quantified(ctx, cond, scope, (h) => {
        const id = charId(h)
        return !!id && (inventoryOf(ctx, id)[cond.itemId] ?? 0) >= (cond.minQty ?? 1)
      })
    case 'isClass':
      return quantified(ctx, cond, scope, (h) => {
        const id = charId(h)
        return !!id && ctx.state.characters[id]?.classId === cond.classId
      })
    case 'health':
      if (!ctx.idx.adventure.settings.healthEnabled) return false
      return quantified(ctx, cond, scope, (h) => {
        const id = charId(h)
        const v = id ? hp(ctx, id) : undefined
        if (!v) return false
        const n = cond.percent ? Math.floor(v.max > 0 ? (v.current / v.max) * 100 : 0) : v.current
        return compare(n, cond.op, cond.value)
      })
    case 'actorCount':
      return compare(ctx.state.currentActorIds.length, cond.op, cond.value)
    case 'actorsInclude':
      return ctx.state.currentActorIds.some((id) => {
        const c = ctx.state.characters[id]
        if (!c) return false
        if (cond.characterId && id !== cond.characterId) return false
        if (cond.classId && c.classId !== cond.classId) return false
        if (cond.tagId && !c.tags.some((t) => t.tagId === cond.tagId)) return false
        return true
      })
    case 'formula':
      return evalFormula(ctx, cond.formula, scope) !== 0
    case 'knowsLore':
      return (ctx.state.discoveredLore ?? []).includes(cond.loreId)
    case 'hasMoney':
      return quantified(ctx, cond, scope, (h) => {
        const id = charId(h)
        return !!id && (moneyOf(ctx, id)[cond.currencyId] ?? 0) >= cond.min
      })
    case 'itemTagCount': {
      if (cond.mode === 'each') {
        return quantified(ctx, cond, scope, (h) => {
          const id = charId(h)
          return !!id && compare(taggedItemCount(ctx, id, cond.tagId), cond.op, cond.value)
        })
      }
      const r = resolveTarget(ctx, cond.target, scope, { purpose: 'condition' })
      const ids = r.kind === 'characters' ? r.ids : []
      return compare(taggedItemTotal(ctx, ids, cond.tagId), cond.op, cond.value)
    }
    case 'loreCount':
      return compare(loreCount(ctx, cond.category), cond.op, cond.value)
  }
}

// ---------------------------------------------------------------------------
// Descriptions (for locked-choice text and editor summaries)
// ---------------------------------------------------------------------------

export type NameLookup = (kind: 'stat' | 'tag' | 'item' | 'class' | 'character' | 'node' | 'pool' | 'entry' | 'lore' | 'currency', id: string) => string

const OP_WORDS: Record<Cmp, string> = { '<': '<', '<=': '≤', '==': '=', '!=': '≠', '>=': '≥', '>': '>' }

export function describeTarget(t: Target, names: NameLookup): string {
  if (typeof t === 'string') {
    const map: Record<string, string> = {
      actingCharacter: 'the acting character',
      actors: 'the actors',
      initiator: 'the initiator',
      initiators: 'the initiators',
      self: 'self',
      effectSource: 'the source',
      anyInGroup: 'anyone in the group',
      allInGroup: 'everyone in the group',
      bestInGroup: 'the best in the group',
      game: 'the world',
      currentNode: 'this scene',
    }
    return map[t] ?? t
  }
  switch (t.type) {
    case 'character':
      return names('character', t.characterId)
    case 'ref':
      return t.name
    case 'node':
      return `scene "${names('node', t.nodeId)}"`
    case 'encounterEntry':
      return `encounter "${names('entry', t.entryId)}"`
    case 'pool':
      return `pool "${names('pool', t.poolId)}"`
    case 'select': {
      const from = t.from === 'party' ? 'party member' : t.from === 'encounter' ? 'character in the encounter' : 'group member'
      const n = t.count === undefined ? 1 : typeof t.count === 'number' ? t.count : `${t.count.min}–${t.count.max}`
      const pl = n === 1 ? '' : 's'
      const byName = t.by?.type === 'stat' ? names('stat', t.by.statId) : t.by?.type === 'hp' ? 'HP' : t.by?.type === 'hpPercent' ? 'HP %' : (t.by?.type ?? '')
      switch (t.pick) {
        case 'all':
          return `every ${from}`
        case 'random':
          return n === 1 ? `a random ${from}` : `${n} random ${from}s`
        case 'first':
          return `the first ${from}${pl}`
        case 'best':
          return `the ${from}${pl} with the highest ${byName}`
        case 'worst':
          return `the ${from}${pl} with the lowest ${byName}`
        case 'firstDied':
          return `the first ${from} who died`
        case 'lastDied':
          return `the last ${from} who died`
        case 'firstJoined':
          return `the first ${from} to join`
        case 'lastActed':
          return `the last ${from} to act`
      }
      return from
    }
    case 'choose':
      return t.by === 'dm' ? 'someone the DM picks' : 'someone the player picks'
  }
}

export function describeCondition(cond: Condition, names: NameLookup): string {
  const tgt = (t: Target) => describeTarget(t, names)
  switch (cond.type) {
    case 'always':
      return 'always'
    case 'all':
      return cond.conditions.map((c) => describeCondition(c, names)).join(' and ') || 'always'
    case 'any':
      return cond.conditions.map((c) => describeCondition(c, names)).join(' or ') || 'never'
    case 'not':
      return `not (${describeCondition(cond.condition, names)})`
    case 'hasTag':
      return `${tgt(cond.target)} has ${names('tag', cond.tagId)}${cond.minValue !== undefined ? ` ${cond.minValue}+` : ''}`
    case 'tagValue':
      if (cond.value === 0 && (cond.op === '==' || cond.op === '!=')) return `${tgt(cond.target)}'s ${names('tag', cond.tagId)} is ${cond.op === '==' ? 'off' : 'on'}`
      return `${tgt(cond.target)}'s ${names('tag', cond.tagId)} ${OP_WORDS[cond.op]} ${cond.value}`
    case 'stat':
      return `${tgt(cond.target)}'s ${names('stat', cond.statId)} ${OP_WORDS[cond.op]} ${cond.value}`
    case 'hasItem':
      return `${tgt(cond.target)} has ${cond.minQty && cond.minQty > 1 ? `${cond.minQty}× ` : ''}${names('item', cond.itemId)}`
    case 'isClass':
      return `${tgt(cond.target)} is a ${names('class', cond.classId)}`
    case 'health':
      return `${tgt(cond.target)}'s HP ${OP_WORDS[cond.op]} ${cond.value}${cond.percent ? '%' : ''}`
    case 'actorCount':
      return `number of actors ${OP_WORDS[cond.op]} ${cond.value}`
    case 'actorsInclude': {
      const parts = [cond.characterId && names('character', cond.characterId), cond.classId && `a ${names('class', cond.classId)}`, cond.tagId && `someone with ${names('tag', cond.tagId)}`].filter(
        Boolean,
      )
      return `actors include ${parts.join(', ')}`
    }
    case 'formula':
      return cond.formula
    case 'knowsLore':
      return `the party knows "${names('lore', cond.loreId)}"`
    case 'hasMoney':
      return `${tgt(cond.target)} has ${cond.min} ${names('currency', cond.currencyId)}`
    case 'itemTagCount':
      return `${tgt(cond.target)} ${cond.mode === 'each' ? 'each have' : 'have'} ${OP_WORDS[cond.op]} ${cond.value} ${names('tag', cond.tagId)} items`
    case 'loreCount':
      return `${cond.category ? `${cond.category} lore` : 'lore'} found ${OP_WORDS[cond.op]} ${cond.value}`
  }
}

/** Locked-choice text: "Requires …". */
export function lockedReason(cond: Condition | undefined, names: NameLookup): string | undefined {
  if (!cond) return undefined
  return `Requires: ${describeCondition(cond, names)}`
}
