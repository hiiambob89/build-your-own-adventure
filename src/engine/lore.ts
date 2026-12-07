/**
 * Lore: the journal, readable notes, and scattering notes/items into random rooms.
 */
import type { Adventure, RunState } from '../schema'
import { indexAdventure, log, type EngineContext } from './context'
import { createRng } from './rng'
import { activeGroup, changeItem, characterName, inventoryOf } from './state'

/** Add a lore entry to the journal. show = log its text as a message (players see it). */
export function revealLore(ctx: EngineContext, loreId: string, show = true): void {
  const entry = ctx.idx.adventure.lore?.find((l) => l.id === loreId)
  if (!entry) {
    log(ctx, { kind: 'warning', message: `Unknown lore "${loreId}".` })
    return
  }
  const journal = (ctx.state.discoveredLore ??= [])
  const isNew = !journal.includes(loreId)
  if (isNew) journal.push(loreId)
  if (show) log(ctx, { kind: 'message', message: `📜 ${entry.title}\n${entry.text}` })
  if (isNew) log(ctx, { kind: 'system', message: `Added to the journal: ${entry.title}.` })
}

export function knowsLore(ctx: EngineContext, loreId: string): boolean {
  return (ctx.state.discoveredLore ?? []).includes(loreId)
}

/** Place scattered things at run start. Uses the run RNG, so the same seed gives the same layout. */
export function applyScatter(ctx: EngineContext): void {
  const adv = ctx.idx.adventure
  const placements: NonNullable<RunState['placements']> = (ctx.state.placements ??= {})
  let n = 0
  for (const rule of adv.scatter ?? []) {
    let rooms = rule.where.nodeIds?.filter((id) => ctx.idx.nodes.has(id)) ?? []
    if (rule.where.nodeTag) rooms = [...rooms, ...adv.nodes.filter((nd) => nd.tags.some((t) => t.tagId === rule.where.nodeTag)).map((nd) => nd.id)]
    rooms = [...new Set(rooms)]
    if (!rooms.length) continue
    let free = ctx.rng.shuffle(rooms)
    for (const thing of rule.things) {
      if (rule.chance !== undefined && ctx.rng.int(1, 100) > rule.chance) continue
      let room: string
      if (rule.spread !== false) {
        if (!free.length) free = ctx.rng.shuffle(rooms)
        room = free.shift()!
      } else room = ctx.rng.pick(rooms)
      ;(placements[room] ??= []).push({
        id: `p${++n}`,
        kind: thing.kind,
        refId: thing.id,
        ...(thing.qty ? { qty: thing.qty } : {}),
        ...(thing.label ? { label: thing.label } : {}),
      })
    }
  }
}

export interface PlacementView {
  placementId: string
  label: string
}

function placementLabel(ctx: EngineContext, p: NonNullable<RunState['placements']>[string][number]): string {
  if (p.label) return p.label
  if (p.kind === 'item') return ctx.idx.items.get(p.refId)?.name ?? p.refId
  return ctx.idx.adventure.lore?.find((l) => l.id === p.refId)?.title ?? 'A note'
}

/** Things lying around in the active group's room (for the "Look around" section). */
export function placementsHere(adventure: Adventure, state: RunState): PlacementView[] {
  const ctx: EngineContext = { idx: indexAdventure(adventure), state, rng: createRng(0), actor: 'view', actionType: 'view' }
  const node = activeGroup(ctx).nodeId
  return (state.placements?.[node] ?? []).map((p) => ({ placementId: p.id, label: placementLabel(ctx, p) }))
}

export function takePlacement(ctx: EngineContext, placementId: string): void {
  const node = activeGroup(ctx).nodeId
  const list = ctx.state.placements?.[node] ?? []
  const i = list.findIndex((p) => p.id === placementId)
  if (i < 0) {
    log(ctx, { kind: 'system', message: "There's nothing like that here." })
    return
  }
  const p = list[i]
  list.splice(i, 1)
  const actor = ctx.state.currentActorIds[0]
  if (p.kind === 'lore') {
    log(ctx, { kind: 'move', message: `${actor ? characterName(ctx, actor) + ' finds' : 'You find'} ${placementLabel(ctx, p)}.` })
    revealLore(ctx, p.refId, true)
    return
  }
  if (!actor) {
    log(ctx, { kind: 'system', message: 'Nobody can carry that.' })
    list.splice(i, 0, p)
    return
  }
  const got = changeItem(ctx, actor, p.refId, p.qty ?? 1)
  log(ctx, { kind: 'effect', message: `${characterName(ctx, actor)} picks up ${got}× ${ctx.idx.items.get(p.refId)?.name ?? p.refId}.` })
}

export function readItem(ctx: EngineContext, characterId: string, itemId: string): void {
  const item = ctx.idx.items.get(itemId)
  if (!item?.readable) {
    log(ctx, { kind: 'system', message: "There's nothing to read." })
    return
  }
  if ((inventoryOf(ctx, characterId)[itemId] ?? 0) <= 0) {
    log(ctx, { kind: 'system', message: `${characterName(ctx, characterId)} doesn't have that.` })
    return
  }
  log(ctx, { kind: 'message', message: `📜 ${item.name}\n${item.readable.text}` })
  if (item.readable.loreId) revealLore(ctx, item.readable.loreId, false)
}

/** Drop an item or lore entry into a room at runtime. */
export function placeThing(ctx: EngineContext, nodeId: string, kind: 'item' | 'lore', thingId: string, qty = 1, label?: string): void {
  const placements = (ctx.state.placements ??= {})
  const n = Object.values(placements).reduce((a, l) => a + l.length, 0) + ctx.state.seq
  ;(placements[nodeId] ??= []).push({ id: `p${n}`, kind, refId: thingId, ...(kind === 'item' ? { qty } : {}), ...(label ? { label } : {}) })
  const what = kind === 'item' ? (ctx.idx.items.get(thingId)?.name ?? thingId) : (ctx.idx.adventure.lore?.find((l) => l.id === thingId)?.title ?? thingId)
  log(ctx, { kind: 'effect', message: `${what} appears somewhere in "${ctx.idx.nodes.get(nodeId)?.title ?? nodeId}".` })
}
