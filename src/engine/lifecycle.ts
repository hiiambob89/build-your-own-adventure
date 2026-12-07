/**
 * Node entry, death/ghost checks, party wipe, group merge, ending detection.
 * Tickets E-12 (death), E-13 (enterNode), E-21 (merge).
 */
import { notImplemented, type EngineContext } from './context'

/**
 * Move a group to a node and run its onEnter.
 * OUTLINE
 * 1. group.nodeId = nodeId; log 'move' "<group label> → <node title>".
 * 2. If runOnEnter: pushEffects(node.onEnter) with context label "Enter: <title>".
 *    enterNode NEVER calls runStack itself — it is called from inside the interpreter (__enterNode), and the
 *    running loop picks the new frame up. Callers outside the interpreter (createRun, dmJump) call runStack after.
 * Ending nodes: if node.type === 'ending' → mark the group finished (it stays there). When EVERY group is on an
 * ending node → status 'ended', endingNodeId = active group's node.
 * Encounter-entry nodes with resolution 'combat': log the COMBAT_STUB_MESSAGE.
 */
export function enterNode(_ctx: EngineContext, _groupId: string, _nodeId: string, _runOnEnter = true): void {
  return notImplemented('E-13')
}

/**
 * Run by applyAction after runStack returns 'done' (stack empty). Steps 2–3 may push new effects
 * (onEnter of the game-over / goto node): if so, applyAction runs the stack again and calls afterSettle
 * again, until nothing new happens (cap 20 loops → warning).
 * 1. Death (E-12): if healthEnabled && deathAtZeroHealth: every character with hp.current <= 0 and no 'dead' →
 *    add 'dead', deathSeq = state.seq++, plus 'ghost' if ghostsEnabled. Log "<name> has died".
 * 2. Wipe: if there is ≥1 character and all are dead (ghosts count as dead) → gameOverNodeId ? move active group
 *    there (enterNode, runOnEnter true) : status 'gameOver'. Log.
 * 3. pendingGoto: apply (group 'all' → every group) via enterNode; clear it first.
 * 4. Merge (E-21): groups with same nodeId AND equal returnStack → merge into the lower id (concat members in
 *    party order). Fix activeGroupId if it was removed. Log "Groups reunited".
 * 5. If the acting character is dead and not a ghost → set currentActorIds to [first living member] or [].
 */
export function afterSettle(_ctx: EngineContext): void {
  notImplemented('E-12')
}
