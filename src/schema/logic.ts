/**
 * The logic language: targets, conditions, amounts, odds, effects and reactions.
 *
 * These types are mutually recursive (an `if` effect contains effects, a selector
 * filter is a condition, a reaction runs effects), so they are written as explicit
 * TypeScript types with matching zod schemas built through z.lazy.
 *
 * Every effect, condition, target and so on uses a `type` discriminator.
 */
import { z } from 'zod'
import { Cmp, Id, Range } from './common'

// ---------------------------------------------------------------------------
// Targets
// ---------------------------------------------------------------------------

/**
 * Shorthand targets.
 * - actingCharacter: the first actor of the current choice
 * - actors: everyone who took the current choice
 * - initiator / initiators: first actor / all actors of the choice that started the active encounter
 *   (outside an encounter these equal actingCharacter / actors)
 * - self: context-dependent: the candidate being tested inside a selector `filter`,
 *   the owner of a reaction, or the character using an item (onUse)
 * - effectSource: inside a reaction, the character(s) whose effect triggered it (the initiator of that chain)
 * - anyInGroup / allInGroup: in CONDITIONS these are quantifiers (any member / every living member passes);
 *   in EFFECTS both mean every living member of the active group
 * - bestInGroup: the living member with the highest value of the stat being checked
 *   (in an effect with no stat, it falls back to actingCharacter)
 * - game: world/game scope (tags only)
 * - currentNode: the active group's current node (tags only)
 */
export const TARGET_SHORTHANDS = ['actingCharacter', 'actors', 'initiator', 'initiators', 'self', 'effectSource', 'anyInGroup', 'allInGroup', 'bestInGroup', 'game', 'currentNode'] as const
export type TargetShorthand = (typeof TARGET_SHORTHANDS)[number]

export type SelectPick = 'all' | 'random' | 'first' | 'best' | 'worst' | 'firstDied' | 'lastDied' | 'firstJoined' | 'lastActed'

export type SelectBy =
  | { type: 'stat'; statId: string }
  | { type: 'hp' }
  | { type: 'maxHp' }
  | { type: 'hpPercent' }
  | { type: 'tagValue'; tagId: string }
  | { type: 'itemQty'; itemId: string }
  | { type: 'formula'; formula: string } // evaluated per candidate; `self.*` is the candidate

export type CharacterPool = 'group' | 'party' | 'encounter' | 'enemies' | 'combatants'

export type Target =
  | TargetShorthand
  | { type: 'character'; characterId: string }
  | { type: 'ref'; name: string } // a binding made earlier in this chain via `as`
  | {
      type: 'select'
      pick: SelectPick
      from: CharacterPool
      filter?: Condition
      by?: SelectBy // required for best/worst
      count?: number | Range // default 1 for random/first/best/worst/*Died/*Joined/lastActed; ignored for 'all'
      includeDead?: boolean // default false
    }
  | {
      type: 'choose' // pauses the engine and asks a human
      by: 'actingPlayer' | 'dm' | 'dmOrPlayer'
      from: CharacterPool
      filter?: Condition
      includeDead?: boolean
      count?: number | Range // default 1
      prompt: string
    }
  | { type: 'node'; nodeId: string } // tags only
  | { type: 'encounterEntry'; entryId: string } // tags only
  | { type: 'pool'; poolId: string } // tags only

// ---------------------------------------------------------------------------
// Conditions
// ---------------------------------------------------------------------------

/** How a condition treats a target that resolves to several characters. Default 'any'. */
export type Quantifier = 'any' | 'all'

