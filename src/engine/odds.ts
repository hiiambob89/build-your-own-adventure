/**
 * Chance and weight math, rolls, and DM overrides.
 */
import type { Chance, Modifier } from '../schema'
import { log, type EngineContext } from './context'
import { evaluate } from './conditions'
import { evalFormula } from './formula/env'
import { effectiveStat } from './state'
import { resolveTarget, type Scope } from './targets'

export interface Breakdown {
  total: number
  parts: { label: string; add: number }[]
}

function statName(ctx: EngineContext, id: string) {
  return ctx.idx.stats.get(id)?.name ?? id
}

/** Sum of modifiers with an itemized breakdown (zero contributions omitted). */
export function modifierTotal(ctx: EngineContext, mods: Modifier[] | undefined, scope: Scope): Breakdown {
  const parts: { label: string; add: number }[] = []
  let total = 0
  for (const m of mods ?? []) {
    let add = 0
    let label = m.label ?? ''
    if (m.type === 'perStatPoint') {
      const r = resolveTarget(ctx, m.target, scope, { purpose: 'condition', statHint: m.statId })
      const vals = r.kind === 'characters' ? r.ids.map((id) => effectiveStat(ctx, id, m.statId)) : []
      let v = 0
      if (vals.length) {
        const agg = m.aggregate ?? 'max'
        v = agg === 'sum' ? vals.reduce((a, b) => a + b, 0) : agg === 'avg' ? Math.floor(vals.reduce((a, b) => a + b, 0) / vals.length) : agg === 'min' ? Math.min(...vals) : Math.max(...vals)
      }
      add = m.perPoint * Math.max(0, v - (m.above ?? 0))
      label ||= `${statName(ctx, m.statId)} (${v})`
    } else if (m.type === 'ifCondition') {
      add = evaluate(ctx, m.when, scope) ? m.add : 0
      label ||= 'Condition'
    } else {
      add = evalFormula(ctx, m.formula, scope)
      label ||= m.formula
    }
    add = Math.trunc(add)
    if (add !== 0) parts.push({ label, add })
    total += add
  }
  return { total, parts }
}

/** chance = clamp(base + Σ mods, min, max) as an integer percent. */
export function computeChance(ctx: EngineContext, chance: Chance, scope: Scope): Breakdown {
  const s = ctx.idx.adventure.settings
  const base = Math.trunc(typeof chance.base === 'number' ? chance.base : evalFormula(ctx, chance.base.formula, scope))
  const mods = modifierTotal(ctx, chance.modifiers, scope)
  const min = chance.min ?? s.defaultChanceMin
  const max = chance.max ?? s.defaultChanceMax
  const total = Math.max(min, Math.min(max, base + mods.total))
  return { total, parts: [{ label: 'Base', add: base }, ...mods.parts] }
}

/** Roll d100 against a chance (consuming a DM success/failure override). Logs the roll. */
/** words: how to say the two results (default success/failure), e.g. ['an encounter!', 'nothing this time']. */
export function rollChance(ctx: EngineContext, chance: Chance, scope: Scope, label: string, words: [string, string] = ['success', 'failure'], opts: { dmOnly?: boolean } = {}): boolean {
  const c = computeChance(ctx, chance, scope)
  const o = ctx.state.pendingOverride
  if (o && (o.type === 'success' || o.type === 'failure')) {
    ctx.state.pendingOverride = undefined
    const success = o.type === 'success'
    log(ctx, {
      kind: 'override',
      message: `${label}: forced ${success ? words[0] : words[1]} by the DM (chance was ${c.total}%).`,
      detail: { chance: c.total, breakdown: c.parts, outcome: success ? 'success' : 'failure' },
    })
    return success
  }
  let roll: number
  let who = 'rolled'
  if (o?.type === 'rollValue') {
    ctx.state.pendingOverride = undefined
    roll = o.value
    who = 'DM rolled'
  } else roll = ctx.rng.int(1, 100)
  const success = roll <= c.total
  log(ctx, {
    kind: who === 'DM rolled' ? 'override' : 'roll',
    message: `${label}: ${c.total}% chance — ${who} ${roll} — ${success ? words[0] : words[1]}`.replace(/([^!?])$/, '$1.'),
    detail: {
      chance: c.total,
      roll,
      breakdown: c.parts,
      outcome: success ? 'success' : 'failure',
      say: words[0] === 'success' ? undefined : success ? words[0] : words[1],
      dmOnly: opts.dmOnly || undefined,
    },
  })
  return success
}

/** Pick an index from weighted options (consuming a DM outcome override). Logs the pick. */
export function pickWeighted(ctx: EngineContext, options: { weight: number; modifiers?: Modifier[]; label?: string }[], scope: Scope, label: string): number {
  const weights = options.map((o) => Math.max(0, Math.trunc(o.weight + modifierTotal(ctx, o.modifiers, scope).total)))
  const names = options.map((o, i) => o.label ?? `Option ${i + 1}`)
  const o = ctx.state.pendingOverride
  if (o?.type === 'outcome' && o.index >= 0 && o.index < options.length) {
    ctx.state.pendingOverride = undefined
    log(ctx, { kind: 'override', message: `${label}: DM chose "${names[o.index]}".`, detail: { outcome: names[o.index] } })
    return o.index
  }
  const total = weights.reduce((a, b) => a + b, 0)
  if (total <= 0) {
    log(ctx, { kind: 'warning', message: `${label}: every option has zero weight; using the first.` })
    return 0
  }
  const i = ctx.rng.weightedIndex(weights)
  log(ctx, {
    kind: 'roll',
    message: `${label}: ${names[i]} (${Math.round((weights[i] / total) * 100)}% chance).`,
    detail: { outcome: names[i], breakdown: names.map((n, k) => ({ label: n, add: weights[k] })), dmOnly: true },
  })
  return i
}
