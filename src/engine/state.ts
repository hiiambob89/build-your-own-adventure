/**
 * Low-level state helpers: tags on any scope, effective stats, HP, inventory.
 * Pure helpers over the draft state; no logging here.
 *
 * Runtime tag storage for nodes / encounter entries: the first time a node's (or entry's) tags are
 * changed at runtime, its authored tag list is COPIED into state.nodeTags[id] (or entryTags), and from
 * then on the runtime list is used exclusively. This lets runtime code remove authored tags without
 * tombstones (and keeps saves valid JSON).
 */
import { SYSTEM_TAGS, type TagInstance } from '../schema'
import type { EngineContext } from './context'

/** Where a tag lives. */
export type TagHolder =
  | { scope: 'game' }
  | { scope: 'character'; id: string }
  | { scope: 'node'; id: string }
  | { scope: 'encounterEntry'; id: string }
  | { scope: 'pool'; id: string }

function authoredTags(ctx: EngineContext, holder: TagHolder): TagInstance[] {
  if (holder.scope === 'node') return ctx.idx.nodes.get(holder.id)?.tags ?? []
  if (holder.scope === 'encounterEntry') return ctx.idx.entries.get(holder.id)?.entry.tags ?? []
  return []
}

/** Read tags for a holder (never mutate the returned array). */
export function getTags(ctx: EngineContext, holder: TagHolder): TagInstance[] {
  const s = ctx.state
  switch (holder.scope) {
    case 'game':
      return s.gameTags
    case 'character':
      return s.characters[holder.id]?.tags ?? []
    case 'node':
      return s.nodeTags[holder.id] ?? authoredTags(ctx, holder)
    case 'encounterEntry':
      return s.entryTags[holder.id] ?? authoredTags(ctx, holder)
    case 'pool':
      return s.poolTags[holder.id] ?? []
  }
}

/** Mutable runtime list for a holder (creating / copying as needed). Undefined if the holder doesn't exist. */
function writableTags(ctx: EngineContext, holder: TagHolder): TagInstance[] | undefined {
  const s = ctx.state
  switch (holder.scope) {
    case 'game':
      return s.gameTags
    case 'character':
      return s.characters[holder.id]?.tags
    case 'node':
      if (!ctx.idx.nodes.has(holder.id)) return undefined
      return (s.nodeTags[holder.id] ??= authoredTags(ctx, holder).map((t) => ({ ...t })))
    case 'encounterEntry':
      if (!ctx.idx.entries.has(holder.id)) return undefined
      return (s.entryTags[holder.id] ??= authoredTags(ctx, holder).map((t) => ({ ...t })))
    case 'pool':
      if (!ctx.idx.pools.has(holder.id)) return undefined
      return (s.poolTags[holder.id] ??= [])
  }
}

/** Value of a tag, or undefined if absent. A present tag without a value counts as 1. */
export function getTagValue(ctx: EngineContext, holder: TagHolder, tagId: string): number | undefined {
  const t = getTags(ctx, holder).find((x) => x.tagId === tagId)
  if (!t) return undefined
  return t.value ?? 1
}

export function hasTag(ctx: EngineContext, holder: TagHolder, tagId: string): boolean {
  return getTags(ctx, holder).some((x) => x.tagId === tagId)
}

/** Add or overwrite a tag. Returns false if the holder doesn't exist. */
export function setTag(ctx: EngineContext, holder: TagHolder, tagId: string, value?: number): boolean {
  const list = writableTags(ctx, holder)
  if (!list) return false
  const existing = list.find((x) => x.tagId === tagId)
  if (existing) {
    if (value === undefined) delete existing.value
    else existing.value = value
  } else {
    list.push(value === undefined ? { tagId } : { tagId, value })
  }
  return true
}

