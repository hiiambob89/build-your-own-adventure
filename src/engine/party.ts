/**
 * Party management actions. Ticket E-21.
 */
import { notImplemented, type EngineContext } from './context'

/** Must be a living (or ghost) member of the active group. Sets currentActorIds = [id]. */
export function setActingCharacter(_ctx: EngineContext, _characterId: string): void {
  notImplemented('E-21')
}

/**
 * Valid only if settings.partyMode === 'allowSplit' and the current node has 'allow-split' (authored or runtime),
 * and characterIds is a non-empty strict subset of the active group.
 * New group id = 'g' + (max existing numeric suffix + 1); same nodeId; COPY of returnStack. New group becomes active.
 */
export function splitParty(_ctx: EngineContext, _characterIds: string[]): void {
  notImplemented('E-21')
}

/** Change active group. Skip groups whose members are all dead and none are ghosts (log + no-op). Reset actor. */
export function switchGroup(_ctx: EngineContext, _groupId: string): void {
  notImplemented('E-21')
}

/** Individual inventory only; both characters in the same group; both alive (ghosts can't hand over items). */
export function transferItemAction(_ctx: EngineContext, _from: string, _to: string, _itemId: string, _qty: number): void {
  notImplemented('E-21')
}

/** Run ItemDef.onUse with self = user; if consumable remove 1 after the chain completes (append removeItem effect). */
export function useItem(_ctx: EngineContext, _characterId: string, _itemId: string): void {
  notImplemented('E-21')
}
