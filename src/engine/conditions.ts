/**
 * Condition evaluation. Ticket E-06.
 */
import type { Cmp, Condition } from '../schema'
import { notImplemented, type EngineContext } from './context'
import type { Scope } from './targets'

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

/**
 * OUTLINE
 * - always → true; all/any/not → recurse (all of [] = true, any of [] = false)
 * - character conditions (hasTag/tagValue/stat/hasItem/isClass/health):
 *     resolveTarget(purpose 'condition'). Holders (game/node/...) are valid for hasTag/tagValue only.
 *     quantifier: default 'any'; shorthand 'allInGroup' forces 'all'; empty set → false.
 *     A `choose` target inside a condition is an authoring error → validation flags it; at runtime treat as false + warning.
 * - hasTag: tag present (and value >= minValue if given). Uses getTagValue.
 * - stat: effectiveStat vs value.  hasItem: inventoryOf(id)[itemId] >= (minQty ?? 1).
 * - health: requires healthEnabled; percent → floor(current/max*100). Health disabled → false + no warning.
 * - actorCount: state.currentActorIds.length.  actorsInclude: any current actor matches characterId/classId/tagId (all given fields must match).
 * - formula: evaluateFormula(...) !== 0 (E-08).
 * Never throws for bad references: unknown id → false (validation reports it).
 */
export function evaluate(_ctx: EngineContext, _cond: Condition | undefined, _scope: Scope): boolean {
  return notImplemented('E-06')
}

/** Human-readable explanation, used for locked-choice text ("Requires STR ≥ 6"). Ticket ED-14. */
export function describeCondition(_cond: Condition, _names: (kind: string, id: string) => string): string {
  return notImplemented('ED-14')
}