/** Remove a tag. Returns true if it was present. */
export function removeTag(ctx: EngineContext, holder: TagHolder, tagId: string): boolean {
  if (!hasTag(ctx, holder, tagId)) return false
  const list = writableTags(ctx, holder)
  if (!list) return false
  const i = list.findIndex((x) => x.tagId === tagId)
  if (i >= 0) list.splice(i, 1)
  return i >= 0
}

/** Inventory the character effectively uses: their own items (individual) or the shared pool (shared). */
export function inventoryOf(ctx: EngineContext, characterId: string): Record<string, number> {
  if (ctx.state.characters[characterId]?.enemy) return ctx.state.characters[characterId].items // enemies never share the party's bag
  if (ctx.idx.adventure.settings.inventoryMode === 'shared') return ctx.state.sharedItems
  return ctx.state.characters[characterId]?.items ?? {}
}

/** Base stat value (no item modifiers). */
export function baseStat(ctx: EngineContext, characterId: string, statId: string): number {
  const c = ctx.state.characters[characterId]
  if (!c) return 0
  return c.stats[statId] ?? ctx.idx.stats.get(statId)?.default ?? 0
}

/**
 * Effective stat = base + passive modifiers of held items (each item TYPE counts once, regardless of qty),
 * clamped to StatDef min/max.
 */
export function effectiveStat(ctx: EngineContext, characterId: string, statId: string): number {
  if (!ctx.state.characters[characterId]) return 0
  let v = baseStat(ctx, characterId, statId)
  const inv = inventoryOf(ctx, characterId)
  for (const [itemId, qty] of Object.entries(inv)) {
    if (qty <= 0) continue
    const item = ctx.idx.items.get(itemId)
    for (const m of item?.passiveModifiers ?? []) if (m.statId === statId) v += m.add
  }
  const def = ctx.idx.stats.get(statId)
  if (def?.min !== undefined) v = Math.max(def.min, v)
  if (def?.max !== undefined) v = Math.min(def.max, v)
  return Math.trunc(v)
}

/** Itemized passive modifiers on a stat (for UI tooltips). */
export function statModifiers(ctx: EngineContext, characterId: string, statId: string): { itemId: string; add: number }[] {
  const out: { itemId: string; add: number }[] = []
  for (const [itemId, qty] of Object.entries(inventoryOf(ctx, characterId))) {
    if (qty <= 0) continue
    for (const m of ctx.idx.items.get(itemId)?.passiveModifiers ?? []) if (m.statId === statId) out.push({ itemId, add: m.add })
  }
  return out
}

export function hp(ctx: EngineContext, characterId: string): { current: number; max: number } | undefined {
  return ctx.state.characters[characterId]?.hp
}

/** Clamp to [0, max]. Integers only. Returns the actual delta applied (0 if the character has no HP). */
export function changeHp(ctx: EngineContext, characterId: string, delta: number): number {
  const h = ctx.state.characters[characterId]?.hp
  if (!h) return 0
  const before = h.current
  h.current = Math.max(0, Math.min(h.max, Math.trunc(before + delta)))
  return h.current - before
}

/** Add (qty>0) or remove (qty<0) items; never below 0; deletes keys that reach 0. Returns actual delta. */
export function changeItem(ctx: EngineContext, characterId: string, itemId: string, qty: number): number {
  const shared = ctx.idx.adventure.settings.inventoryMode === 'shared'
  const inv = shared ? ctx.state.sharedItems : ctx.state.characters[characterId]?.items
  if (!inv) return 0
  const before = inv[itemId] ?? 0
  const after = Math.max(0, before + Math.trunc(qty))
  if (after === 0) delete inv[itemId]
  else inv[itemId] = after
  return after - before
}

export function isDead(ctx: EngineContext, characterId: string): boolean {
  return hasTag(ctx, { scope: 'character', id: characterId }, SYSTEM_TAGS.dead)
}

export function isGhost(ctx: EngineContext, characterId: string): boolean {
  return hasTag(ctx, { scope: 'character', id: characterId }, SYSTEM_TAGS.ghost)
}

