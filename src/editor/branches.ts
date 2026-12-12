/**
 * Where can a choice end up? Walks the choice's logic the same way the engine runs it, so the canvas can draw
 * one branch per destination with the reason ("if …", "otherwise", "✓", "40%").
 *
 * Engine rules mirrored here:
 * - A "go to" in the choice's logic replaces the choice's own result (the result is skipped).
 * - A "go to" in an outcome's logic replaces that outcome's scene.
 * - The last "go to" on a path wins. "End the game" at a scene counts as a go to.
 * - Encounters (triggered or rolled on the way) are side trips: drawn, but they don't replace the destination.
 */
import { describeCondition } from '../engine'
import type { NameLookup } from '../engine/conditions'
import type { Choice, Effect, EncounterPool, WeightedEffects } from '../schema'

export type BranchKind = 'goto' | 'success' | 'failure' | 'chance' | 'logic' | 'encounter'
export type Branch = { to: string; label: string; kind: BranchKind }

type Path = { why: string[]; to?: string; kind?: BranchKind }
const MAX_PATHS = 24

const pct = (ws: number[], i: number) => {
  const total = ws.reduce((a, b) => a + b, 0)
  return total > 0 ? `${Math.round((ws[i] / total) * 100)}%` : '0%'
}
const short = (s: string, n = 34) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

/** All ways through an effect list: the reasons taken and the last go-to (if any). */
function paths(effects: Effect[] | undefined, names: NameLookup, encounters: Branch[], pools: EncounterPool[]): Path[] {
  let out: Path[] = [{ why: [] }]
  for (const e of effects ?? []) {
    const subs = effectPaths(e, names, encounters, pools)
    if (!subs) continue
    const next: Path[] = []
    for (const p of out)
      for (const s of subs) {
        if (next.length >= MAX_PATHS) break
        next.push({ why: [...p.why, ...s.why], to: s.to ?? p.to, kind: s.to ? s.kind : p.kind })
      }
    out = next
  }
  return out
}

function effectPaths(e: Effect, names: NameLookup, encounters: Branch[], pools: EncounterPool[]): Path[] | undefined {
  const sub = (fx: Effect[] | undefined) => paths(fx, names, encounters, pools)
  const tag = (ps: Path[], why: string, kind: BranchKind) => ps.map((p) => ({ why: [why, ...p.why], to: p.to, kind: p.to ? (p.kind === 'goto' ? kind : p.kind) : undefined }))
  switch (e.type) {
    case 'gotoNode':
      return [{ why: [], to: e.nodeId, kind: 'goto' }]
    case 'endGame':
      return e.endingNodeId ? [{ why: [], to: e.endingNodeId, kind: 'goto' }] : undefined
    case 'if': {
      const cond = short(describeCondition(e.when, names))
      return [...tag(sub(e.then), `if ${cond}`, 'logic'), ...tag(sub(e.else), 'otherwise', 'logic')]
    }
    case 'random': {
      const ws = e.options.map((o: WeightedEffects) => o.weight)
      return e.options.flatMap((o: WeightedEffects, i: number) => tag(sub(o.effects), `${o.label ? o.label + ' ' : ''}${pct(ws, i)}${o.modifiers?.length ? '~' : ''}`, 'chance'))
    }
    case 'roll': {
      const what = e.label ? `${e.label} ` : ''
      return [...tag(sub(e.success), `${what}✓`, 'success'), ...tag(sub(e.failure), `${what}✗`, 'failure')]
    }
    case 'minigame':
      return [...tag(sub(e.success), 'win', 'success'), ...tag(sub(e.failure), 'lose', 'failure')]
    case 'triggerEncounter': {
      const pool = pools.find((p) => p.id === e.poolId) ?? pools.find((p) => p.entries.some((x) => x.id === e.entryId))
      for (const en of pool?.entries ?? []) if (!e.entryId || en.id === e.entryId) encounters.push({ to: en.node.id, label: 'encounter', kind: 'encounter' })
      return undefined
    }
    default:
      return undefined
  }
}