export type Condition =
  | { type: 'always' }
  | { type: 'all'; conditions: Condition[] }
  | { type: 'any'; conditions: Condition[] }
  | { type: 'not'; condition: Condition }
  | { type: 'hasTag'; target: Target; tagId: string; minValue?: number; quantifier?: Quantifier }
  | { type: 'tagValue'; target: Target; tagId: string; op: Cmp; value: number; quantifier?: Quantifier }
  | { type: 'stat'; target: Target; statId: string; op: Cmp; value: number; quantifier?: Quantifier }
  | { type: 'hasItem'; target: Target; itemId: string; minQty?: number; quantifier?: Quantifier }
  | { type: 'isClass'; target: Target; classId: string; quantifier?: Quantifier }
  | {
      type: 'health'
      target: Target
      op: Cmp
      value: number
      percent?: boolean // compare current/max * 100 instead of current HP
      quantifier?: Quantifier
    }
  | { type: 'actorCount'; op: Cmp; value: number }
  | { type: 'actorsInclude'; characterId?: string; classId?: string; tagId?: string }
  | { type: 'formula'; formula: string } // true when the result is non-zero
  | { type: 'knowsLore'; loreId: string } // the party has discovered this lore entry
  | { type: 'hasMoney'; target: Target; currencyId: string; min: number; quantifier?: Quantifier }
  // count of items carrying an item tag (qty-weighted). Default 'sum' across everyone the target resolves to
  // (shared inventory counted once); 'each' applies the quantifier per character instead.
  | { type: 'itemTagCount'; target: Target; tagId: string; op: Cmp; value: number; mode?: 'sum' | 'each'; quantifier?: Quantifier }
  // discovered lore entries, optionally only one category
  | { type: 'loreCount'; category?: string; op: Cmp; value: number }

// ---------------------------------------------------------------------------
// Amounts, modifiers, chance
// ---------------------------------------------------------------------------

export type Amount =
  | number
  | Range
  | { type: 'percentOf'; of: 'currentHp' | 'maxHp'; value: number; round?: 'down' | 'up' | 'nearest' }
  | { type: 'stat'; target: Target; statId: string; multiplier?: number }
  | { type: 'formula'; formula: string }

export type Aggregate = 'sum' | 'avg' | 'max' | 'min'

export type Modifier =
  | {
      type: 'perStatPoint'
      target: Target
      statId: string
      perPoint: number
      above?: number // only points above this count (default 0)
      aggregate?: Aggregate // when target resolves to several characters (default 'max')
      label?: string
    }
  | { type: 'ifCondition'; when: Condition; add: number; label?: string }
  | { type: 'formula'; formula: string; label?: string }

export type Chance = {
  base: number | { type: 'formula'; formula: string } // 0–100
  modifiers?: Modifier[]
  min?: number // default: settings.defaultChanceMin (0)
  max?: number // default: settings.defaultChanceMax (100)
}

// ---------------------------------------------------------------------------
// Effects
// ---------------------------------------------------------------------------

/** Fields every effect may carry. */
export type EffectBase = {
  id?: string // editor-stable id for drag/reorder/copy; optional in files
  categories?: string[] // author categories used by reactions (e.g. 'curse', 'fire')
  as?: string // bind the characters this effect targeted, for later { type: 'ref' } targets in the same chain
  note?: string // author comment, shown in the editor only
}

export type WeightedEffects = { weight: number; modifiers?: Modifier[]; effects: Effect[]; label?: string }

/**
 * A mini-game a player plays (engine pauses; the result branches like a roll). See src/minigames/.
 *   dodge   — Undertale-style bullet box; score = hits taken; success when hits ≤ allowedHits (default 0);
 *             damagePerHit hurts the player per hit (fights use this)
 *   timing  — stop the needle in the zone (locks, quick-time); score = hits; success when hits ≥ needed
 *   memory  — repeat a flashed sequence; success when the whole sequence is repeated
 *   slide   — sliding-tile puzzle; lights — lights out; success when solved within the time limit
 *   riddle  — type the answer (any of `answers`, case/space-insensitive) within `attempts`
 *   platform — a little platformer: run and jump to the flag. `level` rows of tiles: '#' ground, '^' spikes, 'S' start,
 *             'G' goal, anything else air. score = falls; failure after `lives` falls (default 3) or when time runs out;
 *             damagePerFall hurts the player per fall
 */
export type MinigameSpec =
  | { kind: 'dodge'; seconds?: number; speed?: number; patterns?: DodgePattern[]; damagePerHit?: number; allowedHits?: number; soul?: 'red' | 'blue'; box?: number; shrinkTo?: number; intro?: string }
  | { kind: 'timing'; speed?: number; zone?: number; tries?: number; needed?: number }
  | { kind: 'memory'; length?: number }
  | { kind: 'slide'; size?: number; seconds?: number }
  | { kind: 'lights'; size?: number; seconds?: number }
  | { kind: 'riddle'; question: string; answers: string[]; attempts?: number; hint?: string }
  | { kind: 'platform'; level?: string[]; lives?: number; seconds?: number; damagePerFall?: number }
