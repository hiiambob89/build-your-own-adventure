/**
 * Amount evaluation. Always returns an integer.
 */
import type { Amount } from '../schema'
import type { EngineContext } from './context'
import { evalFormula } from './formula/env'
import { effectiveStat, hp } from './state'
import { resolveTarget, type Scope } from './targets'

/** Evaluate an Amount FOR ONE TARGET character (percentOf is per target). */
export function evalAmount(ctx: EngineContext, amount: Amount, scope: Scope, targetId?: string): number {
  if (typeof amount === 'number') return Math.trunc(amount)
  if (!('type' in amount)) return ctx.rng.int(amount.min, amount.max)
  switch (amount.type) {
    case 'percentOf': {
      const h = targetId ? hp(ctx, targetId) : undefined
      if (!h) return 0
      const base = amount.of === 'currentHp' ? h.current : h.max
      const raw = (base * amount.value) / 100
      const round = amount.round ?? 'down'
      let v = round === 'up' ? Math.ceil(raw) : round === 'nearest' ? Math.round(raw) : Math.floor(raw)
      if (amount.value > 0 && v < 1 && base > 0) v = 1
      return v
    }
    case 'stat': {
      const r = resolveTarget(ctx, amount.target, { ...scope, selfId: scope.selfId ?? targetId }, { purpose: 'condition', statHint: amount.statId })
      const id = r.kind === 'characters' ? r.ids[0] : undefined
      if (!id) return 0
      return Math.trunc(effectiveStat(ctx, id, amount.statId) * (amount.multiplier ?? 1))
    }
    case 'formula':
      return Math.trunc(evalFormula(ctx, amount.formula, { ...scope, selfId: targetId ?? scope.selfId }))
  }
}