/** One branch per destination (reasons merged with " / "), plus encounter side trips. */
export function choiceBranches(choice: Choice, names: NameLookup, pools: EncounterPool[] = []): Branch[] {
  const encounters: Branch[] = []
  const finals: { to: string; why: string[]; kind: BranchKind }[] = []
  const r = choice.resolution
  // a "use an item" choice ignores its result: the item rows below decide
  const outcomes: { to: string; why?: string; kind: BranchKind; effects?: Effect[] }[] = choice.useItem
    ? []
    : r.type === 'goto'
      ? [{ to: r.to, kind: 'goto' }]
      : r.type === 'check'
        ? [
            { to: r.success.to, why: '✓', kind: 'success', effects: r.success.effects },
            { to: r.failure.to, why: '✗', kind: 'failure', effects: r.failure.effects },
          ]
        : r.type === 'branch'
          ? [
              ...r.routes.map((o) => ({
                to: o.to,
                why: o.label || (o.when.type === 'always' ? 'always' : `if ${short(describeCondition(o.when, names))}`),
                kind: 'logic' as const,
                effects: o.effects,
              })),
              { to: r.otherwise.to, why: 'otherwise', kind: 'logic' as const, effects: r.otherwise.effects },
            ]
          : r.outcomes.map((o, i) => ({
              to: o.to,
              why: `${o.label ? o.label + ' ' : ''}${pct(
                r.outcomes.map((x) => x.weight),
                i,
              )}${o.modifiers?.length ? '~' : ''}`,
              kind: 'chance' as const,
              effects: o.effects,
            }))
  const after = choice.afterEffects ?? []
  for (const p of paths(choice.effects, names, encounters, pools)) {
    if (p.to) {
      for (const a of paths(after, names, encounters, pools)) finals.push({ to: a.to ?? p.to, why: [...p.why, ...a.why], kind: a.to ? (a.kind ?? 'goto') : (p.kind ?? 'goto') })
      continue
    }
    if (choice.encounterRoll) {
      const pool = pools.find((x) => x.id === choice.encounterRoll!.poolId)
      for (const en of pool?.entries ?? []) encounters.push({ to: en.node.id, label: 'maybe an encounter', kind: 'encounter' })
    }
    for (const o of outcomes)
      for (const q of paths([...(o.effects ?? []), ...after], names, encounters, pools)) {
        const why = [...p.why, ...(o.why ? [o.why] : []), ...q.why]
        const base: BranchKind = p.why.length && o.kind === 'goto' ? 'logic' : o.kind
        finals.push({ to: q.to ?? o.to, why, kind: q.to && q.kind && q.kind !== 'goto' ? q.kind : base })
      }
  }
  for (const cmd of choice.commands ?? []) {
    const said = cmd.keywords[0] ? `“${short(cmd.keywords[0], 24)}”` : 'typed'
    const cond = cmd.when ? [`if ${short(describeCondition(cmd.when, names))}`] : []
    for (const q of paths([...(cmd.effects ?? []), ...after], names, encounters, pools)) finals.push({ to: q.to ?? cmd.to, why: [said, ...cond, ...q.why], kind: 'logic' })
  }
  if (choice.useItem) {
    for (const row of choice.useItem.routes) {
      const what = row.itemIds?.length ? row.itemIds.map((id) => names('item', id)).join(' / ') : row.itemTag ? `any ${names('tag', row.itemTag)}` : 'an item'
      for (const q of paths([...(row.effects ?? []), ...after], names, encounters, pools)) finals.push({ to: q.to ?? row.to, why: [`use ${short(what, 24)}`, ...q.why], kind: 'logic' })
    }
    const other = choice.useItem.otherwise
    if (other) for (const q of paths([...(other.effects ?? []), ...after], names, encounters, pools)) finals.push({ to: q.to ?? other.to, why: ['anything else', ...q.why], kind: 'logic' })
  }
  if (choice.gateFailOutcome) finals.push({ to: choice.gateFailOutcome.to, why: ["can't"], kind: 'failure' })

  const byTo = new Map<string, Branch>()
  for (const f of finals) {
    const label = f.why.join(', ')
    const b = byTo.get(f.to)
    if (!b) byTo.set(f.to, { to: f.to, label, kind: f.kind })
    else if (label && !b.label.split(' / ').includes(label)) {
      b.label = b.label ? `${b.label} / ${label}` : label
      if (b.kind !== f.kind) b.kind = 'logic'
    }
  }
  const seen = new Set(byTo.keys())
  const side = encounters.filter((e) => !seen.has(e.to) && (seen.add(e.to), true))
  return [...byTo.values(), ...side]
}
