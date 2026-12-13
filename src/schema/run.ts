/** Run state (a game in progress) = the body of a save file. Must stay plain JSON. */
import { z } from 'zod'
import { Id, NodeRef, Range, TagInstance } from './common'
import { EffectSchema, MinigameSpecSchema } from './logic'

export const SAVE_SCHEMA_VERSION = 1

export const CharacterState = z.object({
  id: Id, // = CharacterDef.id
  name: z.string(),
  named: z.boolean().optional(), // a player gave this character its name (settings.playersNameCharacters)
  classId: z.string().optional(),
  stats: z.record(z.string(), z.number()), // BASE stats; effective = base + passive item modifiers (engine/stats.ts)
  hp: z.object({ current: z.number().int(), max: z.number().int() }).optional(),
  tags: z.array(TagInstance),
  items: z.record(z.string(), z.number().int()), // itemId -> qty; used when inventoryMode = 'individual'
  money: z.record(z.string(), z.number().int()).optional(), // currencyId -> amount; used when inventoryMode = 'individual'
  joinOrder: z.number().int(), // for pick 'firstJoined'
  deathSeq: z.number().int().optional(), // set when 'dead' is applied, cleared on revive; for firstDied/lastDied
  enemy: z.object({ enemyId: Id, stage: z.number().int().optional() }).optional(), // stage: index into the enemy's stages (0 = its first form) // a combatant spawned for a fight (not in any group; removed when the fight ends)
})
export type CharacterState = z.infer<typeof CharacterState>

export const Group = z.object({
  id: Id,
  characterIds: z.array(Id),
  nodeId: Id,
  returnStack: z.array(NodeRef),
  beat: z.number().int().min(0).optional(), // current slide in the node (0 = node text); reset on entering a node
})
export type Group = z.infer<typeof Group>

export const ActiveEncounter = z.object({ groupId: Id, poolId: z.string().optional(), entryId: Id, initiatorIds: z.array(Id), enemies: z.array(z.object({ enemyId: Id, count: z.number().int() })) })
export type ActiveEncounter = z.infer<typeof ActiveEncounter>

/** A fight in progress (encounter resolution 'combat'). Enemies live in `characters` with `enemy` set. */
export const CombatState = z.object({
  entryId: Id,
  groupId: Id,
  round: z.number().int().min(1),
  phase: z.enum(['heroes', 'enemies']),
  heroIds: z.array(Id), // fighters on the party side (living or not)
  enemyIds: z.array(Id),
  acted: z.array(Id), // heroes who acted this round
  defending: z.array(Id),
  uses: z.record(z.string(), z.number().int()), // `${characterId}:${abilityId}` -> uses this fight
  fled: z.array(Id).optional(), // enemies that escaped (tagged when the fight ends)
  mercy: z.record(z.string(), z.number()).optional(), // enemy id -> mercy (ACT)
  said: z.number().int().optional(), // how many enemy lines have been said (to cycle through them)
  turn: z.number().int().optional(), // enemy turns in the current boss stage (to step through its attack sequence)
  spared: z.array(Id).optional(), // enemies spared (leave the fight peacefully)
})
export type CombatState = z.infer<typeof CombatState>

export const PendingOverride = z.discriminatedUnion('type', [
  z.object({ type: z.literal('success') }),
  z.object({ type: z.literal('failure') }),
  z.object({ type: z.literal('outcome'), index: z.number().int() }),
  z.object({ type: z.literal('encounterEntry'), entryId: Id }),
  z.object({ type: z.literal('noEncounter') }),
  z.object({ type: z.literal('rollValue'), value: z.number().int().min(1).max(100) }), // DM rolled real dice: use this d100 result
])
export type PendingOverride = z.infer<typeof PendingOverride>

