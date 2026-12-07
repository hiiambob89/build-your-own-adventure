/**
 * Random encounter insertion and the return stack. Ticket E-18.
 */
import type { NodeRef } from '../schema'
import { notImplemented, type EngineContext } from './context'

/**
 * OUTLINE
 * 1. Candidates = pool entries where eligibleIf passes (scope: actors) and not (unique && used).
 *    Override { type:'encounterEntry', entryId } (from pendingOverride) wins if that entry exists in the pool.
 * 2. None eligible → log system "No eligible encounter in <pool>" and return false (caller continues normally).
 * 3. Pick by pickWeighted over entry weight + modifiers.
 * 4. Enemy counts: for each EnemyGroup: count (number | rng range) + Σ countModifiers where `when` passes; floor 0.
 * 5. state.activeEncounter = { groupId, poolId, entryId, initiatorIds: currentActorIds, enemies }.
 *    Mark unique as used. Push `returnTo` onto the active group's returnStack.
 * 6. Move the group to entry.node.id via enterNode (onEnter runs). Log 'move' "Encounter: <entry name>".
 * Returns true if an encounter was inserted.
 * Nested encounters: before replacing activeEncounter, push the current one onto state.encounterStack;
 * popReturn restores it (or clears activeEncounter when the stack is empty).
 */
export function insertEncounter(_ctx: EngineContext, _poolId: string, _returnTo: NodeRef, _forceEntryId?: string): boolean {
  return notImplemented('E-18')
}

/**
 * '$return' handling: pop the active group's returnStack; empty → log warning, stay put, return undefined.
 * Clears/restores activeEncounter as described above.
 */
export function popReturn(_ctx: EngineContext): string | undefined {
  return notImplemented('E-18')
}

/** Combat stub: entries with resolution 'combat' show "Combat not implemented — pick the outcome" and wait for
 * the 'resolveCombatManually' action, which takes the encounter node's choice at outcomeIndex. */
export const COMBAT_STUB_MESSAGE = 'Combat is not implemented yet. Choose how the fight turns out.'
