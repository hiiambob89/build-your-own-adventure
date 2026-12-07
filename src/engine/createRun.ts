/**
 * Build the initial RunState for an adventure. Ticket E-04.
 */
import type { Adventure, CreateRunOptions, RunState } from '../schema'
import { notImplemented } from './context'

/**
 * OUTLINE
 * 1. seed = options.seed ?? (Date.now() >>> 0). rng = { seed, state: seed }.
 * 2. For each CharacterDef (in array order → joinOrder 0..n-1):
 *    stats: for every StatDef: char.stats[id] ?? class.baseStats[id] ?? statDef.default
 *    hp (only if settings.healthEnabled): max = char.maxHp ?? class.baseMaxHp ?? settings.defaultMaxHp; current = max
 *    tags: class.startingTags then char.tags (char wins on same tagId)
 *    items: if inventoryMode 'individual' → class.startingItems + char.items summed into characters[id].items
 *           if 'shared' → summed into sharedItems instead; characters[id].items = {}
 * 3. One group { id: 'g1', characterIds: all characters, nodeId: options.startNodeId ?? start node id, returnStack: [] }
 *    activeGroupId 'g1'; currentActorIds = [first character] (or [] if no characters — plain CYOA with no party is valid!)
 * 4. Apply options.stateOverrides (shallow merge per key) — used by "play from here".
 * 5. adventureHash = hashAdventure(adventure) (see hash.ts).
 * 6. status 'playing', empty log, seq 0, execStack [], usedUniqueEncounters [], nodeTags/entryTags/poolTags {}.
 * 7. Run the start node's onEnter effects through the interpreter (same as entering any node) and log
 *    "Started <title>". If startNodeId was given, also log a system entry "Test run from <node title>".
 *
 * A run with ZERO characters must work: choices are then taken with no actors, conditions on
 * actingCharacter evaluate false, and character-targeted effects do nothing (logged as skipped).
 */
export function createRun(_adventure: Adventure, _options: CreateRunOptions = {}): RunState {
  return notImplemented('E-04')
}
