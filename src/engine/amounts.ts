/**
 * Amount evaluation. Ticket E-09.
 */
import type { Amount } from '../schema'
import { notImplemented, type EngineContext } from './context'
import type { Scope } from './targets'

/**
 * Evaluate an Amount FOR ONE TARGET character (percentOf is per target).
 * OUTLINE
 * - number → Math.trunc(number)
 * - Range {min,max} → rng.int(min, max)
 * - percentOf → base = currentHp|maxHp of `targetId`; raw = base * value / 100;
 *     round default 'down'; if value > 0 and result < 1 → 1. No HP (health off / non-character) → 0.
 * - stat → effectiveStat(resolved target, first character) * (multiplier ?? 1), truncated
 * - formula → evaluateFormula with scope + `self` = targetId (E-08), truncated
 * Always returns an integer.
 */
export function evalAmount(_ctx: EngineContext, _amount: Amount, _scope: Scope, _targetId?: string): number {
  return notImplemented('E-09')
}
