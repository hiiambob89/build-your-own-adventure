/**
 * Reactions: items, tags and classes that block, change, redirect or respond to effects. Ticket E-20.
 */
import type { Effect, Reaction } from '../schema'
import { notImplemented, type EngineContext } from './context'

export interface ReactionSource {
  reaction: Reaction
  ownerId: string // character who owns it
  origin: { kind: 'item'; itemId: string } | { kind: 'tag'; tagId: string } | { kind: 'class'; classId: string }
}

/**
 * All reactions a character currently has, sorted by priority (asc), then item → tag → class, then definition order.
 * Items: from inventoryOf(character) (shared inventory → every character has the shared items' reactions).
 * Tags: TagDef.reactions for tags the character has. Class: ClassDef.reactions.
 */
export function reactionsFor(_ctx: EngineContext, _characterId: string): ReactionSource[] {
  return notImplemented('E-20')
}

/** Does a reaction's `match` cover this effect? (categories intersect OR effectTypes include the type; empty match = never) */
export function matches(_reaction: Reaction, _effect: Effect, _categories: string[]): boolean {
  return notImplemented('E-20')
}

/**
 * on:'targeted' — called after a select/choose picks candidates. For each picked candidate, if a matching
 * 'block' reaction fires (when + chance pass), drop them and pull the NEXT candidate from the remaining ordered
 * pool so the count is still met if possible. Other `do` types on 'targeted' are ignored (validation warns).
 */
export function applyTargetedReactions(_ctx: EngineContext, _effect: Effect, _picked: string[], _remaining: string[]): string[] {
  return notImplemented('E-20')
}

export type BeforeResult =
  | { type: 'proceed'; amount?: number }
  | { type: 'blocked' }
  | { type: 'redirected'; toIds: string[] }

/**
 * on:'beforeEffect' for one target. Run every matching reaction in order:
 *   block → stop, return blocked. modifyAmount → amount = amount*multiply + add (or formula with `amount` var), floor.
 *   redirect → resolve target with self = owner; return redirected (the caller applies the effect to those ids
 *     WITHOUT running targeted reactions again). effects → push those effects (self = owner, effectSource = initiators).
 * consume: decrement the item / remove the tag that owns the reaction after it fires.
 * Depth: frame.context.reactionDepth + 1; if > settings.reactionDepthLimit → skip reactions + log warning.
 * Log each firing as kind 'reaction': "<owner>'s <name> blocked <effect summary>".
 */
export function applyBeforeReactions(
  _ctx: EngineContext,
  _effect: Effect,
  _categories: string[],
  _targetId: string,
  _amount: number | undefined,
  _depth: number,
): BeforeResult {
  return notImplemented('E-20')
}

/** on:'afterEffect': only `effects` and `modifyAmount` (ignored) make sense; push effects for each match. */
export function applyAfterReactions(_ctx: EngineContext, _effect: Effect, _categories: string[], _targetId: string, _depth: number): void {
  notImplemented('E-20')
}