export const DODGE_PATTERNS = ['rain', 'sweep', 'sides', 'aimed', 'spiral', 'ring', 'walls', 'bounce', 'lances', 'bones', 'colors'] as const
/** red: move freely. blue: gravity — the heart falls to the floor of the box and jumps (Undertale's blue soul). */
export const DODGE_SOULS = ['red', 'blue'] as const
export type DodgePattern = (typeof DODGE_PATTERNS)[number]
/** When a mini-game begins: right away; when the player taps Start (time to read first); or when the DM starts it. */
export const MINIGAME_STARTS = ['now', 'ready', 'dm'] as const
export type MinigameStart = (typeof MINIGAME_STARTS)[number]
export const MINIGAME_KINDS = ['dodge', 'timing', 'memory', 'slide', 'lights', 'riddle', 'platform'] as const

export type Effect = EffectBase &
  (
    | { type: 'addTag'; target: Target; tagId: string; value?: number }
    | { type: 'removeTag'; target: Target; tagId: string }
    | { type: 'toggleTag'; target: Target; tagId: string }
    | { type: 'modifyTag'; target: Target; tagId: string; add: Amount } // adds the tag at 0 first if absent
    | { type: 'modifyStat'; target: Target; statId: string; add: Amount }
    | { type: 'setStat'; target: Target; statId: string; value: Amount }
    | { type: 'damage'; target: Target; amount: Amount }
    | { type: 'heal'; target: Target; amount: Amount }
    | { type: 'revive'; target: Target; hp: Amount }
    | { type: 'giveItem'; target: Target; itemId: string; qty: Amount }
    | { type: 'removeItem'; target: Target; itemId: string; qty: Amount } // multi-candidate target: taken from the first holder
    | { type: 'transferItem'; from: Target; to: Target; itemId: string; qty: Amount }
    | { type: 'bind'; target: Target } // just resolves a target and binds it via `as`
    | { type: 'message'; text: string; popup?: string } // narration shown to players and logged; popup: also shown as a pop-up card with this title
    | { type: 'whisper'; target: Target; text: string; cover?: string; as?: string } // only the target's player sees `text`; everyone else sees `cover`
    | { type: 'revealLore'; loreId: string; show?: boolean } // add to the journal; show = display the text now (default true)
    | { type: 'giveMoney'; target: Target; currencyId: string; amount: Amount }
    | { type: 'takeMoney'; target: Target; currencyId: string; amount: Amount } // never below 0; shared purse when inventory is shared
    // take `qty` items carrying an item tag from the target(s), in party order then item order (e.g. spend 3 lore notes)
    | { type: 'removeTaggedItems'; target: Target; tagId: string; qty: Amount }
    // move characters to a room; a subset of a group splits off into its own group there
    | { type: 'teleport'; target: Target; nodeId: string }
    // put an item or lore entry into a room (fixed, or random from nodeIds / nodeTag); `from` takes the item from a character first
    | { type: 'placeThing'; kind: 'item' | 'lore'; thingId: string; qty?: number; label?: string; nodeId?: string; where?: { nodeIds?: string[]; nodeTag?: string }; from?: Target }
    | { type: 'if'; when: Condition; then: Effect[]; else?: Effect[] }
    | { type: 'random'; options: WeightedEffects[] }
    | { type: 'roll'; chance: Chance; success: Effect[]; failure?: Effect[]; label?: string; words?: [string, string] } // words: say these instead of success/failure
    | { type: 'minigame'; game: MinigameSpec; player?: Target; everyone?: boolean; failDamage?: number; label?: string; success: Effect[]; failure?: Effect[]; start?: MinigameStart } // start: when the game begins (default 'now')
    | { type: 'gotoNode'; nodeId: string; group?: 'active' | 'all' } // applied after the chain finishes; last one wins
    | { type: 'triggerEncounter'; poolId?: string; entryId?: string }
    | { type: 'endGame'; endingNodeId?: string }
    // ---- INTERNAL: generated by the engine, never authored. Validation rejects them in adventure files;
    //      they exist in the schema only so paused chains in save files (execStack) stay valid JSON.
    | { type: '__resolveChoice'; choiceId: string; commandId?: string; itemId?: string }
    | { type: '__enterNode'; target: string; groupId?: string; encounterPoolId?: string; forceEntryId?: string; unlessMoved?: boolean }
    | { type: '__emit'; event: TriggerEvent; subjectId?: string }
    | { type: '__combatEnemy'; enemyId: string }
    | { type: '__combatRound' }
  )

