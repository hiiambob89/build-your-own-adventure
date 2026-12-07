/**
 * The effect interpreter: an EXPLICIT STACK MACHINE over state.execStack.
 * Tickets E-11 (core + basic effects), E-15 (if/random/roll/bind), E-17 (pause/resume),
 * E-19 (gotoNode/endGame/triggerEncounter), E-20 (reactions hook).
 *
 * WHY A STACK MACHINE (do not replace with recursion):
 * a `choose` target must pause execution mid-chain, wait for a human (possibly over the
 * network in Mode 2), and resume exactly where it stopped, possibly after a page reload.
 * Recursion can't be serialized; frames in state.execStack can.
 */
import type { Effect, ExecFrame } from '../schema'
import { notImplemented, type EngineContext } from './context'

/** Push a new chain to run. Does not run it. */
export function pushEffects(ctx: EngineContext, effects: Effect[], frame: Omit<ExecFrame, 'effects' | 'index'>): void {
  if (effects.length === 0) return
  ctx.state.execStack.push({ effects, index: 0, ...frame })
}

export type RunResult = 'done' | 'paused'

/**
 * Run until the stack is empty or a pause happens.
 *
 * OUTLINE (E-11)
 * loop:
 *   frame = top of stack; if none → return 'done'
 *   if frame.index >= frame.effects.length → pop; continue
 *   effect = frame.effects[frame.index]
 *   result = executeEffect(ctx, effect, frame)
 *     - 'next'   → frame.index++ (the frame may have changed, re-read top)
 *     - 'pushed' → frame.index++ BEFORE pushing the child frame (so resume continues after the block)
 *                  (executeEffect does the increment+push itself for if/random/roll)
 *     - 'pause'  → set state.pendingInput + status 'awaitingInput'; return 'paused' (index NOT advanced,
 *                  so the same effect re-runs on resume using the provided ids)
 *   safety: hard cap of 10_000 steps per call → log warning + clear stack (prevents infinite loops from bad logic)
 * After 'done': the CALLER runs post-effect checks (death.ts) and applies state.pendingGoto.
 */
export function runStack(_ctx: EngineContext): RunResult {
  return notImplemented('E-11')
}

/**
 * Execute one effect.
 *
 * OUTLINE
 * Character effects (damage/heal/revive/modifyStat/setStat/giveItem/removeItem/addTag/removeTag/modifyTag on characters):
 *   1. resolveTarget(purpose 'effect', statHint for stat effects). needsInput → return 'pause' (E-17).
 *      If frame.answer is set (provideInput), use those ids for the `choose` target and delete frame.answer.
 *   2. Targeted reactions filter the list (E-20) — only when the target was a select/choose (category 'targeted').
 *   3. If effect.as → frame.bindings[as] = final ids.
 *   4. For each target id: amount = evalAmount(..., targetId); run beforeEffect reactions (may block / change amount /
 *      redirect); apply; log 'effect' ("Mira takes 4 damage (10 → 6)"); run afterEffect reactions.
 *   5. Zero targets → log 'effect' "<summary>: no valid targets" and continue.
 * removeItem with several candidates and no select: take from the FIRST holder (group order) that has the item;
 *   in shared-inventory mode just remove from sharedItems once.
 * transferItem: from/to must each resolve to exactly one character (take the first); individual inventory only;
 *   in shared mode log "no effect (shared inventory)".
 * revive: target dead chars too; remove 'dead' and 'ghost', clear deathSeq, set hp = max(1, evalAmount(hp)).
 * Tag effects on holders (game/node/entry/pool): setTag/removeTag/modifyTag on each holder.
 * modifyTag: value = (getTagValue ?? 0) + amount.
 * message → log kind 'message' (player UI shows these as narration).
 * bind → resolve + bind only.
 * if → frame.index++; push { effects: cond ? then : (else ?? []), index 0, bindings: SAME object (shared), context }
 * random → pickWeighted; push chosen option's effects.  roll → rollChance; push success or failure.
 * gotoNode → state.pendingGoto = { nodeId, group } (applied by caller after the stack empties; last wins).
 * triggerEncounter → encounters.insertEncounter(...) (E-18).
 * endGame → state.status='ended', endingNodeId; clear remaining stack after this effect.
 * Categories: effect.categories ∪ built-ins (damage→'damage', heal→'heal', revive→'revive', removeItem→'itemLoss',
 *   giveItem→'itemGain', addTag→'tagAdd', removeTag→'tagRemove', modifyStat/setStat→'statChange').
 * Bindings are shared by reference across nested frames of the same chain (an `as` inside an `if` is visible after it).
 */
export function executeEffect(_ctx: EngineContext, _effect: Effect, _frame: ExecFrame): 'next' | 'pushed' | 'pause' {
  return notImplemented('E-11')
}

/** One-line human summary of an effect for logs, canvas badges and the wizard tree. Ticket ED-13. */
export function summarizeEffect(_effect: Effect, _names: (kind: string, id: string) => string): string {
  return notImplemented('ED-13')
}
