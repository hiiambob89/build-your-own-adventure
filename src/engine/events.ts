/**
 * Triggers: logic that fires on game events (DoTs, regen, encounter hazards, global rules).
 *
 * emit(event) collects every active trigger in a fixed order and pushes one frame per firing.
 * Order (then by priority, lower first): global → node → encounter → class → item → tag.
 * Tag decay (TagDef.decay) is applied directly (not through effects) after the triggers are queued.
 *
 * Frames are pushed so that they RUN in that order (stack is LIFO, so we push in reverse).
 * Depth: trigger frames carry reactionDepth + 1, and emit refuses to run past reactionDepthLimit,
 * so "damage → characterDied → trigger → damage → …" loops terminate.
 */
import type { ExecFrame, Trigger, TriggerEvent } from '../schema'
import { log, type EngineContext } from './context'
import { evaluate } from './conditions'
import { computeChance } from './odds'
import { activeGroup, characterName, getTags, getTagValue, inventoryOf, removeTag, setTag, type TagHolder, combatantOrder } from './state'

interface Firing {
  trigger: Trigger
  ownerKey: string // for every/maxFires counters
  selfId?: string
  label: string
  rank: number
}

export interface EmitOptions {
  subjectId?: string // the character the event is about (died/revived)
  depth?: number
  nodeId?: string // for enter/leave: the node in question (defaults to the active group's node)
}

function collect(ctx: EngineContext, event: TriggerEvent, opts: EmitOptions): Firing[] {
  const out: Firing[] = []
  const add = (list: Trigger[] | undefined, ownerKey: string, label: string, rank: number, selfId?: string) => {
    for (const t of list ?? []) if (t.on === event) out.push({ trigger: t, ownerKey, selfId, label: `${label}: ${t.name}`, rank })
  }
  const subject = opts.subjectId
  const adv = ctx.idx.adventure
  add(adv.triggers, 'global', 'Rule', 0, subject)
  const nodeId = opts.nodeId ?? activeGroup(ctx).nodeId
  const node = ctx.idx.nodes.get(nodeId)
  if (node) add(node.triggers, `node:${nodeId}`, node.title, 1, subject)
  const enc = ctx.state.activeEncounter
  if (enc) {
    const entry = ctx.idx.entries.get(enc.entryId)?.entry
    if (entry) add(entry.triggers, `entry:${entry.id}`, entry.name, 2, subject)
  }
  for (const cid of combatantOrder(ctx)) {
    const c = ctx.state.characters[cid]
    if (c.enemy) add(ctx.idx.enemies.get(c.enemy.enemyId)?.triggers, `enemy:${cid}`, c.name, 3, cid)
    if (c.classId) add(ctx.idx.classes.get(c.classId)?.triggers, `class:${c.classId}:${cid}`, `${c.name}'s class`, 3, cid)
    for (const [itemId, qty] of Object.entries(inventoryOf(ctx, cid))) {
      if (qty > 0) add(ctx.idx.items.get(itemId)?.triggers, `item:${itemId}:${cid}`, `${c.name}'s ${ctx.idx.items.get(itemId)?.name ?? itemId}`, 4, cid)
    }
    // shared inventory: item triggers would fire once per character; that's intended (each character "has" it)
    for (const t of getTags(ctx, { scope: 'character', id: cid })) {
      add(ctx.idx.tags.get(t.tagId)?.triggers, `tag:${t.tagId}:${cid}`, `${c.name} (${ctx.idx.tags.get(t.tagId)?.name ?? t.tagId})`, 5, cid)
    }
  }
  for (const t of getTags(ctx, { scope: 'game' })) add(ctx.idx.tags.get(t.tagId)?.triggers, `tag:${t.tagId}:game`, ctx.idx.tags.get(t.tagId)?.name ?? t.tagId, 5, subject)
  for (const t of getTags(ctx, { scope: 'node', id: nodeId })) add(ctx.idx.tags.get(t.tagId)?.triggers, `tag:${t.tagId}:node:${nodeId}`, ctx.idx.tags.get(t.tagId)?.name ?? t.tagId, 5, subject)
  return out
    .map((f, i) => ({ f, i }))
    .sort((a, b) => a.f.rank - b.f.rank || (a.f.trigger.priority ?? 0) - (b.f.trigger.priority ?? 0) || a.i - b.i)
    .map((x) => x.f)
}

/** Fire all triggers for an event. Pushes frames; the running interpreter loop executes them. */
export function emit(ctx: EngineContext, event: TriggerEvent, opts: EmitOptions = {}): void {
  const depth = opts.depth ?? 0
  if (depth >= ctx.idx.adventure.settings.reactionDepthLimit) {
    log(ctx, { kind: 'warning', message: `Triggers are setting each other off too deeply (${event}); skipping.` })
    return
  }
  const counts = (ctx.state.triggerCounts ??= {})
  const frames: ExecFrame[] = []
  for (const f of collect(ctx, event, opts)) {
    const key = `${f.ownerKey}|${f.trigger.id}`
    const firesKey = `${key}|fired`
    const seen = (counts[key] = (counts[key] ?? 0) + 1)
    if (seen % (f.trigger.every ?? 1) !== 0) continue
    if (f.trigger.maxFires && (counts[firesKey] ?? 0) >= f.trigger.maxFires) continue
    const scope = { bindings: {}, selfId: f.selfId, sourceIds: ctx.state.currentActorIds }
    if (!evaluate(ctx, f.trigger.when, scope)) continue
    if (f.trigger.chance) {
      const c = computeChance(ctx, f.trigger.chance, scope)
      const roll = ctx.rng.int(1, 100)
      log(ctx, { kind: 'roll', message: `${f.label}: ${c.total}% — rolled ${roll} — ${roll <= c.total ? 'triggers' : 'nothing happens'}.`, detail: { chance: c.total, roll, breakdown: c.parts, dmOnly: true } })
      if (roll > c.total) continue
    }
    counts[firesKey] = (counts[firesKey] ?? 0) + 1
    if (f.trigger.effects.length === 0) continue
    frames.push({ effects: f.trigger.effects, index: 0, bindings: {}, context: { selfId: f.selfId, sourceIds: ctx.state.currentActorIds, reactionDepth: depth + 1, label: f.label } })
  }
  for (let i = frames.length - 1; i >= 0; i--) ctx.state.execStack.push(frames[i])
  applyDecay(ctx, event)
}

/** TagDef.decay countdowns for every holder of a decaying tag. */
function applyDecay(ctx: EngineContext, event: TriggerEvent): void {
  const decaying = ctx.idx.adventure.tags.filter((t) => t.decay?.on === event)
  if (!decaying.length) return
  const holders: TagHolder[] = [{ scope: 'game' }, ...combatantOrder(ctx).map((id) => ({ scope: 'character' as const, id }))]
  for (const def of decaying) {
    for (const h of holders) {
      const v = getTagValue(ctx, h, def.id)
      if (v === undefined) continue
      const next = v - def.decay!.by
      const who = h.scope === 'character' ? characterName(ctx, h.id) : 'The world'
      if (next <= 0 && def.decay!.removeAtZero) {
        removeTag(ctx, h, def.id)
        log(ctx, { kind: 'effect', message: `${who} is no longer ${def.name}.`, detail: h.scope === 'character' ? undefined : { dmOnly: true } })
      } else {
        setTag(ctx, h, def.id, next)
      }
    }
  }
}
