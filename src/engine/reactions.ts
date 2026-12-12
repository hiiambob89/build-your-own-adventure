/**
 * Reactions: items, tags and classes that block, change, redirect or respond to effects.
 */
import type { Effect, ExecFrame, Reaction } from '../schema'
import { log, type EngineContext } from './context'
import { evaluate } from './conditions'
import { evalFormula } from './formula/env'
import { childFrame } from './interpreter'
import { computeChance } from './odds'
import { changeItem, characterName, getTags, inventoryOf, removeTag } from './state'
import { resolveTarget } from './targets'

export interface ReactionSource {
  reaction: Reaction
  ownerId: string
  origin: { kind: 'item'; itemId: string } | { kind: 'tag'; tagId: string } | { kind: 'class'; classId: string } | { kind: 'enemy'; enemyId: string }
}

const ORIGIN_RANK = { item: 0, tag: 1, class: 2, enemy: 2 } as const

export function reactionsFor(ctx: EngineContext, characterId: string): ReactionSource[] {
  const out: ReactionSource[] = []
  const c = ctx.state.characters[characterId]
  if (!c) return out
  for (const [itemId, qty] of Object.entries(inventoryOf(ctx, characterId))) {
    if (qty <= 0) continue
    for (const r of ctx.idx.items.get(itemId)?.reactions ?? []) out.push({ reaction: r, ownerId: characterId, origin: { kind: 'item', itemId } })
  }
  for (const t of getTags(ctx, { scope: 'character', id: characterId })) {
    for (const r of ctx.idx.tags.get(t.tagId)?.reactions ?? []) out.push({ reaction: r, ownerId: characterId, origin: { kind: 'tag', tagId: t.tagId } })
  }
  if (c.classId) for (const r of ctx.idx.classes.get(c.classId)?.reactions ?? []) out.push({ reaction: r, ownerId: characterId, origin: { kind: 'class', classId: c.classId } })
  if (c.enemy) for (const r of ctx.idx.enemies.get(c.enemy.enemyId)?.reactions ?? []) out.push({ reaction: r, ownerId: characterId, origin: { kind: 'enemy', enemyId: c.enemy.enemyId } })
  return out
    .map((x, i) => ({ x, i }))
    .sort((a, b) => (a.x.reaction.priority ?? 0) - (b.x.reaction.priority ?? 0) || ORIGIN_RANK[a.x.origin.kind] - ORIGIN_RANK[b.x.origin.kind] || a.i - b.i)
    .map((y) => y.x)
}

export function matches(reaction: Reaction, effect: Effect, categories: string[]): boolean {
  const m = reaction.match
  if (m.categories?.some((c) => categories.includes(c))) return true
  if (m.effectTypes?.includes(effect.type)) return true
  return false
}

function originName(ctx: EngineContext, src: ReactionSource): string {
  if (src.origin.kind === 'item') return ctx.idx.items.get(src.origin.itemId)?.name ?? src.origin.itemId
  if (src.origin.kind === 'tag') return ctx.idx.tags.get(src.origin.tagId)?.name ?? src.origin.tagId
  // an enemy's own reaction: name the reaction ("Phantom's Untouchable"), not the enemy twice
  if (src.origin.kind === 'enemy') return src.reaction.name || (ctx.idx.enemies.get(src.origin.enemyId)?.name ?? src.origin.enemyId)
  return ctx.idx.classes.get(src.origin.classId)?.name ?? src.origin.classId
}

/** when + chance gate. Chance rolls are logged only when they fail or succeed visibly. */
function fires(ctx: EngineContext, src: ReactionSource, frame: ExecFrame | undefined): boolean {
  const scope = { bindings: frame?.bindings ?? {}, selfId: src.ownerId, sourceIds: frame?.context.sourceIds }
  if (!evaluate(ctx, src.reaction.when, scope)) return false
  if (src.reaction.chance) {
    const c = computeChance(ctx, src.reaction.chance, scope)
    const roll = ctx.rng.int(1, 100)
    const ok = roll <= c.total
    log(ctx, {
      kind: 'roll',
      message: `${characterName(ctx, src.ownerId)}'s ${src.reaction.name}: ${c.total}% — rolled ${roll} — ${ok ? 'triggers' : 'no effect'}.`,
      detail: { chance: c.total, roll, breakdown: c.parts },
    })
    return ok
  }
  return true
}

function consume(ctx: EngineContext, src: ReactionSource): void {
  const c = src.reaction.consume
  if (!c) return
  if (c.itemQty && src.origin.kind === 'item') changeItem(ctx, src.ownerId, src.origin.itemId, -c.itemQty)
  if (c.removeTag && src.origin.kind === 'tag') removeTag(ctx, { scope: 'character', id: src.ownerId }, src.origin.tagId)
}

