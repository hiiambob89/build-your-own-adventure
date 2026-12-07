/** Authored content: definitions, nodes, choices, encounters, campaign settings. */
import { z } from 'zod'
import { Id, ItemStack, NodeRef, TagInstance } from './common'
import {
  ChanceSchema,
  ConditionSchema,
  EffectSchema,
  ModifierSchema,
  ReactionSchema,
} from './logic'

const optStr = z.string().optional()
const statMap = z.record(z.string(), z.number())

// ---------------------------------------------------------------------------
// Definitions
// ---------------------------------------------------------------------------

export const TagScope = z.enum(['game', 'character', 'node', 'encounter', 'enemy', 'item'])
export type TagScope = z.infer<typeof TagScope>

export const TagDef = z.object({
  id: Id,
  name: z.string(),
  kind: z.enum(['plain', 'skill', 'status']),
  scopes: z.array(TagScope).min(1),
  hasValue: z.boolean().optional(),
  description: optStr,
  system: z.boolean().optional(), // built-in, not deletable
  reactions: z.array(ReactionSchema).optional(),
})
export type TagDef = z.infer<typeof TagDef>

export const StatDef = z.object({
  id: Id,
  name: z.string(),
  default: z.number(),
  min: z.number().optional(),
  max: z.number().optional(),
  description: optStr,
})
export type StatDef = z.infer<typeof StatDef>

export const ClassDef = z.object({
  id: Id,
  name: z.string(),
  description: optStr,
  baseStats: statMap,
  baseMaxHp: z.number().int().min(1).optional(),
  startingTags: z.array(TagInstance),
  startingItems: z.array(ItemStack),
  reactions: z.array(ReactionSchema).optional(),
})
export type ClassDef = z.infer<typeof ClassDef>

/** Author-made premade character. Values here override the class's starting values. */
export const CharacterDef = z.object({
  id: Id,
  name: z.string(),
  description: optStr,
  classId: optStr,
  stats: statMap, // missing stats fall back to class base, then StatDef.default
  maxHp: z.number().int().min(1).optional(),
  tags: z.array(TagInstance),
  items: z.array(ItemStack),
})
export type CharacterDef = z.infer<typeof CharacterDef>

export const ItemDef = z.object({
  id: Id,
  name: z.string(),
  description: optStr,
  tags: z.array(TagInstance),
  consumable: z.boolean().optional(), // removes 1 after onUse
  passiveModifiers: z.array(z.object({ statId: Id, add: z.number() })).optional(),
  onUse: z.array(EffectSchema).optional(),
  reactions: z.array(ReactionSchema).optional(),
})
export type ItemDef = z.infer<typeof ItemDef>

export const EnemyDef = z.object({
  id: Id,
  name: z.string(),
  description: optStr,
  stats: statMap,
  maxHp: z.number().int().min(1).optional(),
  tags: z.array(TagInstance),
})
export type EnemyDef = z.infer<typeof EnemyDef>

// ---------------------------------------------------------------------------
// Graph
// ---------------------------------------------------------------------------

export const Outcome = z.object({
  to: NodeRef,
  effects: z.array(EffectSchema).optional(),
  text: optStr, // shown to the player when this outcome happens
})
export type Outcome = z.infer<typeof Outcome>

export const WeightedOutcome = Outcome.extend({
  weight: z.number().min(0),
  modifiers: z.array(ModifierSchema).optional(),
  label: optStr,
})
export type WeightedOutcome = z.infer<typeof WeightedOutcome>

export const Resolution = z.discriminatedUnion('type', [
  z.object({ type: z.literal('goto'), to: NodeRef }),
  z.object({ type: z.literal('check'), chance: ChanceSchema, success: Outcome, failure: Outcome }),
  z.object({ type: z.literal('weighted'), outcomes: z.array(WeightedOutcome).min(1) }),
])
export type Resolution = z.infer<typeof Resolution>

export const TakenBy = z.union([
  z.enum(['one', 'group', 'some']),
  z.object({ min: z.number().int().min(1), max: z.number().int().min(1) }),
])
export type TakenBy = z.infer<typeof TakenBy>