export const ChooseTargetInput = z.object({
  kind: z.literal('chooseTarget'),
  prompt: z.string(),
  candidates: z.array(Id),
  count: z.union([z.number().int(), Range]),
  by: z.enum(['actingPlayer', 'dm', 'dmOrPlayer']),
  preselected: z.array(Id).optional(), // DM-06: the engine's own pick, shown pre-checked
  resumeToken: z.string(),
})
/** A player is playing a mini-game; the DM may overrule with pass/fail. */
export const MinigameInput = z.object({
  kind: z.literal('minigame'),
  prompt: z.string(),
  game: MinigameSpecSchema,
  playerId: Id, // whose device shows it (the phone that claimed this character, else the main screen)
  seed: z.number().int(), // same puzzle/bullets on every screen and after reload
  resumeToken: z.string(),
  start: z.enum(['now', 'ready', 'dm']).optional(), // default 'now'
  started: z.boolean().optional(), // the DM pressed Start (start 'dm')
  playerIds: z.array(Id).optional(), // 'everyone' games: all of them play at the same time, each on their own screen
  results: z.record(z.string(), z.object({ success: z.boolean(), score: z.number() })).optional(), // 'everyone' games: who has finished
})
export type ChooseTargetInput = z.infer<typeof ChooseTargetInput>
export type MinigameInput = z.infer<typeof MinigameInput>
export const PendingInput = z.discriminatedUnion('kind', [ChooseTargetInput, MinigameInput])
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
  awaitingGame: z.string().optional(), // resumeToken of the mini-game this frame is paused on (so re-running doesn't replace it)
  gameResult: z.object({ success: z.boolean(), score: z.number(), playerId: Id }).optional(), // mini-game result (minigameResult action)
  gameResults: z.array(z.object({ success: z.boolean(), score: z.number(), playerId: Id })).optional(), // 'everyone' games: every player's result, once all are in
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
      say: z.string().optional(), // how to word the outcome to players (e.g. 'nothing this time')
      dmOnly: z.boolean().optional(), // bookkeeping the players don't need to see (world flags, encounter checks, round counters)
      targets: z.array(z.string()).optional(),
      whisperTo: z.string().optional(), // only this character's player (and the DM) sees it
      popup: z.string().optional(), // show this message as a pop-up card titled with this (an inspect choice that stays here)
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
  dmConfirmTargets: z.boolean().optional(), // DM-06: automatic target picks become a DM confirm prompt
  rng: z.object({ seed: z.number().int(), state: z.number().int() }),
  seq: z.number().int(), // next log/death sequence number
  gameTags: z.array(TagInstance),
  nodeTags: z.record(z.string(), z.array(TagInstance)), // runtime tags added to nodes
  entryTags: z.record(z.string(), z.array(TagInstance)), // runtime tags on encounter entries
  poolTags: z.record(z.string(), z.array(TagInstance)), // runtime tags on pools
  characters: z.record(z.string(), CharacterState),
  sharedItems: z.record(z.string(), z.number().int()),
  visits: z.record(z.string(), z.number().int()).optional(), // nodeId -> times any group entered it (formula: visits.<nodeId>)
  turns: z.number().int().optional(), // choices taken so far (formula: turns)
  sharedMoney: z.record(z.string(), z.number().int()).optional(), // the party purse when inventoryMode = 'shared'
  shopStock: z.record(z.string(), z.record(z.string(), z.number().int())).optional(), // shopId -> itemId -> remaining (limited stock only)
  groups: z.array(Group).min(1),
  activeGroupId: Id,
  currentActorIds: z.array(Id), // actors of the choice being resolved (or last resolved)
  lastActorId: z.string().optional(),
  activeEncounter: ActiveEncounter.optional(),
  combat: CombatState.optional(),
  encounterStack: z.array(ActiveEncounter), // outer encounters saved while a nested one runs
  usedUniqueEncounters: z.array(Id),
  usedChoices: z.array(z.string()).optional(),
  discoveredLore: z.array(Id).optional(), // the journal, in discovery order
  placements: z
    .record(
      z.string(), // nodeId
      z.array(z.object({ id: z.string(), kind: z.enum(['lore', 'item']), refId: Id, qty: z.number().int().optional(), label: z.string().optional() })),
    )
    .optional(), // '<nodeId>:<choiceId>' for once-only choices
  foundSecrets: z.array(z.string()).optional(), // '<nodeId>:<choiceId>' secrets found by typing that stay visible
  triggerCounts: z.record(z.string(), z.number().int()).optional(), // '<ownerKey>|<triggerId>' -> occurrences seen / fires, for every/maxFires
  pendingOverride: PendingOverride.optional(),
  pendingInput: PendingInput.optional(),
  execStack: z.array(ExecFrame), // empty when not paused
  pendingGoto: z.object({ nodeId: Id, group: z.enum(['active', 'all']) }).optional(),
  turnStartSeq: z.number().int().optional(), // log seq at the start of the latest action (UI: "what just happened")
  status: z.enum(['playing', 'awaitingInput', 'ended', 'gameOver']),
  endingNodeId: z.string().optional(),
  log: z.array(LogEntry),
})
export type RunState = z.infer<typeof RunState>
