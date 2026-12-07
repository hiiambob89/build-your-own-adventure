/**
 * Low-level state helpers: tags on any scope, effective stats, HP, inventory.
 * Ticket E-03. Pure helpers over the draft state; no logging here.
 */
import type { TagInstance } from '../schema'
import { notImplemented, type EngineContext } from './context'

/** Where a tag lives. 'character' etc. carry the owning id. */
export type TagHolder =
  | { scope: 'game' }
  | { scope: 'character'; id: string }
  | { scope: 'node'; id: string } // runtime node tags (state.nodeTags) MERGED with the authored node.tags for reads
  | { scope: 'encounterEntry'; id: string }
  | { scope: 'pool'; id: string }

/**
 * Read tags for a holder.
 * - node: authored StoryNode.tags + state.nodeTags[id] (runtime wins on the same tagId)
 * - encounterEntry: authored entry.tags + state.entryTags[id]
 * - pool: state.poolTags[id]
 * - character: state.characters[id].tags (+ tags granted by held items' ItemDef.tags? NO, item tags describe the item, not the holder)
 */
export function getTags(_ctx: EngineContext, _holder: TagHolder): TagInstance[] {
  return notImplemented('E-03')
}

/** Value of a tag, or undefined if absent. A present tag without value → 1 (so `hasTag` and formulas agree). */
export function getTagValue(_ctx: EngineContext, _holder: TagHolder, _tagId: string): number | undefined {
  return notImplemented('E-03')
}

/** Add or overwrite a tag. Writes to runtime storage only (never mutates the adventure). */
export function setTag(_ctx: EngineContext, _holder: TagHolder, _tagId: string, _value?: number): void {
  notImplemented('E-03')
}

/**
 * Remove a tag. For node/entry holders, an AUTHORED tag can't be deleted from the adventure,
 * so store a tombstone: { tagId, value: NaN } in runtime storage, and treat NaN as "absent" in getTags.
 */
export function removeTag(_ctx: EngineContext, _holder: TagHolder, _tagId: string): void {
  notImplemented('E-03')
}

/**
 * Effective stat = base stat (state.characters[id].stats[statId] ?? StatDef.default ?? 0)
 *   + Σ passiveModifiers of items the character holds
 *     (individual inventory: their items; shared inventory: state.sharedItems, applies to EVERY character)
 * then clamped to StatDef.min/max.
 */
export function effectiveStat(_ctx: EngineContext, _characterId: string, _statId: string): number {
  return notImplemented('E-03')
}

export function hp(_ctx: EngineContext, _characterId: string): { current: number; max: number } | undefined {
  return notImplemented('E-03')
}

/** Clamp to [0, max]. Integers only (Math.floor). Returns the actual delta applied. */
export function changeHp(_ctx: EngineContext, _characterId: string, _delta: number): number {
  return notImplemented('E-03')
}

/** Inventory the character effectively uses: their own items (individual) or state.sharedItems (shared). */
export function inventoryOf(_ctx: EngineContext, _characterId: string): Record<string, number> {
  return notImplemented('E-03')
}

/** Add (qty>0) or remove (qty<0) items; never below 0; deletes keys that reach 0. Returns actual delta. */
export function changeItem(_ctx: EngineContext, _characterId: string, _itemId: string, _qty: number): number {
  return notImplemented('E-03')
}

export function isDead(_ctx: EngineContext, _characterId: string): boolean {
  return notImplemented('E-03')
}

export function isGhost(_ctx: EngineContext, _characterId: string): boolean {
  return notImplemented('E-03')
}

/** Living = not dead. Ghosts count as dead here. */
export function livingMembers(_ctx: EngineContext, _groupId: string): string[] {
  return notImplemented('E-03')
}

export function activeGroup(ctx: EngineContext) {
  const g = ctx.state.groups.find((x) => x.id === ctx.state.activeGroupId)
  if (!g) throw new Error('active group missing')
  return g
}