export const Choice = z.object({
  id: Id,
  label: z.string(),
  visibleIf: ConditionSchema.optional(), // hidden when false
  enabledIf: ConditionSchema.optional(), // shown but locked when false
  lockedText: optStr, // e.g. "Requires the Iron Key"; editor can auto-generate from enabledIf
  ghostAllowed: z.boolean().optional(),
  takenBy: TakenBy.optional(), // default 'one'
  actorFilter: ConditionSchema.optional(), // evaluated per candidate with `self`
  effects: z.array(EffectSchema).optional(), // applied before resolution
  resolution: Resolution,
  encounterRoll: z.object({ poolId: Id, chance: ChanceSchema }).optional(),
  showOdds: z.enum(['shown', 'hidden']).optional(), // overrides campaign default
})
export type Choice = z.infer<typeof Choice>

export const NodeType = z.enum(['start', 'story', 'encounter', 'ending'])
export type NodeType = z.infer<typeof NodeType>

export const StoryNode = z.object({
  id: Id,
  type: NodeType,
  title: z.string(),
  text: z.string(), // plain text in v1; may contain {placeholders} (see engine/text.ts)
  position: z.object({ x: z.number(), y: z.number() }),
  tags: z.array(TagInstance),
  onEnter: z.array(EffectSchema).optional(),
  choices: z.array(Choice),
  ending: z.object({ kind: z.enum(['victory', 'defeat', 'neutral']) }).optional(),
})
export type StoryNode = z.infer<typeof StoryNode>

export const EnemyGroup = z.object({
  enemyId: Id,
  count: z.union([z.number().int().min(0), z.object({ min: z.number().int(), max: z.number().int() })]),
  countModifiers: z.array(z.object({ when: ConditionSchema, add: z.number().int() })).optional(),
})
export type EnemyGroup = z.infer<typeof EnemyGroup>

export const EncounterEntry = z.object({
  id: Id,
  name: z.string(),
  weight: z.number().min(0),
  modifiers: z.array(ModifierSchema).optional(),
  eligibleIf: ConditionSchema.optional(),
  unique: z.boolean().optional(),
  tags: z.array(TagInstance).optional(),
  node: StoryNode, // node.type should be 'encounter'; its choices may resolve to '$return'
  enemies: z.array(EnemyGroup).optional(),
  resolution: z.enum(['probabilistic', 'combat']), // 'combat' = stub in v1
})
export type EncounterEntry = z.infer<typeof EncounterEntry>

export const EncounterPool = z.object({
  id: Id,
  name: z.string(),
  description: optStr,
  entries: z.array(EncounterEntry),
})
export type EncounterPool = z.infer<typeof EncounterPool>

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export const CampaignSettings = z.object({
  inventoryMode: z.enum(['shared', 'individual']),
  partyMode: z.enum(['together', 'allowSplit']),
  defaultShowOdds: z.enum(['shown', 'hidden']),
  healthEnabled: z.boolean(),
  defaultMaxHp: z.number().int().min(1),
  deathAtZeroHealth: z.boolean(),
  ghostsEnabled: z.boolean(),
  gameOverNodeId: optStr,
  allowPlayerCharacterCreation: z.boolean(), // later phase; schema only
  defaultChanceMin: z.number(), // default 5
  defaultChanceMax: z.number(), // default 95
  reactionDepthLimit: z.number().int().min(1), // default 10
})
export type CampaignSettings = z.infer<typeof CampaignSettings>

export const DEFAULT_SETTINGS: CampaignSettings = {
  inventoryMode: 'shared',
  partyMode: 'together',
  defaultShowOdds: 'hidden',
  healthEnabled: false,
  defaultMaxHp: 10,
  deathAtZeroHealth: true,
  ghostsEnabled: false,
  allowPlayerCharacterCreation: false,
  defaultChanceMin: 5,
  defaultChanceMax: 95,
  reactionDepthLimit: 10,
}