export const INTERNAL_EFFECT_TYPES = ['__resolveChoice', '__enterNode', '__emit', '__combatEnemy', '__combatRound'] as const

export type EffectType = Effect['type']

// ---------------------------------------------------------------------------
// Triggers: logic that fires on game events (DoTs, regen, encounter hazards, global rules)
// ---------------------------------------------------------------------------

/**
 * - gameStart: once, when a run starts
 * - beforeChoice / afterChoice: around every choice taken (afterChoice = one "turn"; the main DoT hook)
 * - enterNode / leaveNode: a group arrives at / leaves a scene
 * - encounterStart / encounterEnd: an encounter is inserted / returns
 * - characterDied / characterRevived: subject = that character
 */
export const TRIGGER_EVENTS = ['gameStart', 'beforeChoice', 'afterChoice', 'enterNode', 'leaveNode', 'encounterStart', 'encounterEnd', 'characterDied', 'characterRevived'] as const
export type TriggerEvent = (typeof TRIGGER_EVENTS)[number]

/**
 * Where triggers live and what `self` means when they fire:
 * - Adventure.triggers (global, always active): self = the event subject if any (died/revived)
 * - StoryNode.triggers: active while the ACTIVE group is at that node; self = event subject
 * - EncounterEntry.triggers: active while that encounter is the active encounter; self = event subject
 * - ClassDef / ItemDef triggers: fire once per character who has the class / holds the item; self = that character
 * - TagDef.triggers: fire once per character with the tag (self = character), plus once if the game has it,
 *   plus once if the active group's node has it (self = event subject)
 * effectSource = the current actors.
 */
export type Trigger = {
  id: string
  name: string
  on: TriggerEvent
  when?: Condition
  chance?: Chance
  every?: number // fire on every Nth occurrence of the event (per owner), default 1
  maxFires?: number // per owner per run
  effects: Effect[]
  priority?: number // lower first; ties: global → node → encounter → class → item → tag
}

/** Tag countdown convenience: e.g. poisoned 3 → -1 each turn → removed at 0. */
export type TagDecay = { on: TriggerEvent; by: number; removeAtZero?: boolean }

// ---------------------------------------------------------------------------
// Reactions
// ---------------------------------------------------------------------------

export type ReactionDo =
  | { type: 'block' }
  | { type: 'modifyAmount'; multiply?: number; add?: number; formula?: string } // formula may use `amount`
  | { type: 'redirect'; target: Target }
  | { type: 'effects'; effects: Effect[] }

export type Reaction = {
  id: string
  name: string
  on: 'targeted' | 'beforeEffect' | 'afterEffect'
  match: { categories?: string[]; effectTypes?: EffectType[] }
  when?: Condition
  chance?: Chance
  do: ReactionDo
  consume?: { itemQty?: number; removeTag?: boolean }
  priority?: number // lower runs first; ties: item → tag → class
}

/** Built-in categories the engine adds automatically. */
export const BUILTIN_CATEGORIES = ['damage', 'heal', 'revive', 'itemLoss', 'itemGain', 'moneyLoss', 'moneyGain', 'tagAdd', 'tagRemove', 'statChange', 'targeted'] as const

// ===========================================================================
// zod schemas
// ===========================================================================

const num = z.number()
const optStr = z.string().optional()

export const TargetSchema: z.ZodType<Target> = z.lazy(() =>
  z.union([
    z.enum(TARGET_SHORTHANDS),
    z.object({ type: z.literal('character'), characterId: Id }),
    z.object({ type: z.literal('ref'), name: z.string().min(1) }),
    z.object({
      type: z.literal('select'),
      pick: z.enum(['all', 'random', 'first', 'best', 'worst', 'firstDied', 'lastDied', 'firstJoined', 'lastActed']),
      from: z.enum(['group', 'party', 'encounter', 'enemies', 'combatants']),
      filter: ConditionSchema.optional(),
      by: SelectBySchema.optional(),
      count: z.union([z.number().int().min(1), Range]).optional(),
      includeDead: z.boolean().optional(),
    }),
    z.object({
      type: z.literal('choose'),
      by: z.enum(['actingPlayer', 'dm', 'dmOrPlayer']),
      from: z.enum(['group', 'party', 'encounter', 'enemies', 'combatants']),
      filter: ConditionSchema.optional(),
      includeDead: z.boolean().optional(),
      count: z.union([z.number().int().min(1), Range]).optional(),
      prompt: z.string(),
    }),
    z.object({ type: z.literal('node'), nodeId: Id }),
    z.object({ type: z.literal('encounterEntry'), entryId: Id }),
    z.object({ type: z.literal('pool'), poolId: Id }),
  ]),
)