function tooDeep(ctx: EngineContext, depth: number): boolean {
  if (depth >= ctx.idx.adventure.settings.reactionDepthLimit) {
    log(ctx, { kind: 'warning', message: 'Reactions are triggering each other too deeply; skipping further reactions.' })
    return true
  }
  return false
}

/**
 * on:'targeted' — after a select/choose picks candidates, drop anyone protected by a matching 'block'
 * reaction and pull in the next candidate so the count is still met if possible.
 */
export function applyTargetedReactions(ctx: EngineContext, effect: Effect, categories: string[], picked: string[], remaining: string[], depth: number): string[] {
  if (tooDeep(ctx, depth)) return picked
  const pool = [...remaining]
  const out: string[] = []
  const queue = [...picked]
  while (queue.length) {
    const id = queue.shift()!
    const blocker = reactionsFor(ctx, id).find((src) => src.reaction.on === 'targeted' && src.reaction.do.type === 'block' && matches(src.reaction, effect, categories) && fires(ctx, src, undefined))
    if (blocker) {
      consume(ctx, blocker)
      log(ctx, { kind: 'reaction', message: `${characterName(ctx, id)}'s ${originName(ctx, blocker)} keeps them from being singled out.` })
      const next = pool.shift()
      if (next) queue.push(next)
      continue
    }
    out.push(id)
  }
  return out
}

export type BeforeResult = { type: 'proceed'; amount?: number } | { type: 'blocked' } | { type: 'redirected'; toIds: string[] }

/**
 * on:'beforeEffect' for one target. Reaction-run effects are appended to `deferred` (the caller pushes
 * them after it finishes the current effect).
 */
export function applyBeforeReactions(ctx: EngineContext, effect: Effect, categories: string[], targetId: string, amount: number | undefined, frame: ExecFrame, deferred: ExecFrame[]): BeforeResult {
  const depth = frame.context.reactionDepth
  const list = reactionsFor(ctx, targetId).filter((s) => s.reaction.on === 'beforeEffect' && matches(s.reaction, effect, categories))
  if (!list.length || tooDeep(ctx, depth)) return { type: 'proceed', amount }
  let amt = amount
  for (const src of list) {
    if (!fires(ctx, src, frame)) continue
    const who = characterName(ctx, targetId)
    const what = originName(ctx, src)
    const d = src.reaction.do
    consume(ctx, src)
    if (d.type === 'block') {
      log(ctx, { kind: 'reaction', message: `${who}'s ${what} blocks it.` })
      return { type: 'blocked' }
    }
    if (d.type === 'modifyAmount' && amt !== undefined) {
      const before = amt
      if (d.formula) amt = evalFormula(ctx, d.formula, { bindings: frame.bindings, selfId: targetId }, { amount: amt })
      else amt = amt * (d.multiply ?? 1) + (d.add ?? 0)
      amt = Math.max(0, Math.floor(amt))
      log(ctx, { kind: 'reaction', message: `${who}'s ${what} changes ${before} to ${amt}.` })
    } else if (d.type === 'redirect') {
      const r = resolveTarget(ctx, d.target, { bindings: {}, selfId: targetId }, { purpose: 'effect' })
      const ids = r.kind === 'characters' ? r.ids : []
      if (ids.length) {
        log(ctx, { kind: 'reaction', message: `${who}'s ${what} redirects it to ${ids.map((i) => characterName(ctx, i)).join(', ')}.` })
        return { type: 'redirected', toIds: ids }
      }
    } else if (d.type === 'effects') {
      log(ctx, { kind: 'reaction', message: `${who}'s ${what} triggers.` })
      deferred.push(reactionFrame(frame, d.effects, targetId, depth, `${what}`))
    }
  }
  return { type: 'proceed', amount: amt }
}

/** on:'afterEffect': run matching reactions' effects. */
export function applyAfterReactions(ctx: EngineContext, effect: Effect, categories: string[], targetId: string, frame: ExecFrame, deferred: ExecFrame[]): void {
  const depth = frame.context.reactionDepth
  const list = reactionsFor(ctx, targetId).filter((s) => s.reaction.on === 'afterEffect' && matches(s.reaction, effect, categories))
  if (!list.length || tooDeep(ctx, depth)) return
  for (const src of list) {
    if (src.reaction.do.type !== 'effects' || !fires(ctx, src, frame)) continue
    consume(ctx, src)
    log(ctx, { kind: 'reaction', message: `${characterName(ctx, targetId)}'s ${originName(ctx, src)} triggers.` })
    deferred.push(reactionFrame(frame, src.reaction.do.effects, targetId, depth, originName(ctx, src)))
  }
}

function reactionFrame(parent: ExecFrame, effects: Effect[], ownerId: string, depth: number, label: string): ExecFrame {
  const f = childFrame(parent, effects, { selfId: ownerId, sourceIds: parent.context.sourceIds, reactionDepth: depth + 1, label })
  f.bindings = {} // reactions don't see or leak the chain's bindings
  return f
}
