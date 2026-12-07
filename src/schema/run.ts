/** Run state (a game in progress) = the body of a save file. Must stay plain JSON. */
import { z } from 'zod'
import { Id, NodeRef, Range, TagInstance } from './common'
import { EffectSchema } from './logic'

export const SAVE_SCHEMA_VERSION = 1

export const CharacterState = z.object({
  id: Id, // = CharacterDef.id
  name: z.string(),
  classId: z.string().optional(),
  stats: z.record(z.string(), z.number()), // BASE stats; effective = base + passive item modifiers (engine/stats.ts)
  hp: z.object({ current: z.number().int(), max: z.number().int() }).optional(),
  tags: z.array(TagInstance),
  items: z.record(z.string(), z.number().int()), // itemId -> qty; used when inventoryMode = 'individual'
  joinOrder: z.number().int(), // for pick 'firstJoined'
  deathSeq: z.number().int().optional(), // set when 'dead' is applied, cleared on revive; for firstDied/lastDied
})
export type CharacterState = z.infer<typeof CharacterState>

export const Group = z.object({
  id: Id,
  characterIds: z.array(Id),
  nodeId: Id,
  returnStack: z.array(NodeRef),
})
export type Group = z.infer<typeof Group>

export const ActiveEncounter = z.object({
  groupId: Id,
  poolId: z.string().optional(),
  entryId: Id,
  initiatorIds: z.array(Id),
  enemies: z.array(z.object({ enemyId: Id, count: z.number().int() })),
})
export type ActiveEncounter = z.infer<typeof ActiveEncounter>

export const PendingOverride = z.discriminatedUnion('type', [
  z.object({ type: z.literal('success') }),
  z.object({ type: z.literal('failure') }),
  z.object({ type: z.literal('outcome'), index: z.number().int() }),
  z.object({ type: z.literal('encounterEntry'), entryId: Id }),
  z.object({ type: z.literal('noEncounter') }),
])
export type PendingOverride = z.infer<typeof PendingOverride>

export const PendingInput = z.object({
  kind: z.literal('chooseTarget'),
  prompt: z.string(),
  candidates: z.array(Id),
  count: z.union([z.number().int(), Range]),
  by: z.enum(['actingPlayer', 'dm', 'dmOrPlayer']),
  resumeToken: z.string(),
})
export type PendingInput = z.infer<typeof PendingInput>

/**
 * One frame of the paused effect interpreter (see engine/interpreter.ts).
 * The interpreter is an explicit stack machine so execution can pause for
 * human input and the paused state stays serializable.
 */
export const ExecFrame = z.object({
  effects: z.array(EffectSchema),
  index: z.number().int(),
  bindings: z.record(z.string(), z.array(Id)),
  answer: z.array(Id).optional(), // human answer for the effect at `index` (set by provideInput, consumed on use)
  context: z.object({
    selfId: z.string().optional(),
    sourceIds: z.array(Id).optional(),
    reactionDepth: z.number().int(),
    label: z.string().optional(), // for the log, e.g. "Choice: Use the altar"
  }),
})
export type ExecFrame = z.infer<typeof ExecFrame>

export const LogEntry = z.object({
  seq: z.number().int(),
  actionType: z.string(),
  actor: z.string().optional(), // 'player' | 'dm' | playerId
  kind: z.enum(['roll', 'effect', 'move', 'override', 'reaction', 'message', 'system', 'warning']),
  message: z.string(),
  detail: z
    .object({
      chance: z.number().optional(),
      roll: z.number().optional(),
      breakdown: z.array(z.object({ label: z.string(), add: z.number() })).optional(),
      outcome: z.string().optional(),
      targets: z.array(z.string()).optional(),
    })
    .optional(),
})
export type LogEntry = z.infer<typeof LogEntry>

export const RunState = z.object({
  schemaVersion: z.literal(SAVE_SCHEMA_VERSION),
  kind: z.literal('save'),
  adventureId: Id,
  adventureHash: z.string(),
  mode: z.enum(['normal', 'dm']),
  rng: z.object({ seed: z.number().int(), state: z.number().int() }),
  seq: z.number().int(), // next log/death sequence number
  gameTags: z.array(TagInstance),
  nodeTags: z.record(z.string(), z.array(TagInstance)), // runtime tags added to nodes
  entryTags: z.record(z.string(), z.array(TagInstance)), // runtime tags on encounter entries
  poolTags: z.record(z.string(), z.array(TagInstance)), // runtime tags on pools
  characters: z.record(z.string(), CharacterState),
  sharedItems: z.record(z.string(), z.number().int()),
  groups: z.array(Group).min(1),
  activeGroupId: Id,
  currentActorIds: z.array(Id), // actors of the choice being resolved (or last resolved)
  lastActorId: z.string().optional(),
  activeEncounter: ActiveEncounter.optional(),
  encounterStack: z.array(ActiveEncounter), // outer encounters saved while a nested one runs
  usedUniqueEncounters: z.array(Id),
  pendingOverride: PendingOverride.optional(),
  pendingInput: PendingInput.optional(),
  execStack: z.array(ExecFrame), // empty when not paused
  pendingGoto: z.object({ nodeId: Id, group: z.enum(['active', 'all']) }).optional(),
  status: z.enum(['playing', 'awaitingInput', 'ended', 'gameOver']),
  endingNodeId: z.string().optional(),
  log: z.array(LogEntry),
})
export type RunState = z.infer<typeof RunState>
