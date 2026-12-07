/**
 * What the player sees at a node, and taking a choice. Tickets E-13, E-14, E-21.
 */
import type { Choice } from '../schema'
import { notImplemented, type EngineContext } from './context'

export interface ChoiceView {
  choice: Choice
  enabled: boolean
  lockedReason?: string // choice.lockedText ?? describeCondition(enabledIf)
  odds?: { chance: number; breakdown: { label: string; add: number }[] } // only for check resolutions when shown
  allowedActorIds: string[] // living members passing actorFilter (+ ghosts if ghostAllowed)
}

/**
 * OUTLINE
 * - Choices of the active group's node, in order, where visibleIf passes (scope: actors = current actors).
 * - enabled = enabledIf passes AND allowedActorIds non-empty (when the party has characters).
 * - odds shown if (choice.showOdds ?? settings.defaultShowOdds) === 'shown' OR state.mode === 'dm'.
 * Pure read: run against a structuredClone'd context or ensure no rng is consumed (computeChance doesn't roll).
 */
export function availableChoices(_ctx: EngineContext): ChoiceView[] {
  return notImplemented('E-13')
}

/**
 * takeChoice OUTLINE (called from applyAction)
 * 1. Find the choice on the active group's current node; missing → log system + return.
 * 2. Actors: action.actorIds ?? [actingCharacter]. Validate against takenBy:
 *    'one' → exactly 1; 'group' → all living members (auto-fill if not given); 'some' → ≥1; {min,max} → range.
 *    Each actor must be allowed (actorFilter, alive or ghost+ghostAllowed). DM mode may bypass → log 'override'.
 *    Invalid → log system "…" and return unchanged (no throw).
 * 3. state.currentActorIds = actors; lastActorId = actors[0].
 * 4. Check visibleIf/enabledIf (DM may bypass → 'override').
 * 5. Push ONE chain: [...choice.effects, { type: '__resolveChoice', choiceId }] (label "Choice: <label>") and runStack.
 *    Because the rest of takeChoice is itself an effect, pausing anywhere resumes correctly.
 * 6. __resolveChoice (handled in executeEffect): encounterRoll? → rollChance; on hit: compute normal target (do the resolution roll now and push
 *    outcome effects), insertEncounter(pool, target). Else resolution:
 *    goto → target; check → rollChance → success/failure outcome; weighted → pickWeighted.
 *    Outcome: log outcome.text as 'message' if present; push outcome.effects then { type: '__enterNode', target }.
 * 7. __enterNode: target === '$return' → popReturn. enterNode(active group, target).
 */
export function takeChoice(_ctx: EngineContext, _choiceId: string, _actorIds?: string[]): void {
  notImplemented('E-13')
}