export function groupOf(ctx: EngineContext, characterId: string) {
  return ctx.state.groups.find((g) => g.characterIds.includes(characterId))
}

export function activeGroup(ctx: EngineContext) {
  const g = ctx.state.groups.find((x) => x.id === ctx.state.activeGroupId)
  if (!g) throw new Error('active group missing')
  return g
}

/** Characters in party order (joinOrder). */
export function partyOrder(ctx: EngineContext): string[] {
  return Object.values(ctx.state.characters)
    .filter((c) => !c.enemy)
    .sort((a, b) => a.joinOrder - b.joinOrder)
    .map((c) => c.id)
}

/** Party members, then enemies in the current fight (for triggers and decay). */
export function combatantOrder(ctx: EngineContext): string[] {
  return [...partyOrder(ctx), ...(ctx.state.combat?.enemyIds ?? []).filter((id) => ctx.state.characters[id])]
}

/** Sort ids by party order. */
export function sortByParty(ctx: EngineContext, ids: string[]): string[] {
  const order = new Map(partyOrder(ctx).map((id, i) => [id, i]))
  return [...ids].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0))
}

/** Living = not dead. Ghosts count as dead here. */
export function livingMembers(ctx: EngineContext, groupId: string): string[] {
  const g = ctx.state.groups.find((x) => x.id === groupId)
  if (!g) return []
  return sortByParty(ctx, g.characterIds.filter((id) => !isDead(ctx, id)))
}

export function characterName(ctx: EngineContext, id: string): string {
  return ctx.state.characters[id]?.name ?? id
}

/** Wallet the character effectively uses: their own (individual) or the shared purse (shared). */
export function moneyOf(ctx: EngineContext, characterId: string): Record<string, number> {
  if (ctx.idx.adventure.settings.inventoryMode === 'shared') return (ctx.state.sharedMoney ??= {})
  const c = ctx.state.characters[characterId]
  if (!c) return {}
  return (c.money ??= {})
}

/** Add/remove money; never below 0. Returns the actual delta. */
export function changeMoney(ctx: EngineContext, characterId: string, currencyId: string, delta: number): number {
  if (!ctx.state.characters[characterId] && ctx.idx.adventure.settings.inventoryMode !== 'shared') return 0
  const w = moneyOf(ctx, characterId)
  const before = w[currencyId] ?? 0
  const after = Math.max(0, before + Math.trunc(delta))
  w[currencyId] = after
  return after - before
}

export function currencyLabel(ctx: EngineContext, currencyId: string, amount: number): string {
  const c = ctx.idx.adventure.currencies?.find((x) => x.id === currencyId)
  return c?.symbol ? `${amount}${c.symbol}` : `${amount} ${c?.name ?? currencyId}`
}

/** Number of items (qty-weighted) carrying an item tag in a character's effective inventory. */
export function taggedItemCount(ctx: EngineContext, characterId: string, tagId: string): number {
  let n = 0
  for (const [itemId, qty] of Object.entries(inventoryOf(ctx, characterId))) {
    if (qty > 0 && ctx.idx.items.get(itemId)?.tags.some((t) => t.tagId === tagId)) n += qty
  }
  return n
}

/** Sum over characters, counting the shared inventory only once. */
export function taggedItemTotal(ctx: EngineContext, characterIds: string[], tagId: string): number {
  if (ctx.idx.adventure.settings.inventoryMode === 'shared') return characterIds.length ? taggedItemCount(ctx, characterIds[0], tagId) : 0
  return characterIds.reduce((a, id) => a + taggedItemCount(ctx, id, tagId), 0)
}

/** Discovered lore count, optionally one category (case-insensitive). */
export function loreCount(ctx: EngineContext, category?: string): number {
  const found = ctx.state.discoveredLore ?? []
  if (!category) return found.length
  const want = category.toLowerCase()
  return found.filter((id) => ctx.idx.adventure.lore?.find((l) => l.id === id)?.category?.toLowerCase() === want).length
}
