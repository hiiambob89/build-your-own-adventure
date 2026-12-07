/**
 * Target resolution. Tickets E-05 (shorthands, character, ref, world targets),
 * E-16 (select), E-17 (choose → pause).
 */
import type { Condition, Target } from '../schema'
import { notImplemented, type EngineContext } from './context'
import type { TagHolder } from './state'

/** Per-evaluation scope: bindings from `as`, and who `self` / `effectSource` are. */
export interface Scope {
  bindings: Record<string, string[]>
  selfId?: string
  sourceIds?: string[]
}

export type Resolved =
  | { kind: 'characters'; ids: string[] } // possibly empty → effect skipped (logged), never an error
  | { kind: 'holders'; holders: TagHolder[] } // game / node / entry / pool (tag effects only)
  | { kind: 'needsInput'; prompt: string; candidates: string[]; count: number | { min: number; max: number }; by: 'actingPlayer' | 'dm' | 'dmOrPlayer' }

/**
 * Purpose of the resolution changes shorthand meaning:
 * - 'condition': anyInGroup/allInGroup return ALL living group members and the CALLER applies any/all quantifier
 * - 'effect': anyInGroup/allInGroup → all living members; bestInGroup → member with max `statHint` (else actingCharacter)
 */
export interface ResolveOptions {
  purpose: 'condition' | 'effect'
  statHint?: string
}

/**
 * OUTLINE (E-05)
 * - 'actingCharacter' → [state.currentActorIds[0]] if any
 * - 'actors' → state.currentActorIds
 * - 'initiator' / 'initiators' → activeEncounter.initiatorIds[0] / all; outside an encounter fall back to actor(s)
 * - 'self' → [scope.selfId]; 'effectSource' → scope.sourceIds
 * - 'anyInGroup'/'allInGroup' → living members of the active group
 * - 'bestInGroup' → living member with highest effectiveStat(statHint); ties → group order
 * - 'game' → holders [{scope:'game'}]; 'currentNode' → [{scope:'node', id: activeGroup.nodeId}]
 * - {type:'character'} → [id] if the character exists
 * - {type:'ref'} → scope.bindings[name] ?? [] (unknown ref → log warning, [])
 * - {type:'node'|'encounterEntry'|'pool'} → holders
 * - {type:'select'} → selectCharacters (E-16)
 * - {type:'choose'} → candidates = pool filtered (same rules as select's filter/includeDead);
 *     0 candidates → characters [] ; exactly `count` candidates and count fixed → auto-pick all (no pause);
 *     else → needsInput (E-17). The interpreter turns needsInput into a pause.
 * Dead characters are excluded from every character result unless the target is a select/choose with
 * includeDead, or a {type:'character'}/{type:'ref'} (explicit), or the effect is 'revive'.
 */
export function resolveTarget(_ctx: EngineContext, _target: Target, _scope: Scope, _opts: ResolveOptions): Resolved {
  return notImplemented('E-05')
}

/**
 * OUTLINE (E-16)
 * 1. candidates by `from`: group = active group members; party = all characters (joinOrder order);
 *    encounter = activeEncounter's group members (else active group).
 * 2. drop dead unless includeDead. Apply `filter` per candidate with scope.selfId = candidate.
 * 3. order/pick:
 *    all → all; first → party order; random → rng.shuffle then take count;
 *    best/worst → sort by `by` desc/asc (ties: party order); firstDied/lastDied → only those with deathSeq, asc/desc;
 *    firstJoined → joinOrder asc; lastActed → [state.lastActorId] if a candidate, then party order.
 * 4. count: number → take N; Range → rng.int(min,max) then take N. Default 1 (except 'all').
 * Reactions with on:'targeted' are applied by the CALLER (interpreter) after selection — see reactions.ts.
 */
export function selectCharacters(
  _ctx: EngineContext,
  _target: Extract<Target, { type: 'select' }>,
  _scope: Scope,
): string[] {
  return notImplemented('E-16')
}

/** Characters passing a filter condition as `self`. Shared by select/choose/actorFilter. */
export function filterCandidates(_ctx: EngineContext, _ids: string[], _filter: Condition | undefined, _scope: Scope): string[] {
  return notImplemented('E-16')
}
