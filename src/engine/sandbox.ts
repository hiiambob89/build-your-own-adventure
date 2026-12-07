/**
 * "Test this block": run some effects against a fresh throwaway run (seeded) and report what happened.
 * Used by the editor; nothing is saved. Player-choice prompts are auto-answered with the first candidates.
 */
import type { Adventure, Effect, LogEntry, RunState } from '../schema'
import { applyAction, runToRest } from './applyAction'
import { indexAdventure, type EngineContext } from './context'
import { createRun } from './createRun'
import { createRng } from './rng'

export interface SandboxResult {
  log: LogEntry[]
  before: RunState
  after: RunState
}

export function testEffects(adventure: Adventure, effects: Effect[], opts: { seed?: number; nodeId?: string; selfId?: string } = {}): SandboxResult {
  const before = createRun(adventure, { seed: opts.seed ?? 1, mode: 'dm', startNodeId: opts.nodeId })
  const state = structuredClone(before)
  const startSeq = state.seq
  const ctx: EngineContext = { idx: indexAdventure(adventure), state, rng: createRng(state.rng.state), actor: 'dm', actionType: 'test' }
  state.execStack.push({ effects, index: 0, bindings: {}, context: { reactionDepth: 0, label: 'Test', selfId: opts.selfId ?? state.currentActorIds[0], sourceIds: state.currentActorIds } })
  runToRest(ctx)
  state.rng.state = ctx.rng.getState()
  let after: RunState = state
  for (let i = 0; i < 10 && after.status === 'awaitingInput' && after.pendingInput; i++) {
    const p = after.pendingInput
    const n = typeof p.count === 'number' ? p.count : p.count.min
    after = applyAction(adventure, after, { type: 'provideInput', resumeToken: p.resumeToken, characterIds: p.candidates.slice(0, Math.max(1, n)) }, 'dm')
  }
  return { log: after.log.filter((l) => l.seq >= startSeq), before, after }
}
