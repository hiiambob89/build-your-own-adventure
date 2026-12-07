/**
 * THE reducer. Every change to a run goes through here. Ticket E-13 (skeleton), E-17, E-21, E-22.
 *
 *   applyAction(adventure, state, action, actor?) → new state (input never mutated)
 *
 * Contract:
 * - Pure given (adventure, state, action): all randomness comes from state.rng.
 * - Never throws for user/player mistakes: log a 'system' entry and return the state (with that log entry).
 * - Throws EngineError only for corrupted state (e.g. active group missing).
 * - No React/DOM imports anywhere in src/engine (it must run in Node for the LAN server).
 */
import type { Action, Adventure, RunState } from '../schema'
import { DM_ACTIONS } from '../schema'
import { indexAdventure, log, type EngineContext } from './context'
import { createRng } from './rng'

/**
 * OUTLINE
 * 1. draft = structuredClone(state); rng = createRng(draft.rng.state); ctx = { idx, state: draft, rng, actor, actionType }.
 * 2. if status is 'ended' | 'gameOver' and action isn't DM → log system "The adventure is over" → return.
 *    if status 'awaitingInput' and action isn't provideInput or a DM action → log system "Waiting for: <prompt>" → return.
 * 3. canPerform(draft, actor, action) (permissions.ts) else log + return.
 * 4. switch(action.type):
 *    setActingCharacter → party.setActingCharacter
 *    takeChoice        → choices.takeChoice (pushes a chain)
 *    useItem           → party.useItem (pushes a chain)
 *    transferItem      → party.transferItemAction
 *    splitParty / switchGroup → party.*
 *    provideInput      → validate resumeToken === pendingInput.resumeToken and ids ⊆ candidates and count ok;
 *                        set top frame's `answer = ids`; clear pendingInput; status 'playing'.
 *                        executeEffect consumes frame.answer (then deletes it) when re-running the paused effect.
 *    resolveCombatManually → treat as takeChoice of activeEncounter node's choice[outcomeIndex] with current actors
 *    dmForceRoll       → draft.pendingOverride = action.override; log 'override'
 *    dmJump            → enterNode(groupId, nodeId, runOnEnter); log 'override'
 *    dmEditState       → apply patch fields; log 'override' with a short diff summary
 *    dmSetMode         → draft.mode
 * 5. Drive to rest: loop { r = runStack(ctx); if r==='paused' break; afterSettle(ctx); if execStack empty && no pendingGoto break } (cap 20).
 * 6. draft.rng.state = rng.getState(); return draft.
 */
export function applyAction(
  adventure: Adventure,
  state: RunState,
  action: Action,
  actor: 'player' | 'dm' | string = 'player',
): RunState {
  const draft = structuredClone(state)
  const ctx: EngineContext = {
    idx: indexAdventure(adventure),
    state: draft,
    rng: createRng(draft.rng.state),
    actor,
    actionType: action.type,
  }
  if (DM_ACTIONS.has(action.type) && draft.mode !== 'dm') {
    log(ctx, { kind: 'system', message: 'That action needs DM mode.' })
    return draft
  }
  // TODO(E-13): implement the outline above.
  log(ctx, { kind: 'system', message: `Action ${action.type} is not implemented yet (ticket E-13).` })
  draft.rng.state = ctx.rng.getState()
  return draft
}
