/**
 * Single place for "may this actor do this action". Ticket E-22.
 * v1 (single device): everything is allowed except DM actions outside DM mode.
 * Mode 2 (server): extend with room roles and character ownership — keep the signature.
 */
import type { Action, RunState } from '../schema'
import { DM_ACTIONS } from '../schema'

export interface ActorInfo {
  id: 'player' | 'dm' | string
  isDm: boolean
  controlledCharacterIds?: string[] // Mode 2: characters this player claimed; undefined = all
}

export function canPerform(state: RunState, actor: ActorInfo, action: Action): { ok: true } | { ok: false; reason: string } {
  if (DM_ACTIONS.has(action.type) && !(actor.isDm && state.mode === 'dm')) {
    return { ok: false, reason: 'Only the DM can do that.' }
  }
  // TODO(E-22 / M-03): character ownership checks for takeChoice actorIds, useItem, transferItem, provideInput `by`.
  return { ok: true }
}