export const SelectBySchema: z.ZodType<SelectBy> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('stat'), statId: Id }),
  z.object({ type: z.literal('hp') }),
  z.object({ type: z.literal('maxHp') }),
  z.object({ type: z.literal('hpPercent') }),
  z.object({ type: z.literal('tagValue'), tagId: Id }),
  z.object({ type: z.literal('itemQty'), itemId: Id }),
  z.object({ type: z.literal('formula'), formula: z.string() }),
])

const quant = z.enum(['any', 'all']).optional()

export const ConditionSchema: z.ZodType<Condition> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.object({ type: z.literal('always') }),
    z.object({ type: z.literal('all'), conditions: z.array(ConditionSchema) }),
    z.object({ type: z.literal('any'), conditions: z.array(ConditionSchema) }),
    z.object({ type: z.literal('not'), condition: ConditionSchema }),
    z.object({ type: z.literal('hasTag'), target: TargetSchema, tagId: Id, minValue: num.optional(), quantifier: quant }),
    z.object({ type: z.literal('tagValue'), target: TargetSchema, tagId: Id, op: Cmp, value: num, quantifier: quant }),
    z.object({ type: z.literal('stat'), target: TargetSchema, statId: Id, op: Cmp, value: num, quantifier: quant }),
    z.object({ type: z.literal('hasItem'), target: TargetSchema, itemId: Id, minQty: num.optional(), quantifier: quant }),
    z.object({ type: z.literal('isClass'), target: TargetSchema, classId: Id, quantifier: quant }),
    z.object({ type: z.literal('health'), target: TargetSchema, op: Cmp, value: num, percent: z.boolean().optional(), quantifier: quant }),
    z.object({ type: z.literal('actorCount'), op: Cmp, value: num }),
    z.object({ type: z.literal('actorsInclude'), characterId: optStr, classId: optStr, tagId: optStr }),
    z.object({ type: z.literal('formula'), formula: z.string() }),
    z.object({ type: z.literal('knowsLore'), loreId: Id }),
    z.object({ type: z.literal('hasMoney'), target: TargetSchema, currencyId: Id, min: num, quantifier: quant }),
    z.object({ type: z.literal('itemTagCount'), target: TargetSchema, tagId: Id, op: Cmp, value: num, mode: z.enum(['sum', 'each']).optional(), quantifier: quant }),
    z.object({ type: z.literal('loreCount'), category: optStr, op: Cmp, value: num }),
  ]),
)

export const AmountSchema: z.ZodType<Amount> = z.lazy(() =>
  z.union([
    num,
    z.object({ type: z.literal('percentOf'), of: z.enum(['currentHp', 'maxHp']), value: num, round: z.enum(['down', 'up', 'nearest']).optional() }),
    z.object({ type: z.literal('stat'), target: TargetSchema, statId: Id, multiplier: num.optional() }),
    z.object({ type: z.literal('formula'), formula: z.string() }),
    Range,
  ]),
)

const aggregate = z.enum(['sum', 'avg', 'max', 'min'])

export const ModifierSchema: z.ZodType<Modifier> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.object({ type: z.literal('perStatPoint'), target: TargetSchema, statId: Id, perPoint: num, above: num.optional(), aggregate: aggregate.optional(), label: optStr }),
    z.object({ type: z.literal('ifCondition'), when: ConditionSchema, add: num, label: optStr }),
    z.object({ type: z.literal('formula'), formula: z.string(), label: optStr }),
  ]),
)

const FormulaRef = z.object({ type: z.literal('formula'), formula: z.string() })

export const ChanceSchema: z.ZodType<Chance> = z.lazy(() => z.object({ base: z.union([num, FormulaRef]), modifiers: z.array(ModifierSchema).optional(), min: num.optional(), max: num.optional() }))

