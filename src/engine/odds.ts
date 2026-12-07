/**
 * Chance and weight math. Ticket E-10.
 */
import type { Chance, Modifier } from '../schema'
import { notImplemented, type EngineContext } from './context'
import type { Scope } from './targets'

export interface Breakdown {
  total: number
  parts: { label: string; add: number }[] // first part is "Base"
}

/**
 * OUTLINE
 * perStatPoint: values = effectiveStat for each resolved character (purpose 'condition', statHint);
 *   aggregate (default 'max'; 'sum'|'avg'|'min'); v = aggregate(values) (none → 0);
 *   add = perPoint * max(0, v - (above ?? 0)). Label default "<STAT name> (<v>)".
 * ifCondition: add if evaluate(when). Label default from describeCondition or "Condition".
 * formula: add = evaluateFormula(formula).
 * Skip zero contributions in the breakdown list (but keep Base).
 */
export function modifierTotal(_ctx: EngineContext, _mods: Modifier[] | undefined, _scope: Scope): Breakdown {
  return notImplemented('E-10')
}

/**
 * chance = clamp(base + Σ mods, chance.min ?? settings.defaultChanceMin, chance.max ?? settings.defaultChanceMax)
 * base may be a formula. Returns integer percent + breakdown.
 */
export function computeChance(_ctx: EngineContext, _chance: Chance, _scope: Scope): Breakdown {
  return notImplemented('E-10')
}

/**
 * Roll d100 against a chance. Consumes state.pendingOverride if it is success/failure (log as 'override').
 * Logs a 'roll' entry with chance, roll, breakdown, outcome. Returns success.
 */
export function rollChance(_ctx: EngineContext, _chance: Chance, _scope: Scope, _label: string): boolean {
  return notImplemented('E-10')
}

/**
 * Pick an index from weighted options: weight_i = max(0, weight + modifierTotal(mods_i)).
 * Consumes pendingOverride {type:'outcome', index} if valid. All zero → index 0 + warning log.
 * Logs a 'roll' entry listing each option's final weight and the pick.
 */
export function pickWeighted(
  _ctx: EngineContext,
  _options: { weight: number; modifiers?: Modifier[]; label?: string }[],
  _scope: Scope,
  _label: string,
): number {
  return notImplemented('E-10')
}