const effectBase = { id: optStr, categories: z.array(z.string()).optional(), as: optStr, note: optStr }

const WeightedEffectsSchema: z.ZodType<WeightedEffects> = z.lazy(() => z.object({ weight: num, modifiers: z.array(ModifierSchema).optional(), effects: z.array(EffectSchema), label: optStr }))

const pos = z.number().positive().optional()
const posInt = z.number().int().positive().optional()
export const MinigameSpecSchema: z.ZodType<MinigameSpec> = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('dodge'),
    seconds: pos,
    speed: pos,
    patterns: z.array(z.enum(DODGE_PATTERNS)).optional(),
    damagePerHit: z.number().int().min(0).optional(),
    allowedHits: z.number().int().min(0).optional(),
    soul: z.enum(DODGE_SOULS).optional(),
    box: z.number().min(30).max(100).optional(), // box size (100 = full)
    shrinkTo: z.number().min(30).max(100).optional(), // the box closes in to this size over the round
    intro: z.string().optional(), // shown above the box (a boss's warning: "Blue: stand still.")
  }),
  z.object({ kind: z.literal('timing'), speed: pos, zone: z.number().min(2).max(90).optional(), tries: posInt, needed: posInt }),
  z.object({ kind: z.literal('memory'), length: z.number().int().min(2).max(20).optional() }),
  z.object({ kind: z.literal('slide'), size: z.number().int().min(2).max(5).optional(), seconds: pos }),
  z.object({ kind: z.literal('lights'), size: z.number().int().min(3).max(6).optional(), seconds: pos }),
  z.object({ kind: z.literal('riddle'), question: z.string(), answers: z.array(z.string()).min(1), attempts: posInt, hint: optStr }),
  z.object({ kind: z.literal('platform'), level: z.array(z.string()).max(40).optional(), lives: posInt, seconds: pos, damagePerFall: z.number().int().min(0).optional() }),
])

export const EffectSchema: z.ZodType<Effect> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.object({ ...effectBase, type: z.literal('addTag'), target: TargetSchema, tagId: Id, value: num.optional() }),
    z.object({ ...effectBase, type: z.literal('removeTag'), target: TargetSchema, tagId: Id }),
    z.object({ ...effectBase, type: z.literal('toggleTag'), target: TargetSchema, tagId: Id }), // flip: on → off, off → on (a number: 0 ↔ 1)
    z.object({ ...effectBase, type: z.literal('modifyTag'), target: TargetSchema, tagId: Id, add: AmountSchema }),
    z.object({ ...effectBase, type: z.literal('modifyStat'), target: TargetSchema, statId: Id, add: AmountSchema }),
    z.object({ ...effectBase, type: z.literal('setStat'), target: TargetSchema, statId: Id, value: AmountSchema }),
    z.object({ ...effectBase, type: z.literal('damage'), target: TargetSchema, amount: AmountSchema }),
    z.object({ ...effectBase, type: z.literal('heal'), target: TargetSchema, amount: AmountSchema }),
    z.object({ ...effectBase, type: z.literal('revive'), target: TargetSchema, hp: AmountSchema }),
    z.object({ ...effectBase, type: z.literal('giveItem'), target: TargetSchema, itemId: Id, qty: AmountSchema }),
    z.object({ ...effectBase, type: z.literal('removeItem'), target: TargetSchema, itemId: Id, qty: AmountSchema }),
    z.object({ ...effectBase, type: z.literal('transferItem'), from: TargetSchema, to: TargetSchema, itemId: Id, qty: AmountSchema }),
    z.object({ ...effectBase, type: z.literal('bind'), target: TargetSchema }),
    z.object({ ...effectBase, type: z.literal('message'), text: z.string(), popup: z.string().optional() }),
    z.object({ ...effectBase, type: z.literal('whisper'), target: TargetSchema, text: z.string(), cover: optStr }), // private text for the target's player
    z.object({ ...effectBase, type: z.literal('revealLore'), loreId: Id, show: z.boolean().optional() }),
    z.object({ ...effectBase, type: z.literal('teleport'), target: TargetSchema, nodeId: Id }),
    z.object({ ...effectBase, type: z.literal('giveMoney'), target: TargetSchema, currencyId: Id, amount: AmountSchema }),
    z.object({ ...effectBase, type: z.literal('takeMoney'), target: TargetSchema, currencyId: Id, amount: AmountSchema }),
    z.object({ ...effectBase, type: z.literal('removeTaggedItems'), target: TargetSchema, tagId: Id, qty: AmountSchema }),
    z.object({
      ...effectBase,
      type: z.literal('placeThing'),
      kind: z.enum(['item', 'lore']),
      thingId: Id,
      qty: z.number().int().min(1).optional(),
      label: optStr,
      nodeId: optStr,
      where: z.object({ nodeIds: z.array(Id).optional(), nodeTag: optStr }).optional(),
      from: TargetSchema.optional(),
    }),
    z.object({ ...effectBase, type: z.literal('if'), when: ConditionSchema, then: z.array(EffectSchema), else: z.array(EffectSchema).optional() }),
    z.object({ ...effectBase, type: z.literal('random'), options: z.array(WeightedEffectsSchema).min(1) }),
    z.object({
      ...effectBase,
      type: z.literal('roll'),
      chance: ChanceSchema,
      success: z.array(EffectSchema),
      failure: z.array(EffectSchema).optional(),
      label: optStr,
      words: z.tuple([z.string(), z.string()]).optional(),
    }),
    z.object({
      ...effectBase,
      type: z.literal('minigame'),
      game: MinigameSpecSchema,
      player: TargetSchema.optional(),
      everyone: z.boolean().optional(), // every living member of the group plays it, one after another; success only if all succeed
      failDamage: z.number().int().min(0).optional(), // damage to each player who fails
      label: optStr,
      success: z.array(EffectSchema),
      failure: z.array(EffectSchema).optional(),
      start: z.enum(MINIGAME_STARTS).optional(),
    }),
    z.object({ ...effectBase, type: z.literal('gotoNode'), nodeId: Id, group: z.enum(['active', 'all']).optional() }),
    z.object({ ...effectBase, type: z.literal('triggerEncounter'), poolId: optStr, entryId: optStr }),
    z.object({ ...effectBase, type: z.literal('endGame'), endingNodeId: optStr }),
    z.object({ ...effectBase, type: z.literal('__resolveChoice'), choiceId: Id, commandId: z.string().optional(), itemId: z.string().optional() }),
    z.object({ ...effectBase, type: z.literal('__enterNode'), target: z.string(), groupId: optStr, encounterPoolId: optStr, forceEntryId: optStr, unlessMoved: z.boolean().optional() }),
    z.object({ ...effectBase, type: z.literal('__emit'), event: z.enum(TRIGGER_EVENTS), subjectId: optStr }),
    z.object({ ...effectBase, type: z.literal('__combatEnemy'), enemyId: Id }),
    z.object({ ...effectBase, type: z.literal('__combatRound') }),
  ]),
)

export const ReactionSchema: z.ZodType<Reaction> = z.lazy(() =>
  z.object({
    id: Id,
    name: z.string(),
    on: z.enum(['targeted', 'beforeEffect', 'afterEffect']),
    match: z.object({ categories: z.array(z.string()).optional(), effectTypes: z.array(z.string() as z.ZodType<EffectType>).optional() }),
    when: ConditionSchema.optional(),
    chance: ChanceSchema.optional(),
    do: z.discriminatedUnion('type', [
      z.object({ type: z.literal('block') }),
      z.object({ type: z.literal('modifyAmount'), multiply: num.optional(), add: num.optional(), formula: optStr }),
      z.object({ type: z.literal('redirect'), target: TargetSchema }),
      z.object({ type: z.literal('effects'), effects: z.array(EffectSchema) }),
    ]),
    consume: z.object({ itemQty: num.optional(), removeTag: z.boolean().optional() }).optional(),
    priority: num.optional(),
  }),
)

export const TriggerSchema: z.ZodType<Trigger> = z.lazy(() =>
  z.object({
    id: Id,
    name: z.string(),
    on: z.enum(TRIGGER_EVENTS),
    when: ConditionSchema.optional(),
    chance: ChanceSchema.optional(),
    every: z.number().int().min(1).optional(),
    maxFires: z.number().int().min(1).optional(),
    effects: z.array(EffectSchema),
    priority: num.optional(),
  }),
)

export const TagDecaySchema: z.ZodType<TagDecay> = z.object({ on: z.enum(TRIGGER_EVENTS), by: z.number(), removeAtZero: z.boolean().optional() })
