/** Authored content: definitions, nodes, choices, encounters, campaign settings. */
import { z } from 'zod'
import { Id, ItemStack, NodeRef, TagInstance } from './common'
import { DODGE_PATTERNS, DODGE_SOULS, AmountSchema, ChanceSchema, ConditionSchema, EffectSchema, ModifierSchema, ReactionSchema, TagDecaySchema, TriggerSchema } from './logic'

const optStr = z.string().optional()
const statMap = z.record(z.string(), z.number())

// ---------------------------------------------------------------------------
// Definitions
// ---------------------------------------------------------------------------

/**
 * A combat ability (Fireball, Heal, Shield Bash…). Granted by classes, items, tags and enemies.
 * Resolution: optional hit roll (chance; default = the attack formula vs the target's defense),
 * then `damage` to each target and `effects` with the binding "target" = that target.
 */
export const AbilityDef = z.object({
  id: Id,
  name: z.string(),
  description: optStr,
  target: z.enum(['enemy', 'ally', 'self', 'allEnemies', 'allAllies']),
  roll: z.enum(['attack', 'none', 'custom']).optional(), // default: 'attack' for enemy targets, 'none' otherwise
  chance: ChanceSchema.optional(), // when roll = 'custom'
  stat: optStr, // attack stat for roll 'attack' (default: settings.combat.attackStat)
  damage: AmountSchema.optional(),
  effects: z.array(EffectSchema).optional(), // per target; use {type:'ref', name:'target'} and 'self' (the user)
  missEffects: z.array(EffectSchema).optional(),
  usesPerCombat: z.number().int().min(1).optional(),
})
export type AbilityDef = z.infer<typeof AbilityDef>

export const TagScope = z.enum(['game', 'character', 'node', 'encounter', 'enemy', 'item'])
export type TagScope = z.infer<typeof TagScope>

export const TagDef = z.object({
  id: Id,
  name: z.string(),
  kind: z.enum(['plain', 'skill', 'status']),
  scopes: z.array(TagScope).min(1),
  hasValue: z.boolean().optional(),
  quiet: z.boolean().optional(), // changes aren't written to the log (e.g. a turn counter)
  start: z.number().optional(), // starting value: the world (game scope) and every character (character scope) begin with this tag
  description: optStr,
  system: z.boolean().optional(), // built-in, not deletable
  reactions: z.array(ReactionSchema).optional(),
  triggers: z.array(TriggerSchema).optional(),
  decay: TagDecaySchema.optional(), // countdown: value -= by on event; removed at 0 if removeAtZero
  abilities: z.array(Id).optional(), // combat abilities granted while the tag is on a character
})
export type TagDef = z.infer<typeof TagDef>

export const StatDef = z.object({ id: Id, name: z.string(), default: z.number(), min: z.number().optional(), max: z.number().optional(), description: optStr })
export type StatDef = z.infer<typeof StatDef>

export const ClassDef = z.object({
  id: Id,
  name: z.string(),
  description: optStr,
  baseStats: statMap,
  baseMaxHp: z.number().int().min(1).optional(),
  startingTags: z.array(TagInstance),
  startingItems: z.array(ItemStack),
  startingMoney: z.record(z.string(), z.number().int()).optional(),
  reactions: z.array(ReactionSchema).optional(),
  triggers: z.array(TriggerSchema).optional(),
  abilities: z.array(Id).optional(), // combat abilities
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
  money: z.record(z.string(), z.number().int()).optional(), // added to the class's starting money
})
export type CharacterDef = z.infer<typeof CharacterDef>

/** A currency (gold, silver, favors…). */
export const CurrencyDef = z.object({ id: Id, name: z.string(), symbol: optStr })
/** A named, reusable formula. Other formulas use it as calc.<id> (it can use other calcs too). */
export const CalcDef = z.object({ id: Id, name: z.string(), formula: z.string(), description: optStr })
export type CalcDef = z.infer<typeof CalcDef>
export type CurrencyDef = z.infer<typeof CurrencyDef>

export const Price = z.object({ currencyId: Id, amount: z.number().int().min(0) })
export type Price = z.infer<typeof Price>

export const ItemDef = z.object({
  id: Id,
  name: z.string(),
  description: optStr,
  tags: z.array(TagInstance),
  consumable: z.boolean().optional(), // removes 1 after onUse
  passiveModifiers: z.array(z.object({ statId: Id, add: z.number() })).optional(),
  onUse: z.array(EffectSchema).optional(),
  readable: z.object({ text: z.string(), loreId: optStr }).optional(), // a note: "Read" shows the text (and adds loreId to the journal)
  value: Price.optional(), // base price for shops
  damage: AmountSchema.optional(), // a weapon: the basic Attack uses the best carried weapon's damage
  attackStat: optStr, // stat this weapon attacks with (default settings.combat.attackStat)
  abilities: z.array(Id).optional(), // combat abilities while carried
  reactions: z.array(ReactionSchema).optional(),
  triggers: z.array(TriggerSchema).optional(),
})
export type ItemDef = z.infer<typeof ItemDef>

/** A lore entry: a note, journal page, riddle, rumor. Discovered entries go in the party's journal. */
export const LoreEntry = z.object({
  id: Id,
  title: z.string(),
  text: z.string(),
  category: optStr, // e.g. 'Notes', 'History', 'Riddles' (journal grouping)
})
export type LoreEntry = z.infer<typeof LoreEntry>

/**
 * Scatter rule: at the start of a run, place each thing in a random room from `where`.
 * Placed things appear in that room's "Look around" section; taking one gives the item to the
 * acting character or reveals the lore entry.
 */
export const ScatterRule = z.object({
  id: Id,
  name: z.string(),
  things: z.array(
    z.object({
      kind: z.enum(['lore', 'item']),
      id: Id, // loreId or itemId
      qty: z.number().int().min(1).optional(), // items only
      label: optStr, // what players see before taking it, e.g. "A torn scrap of paper"
    }),
  ),
  where: z.object({
    nodeIds: z.array(Id).optional(), // candidate rooms
    nodeTag: optStr, // or: every room with this authored tag
  }),
  spread: z.boolean().optional(), // true: at most one thing per room while rooms remain (default true)
  chance: z.number().min(0).max(100).optional(), // each thing is placed with this % chance (default 100)
})
export type ScatterRule = z.infer<typeof ScatterRule>

/**
 * A merchant. Put `shopId` on a node to open it there. Prices default to ItemDef.value.
 * Final price = round(base × priceMultiplier × (100 + Σ priceModifiers) / 100), min 0.
 * Selling back pays round(value × buybackRate) if buybackRate is set (otherwise the shop doesn't buy).
 */
export const ShopDef = z.object({
  id: Id,
  name: z.string(),
  greeting: optStr,
  stock: z.array(
    z.object({
      itemId: Id,
      price: Price.optional(), // overrides ItemDef.value
      qty: z.number().int().min(0).optional(), // limited stock; omit = unlimited
      visibleIf: ConditionSchema.optional(),
    }),
  ),
  priceMultiplier: z.number().min(0).optional(), // default 1
  priceModifiers: z.array(ModifierSchema).optional(), // percent, e.g. -5 per CHA point above 3 (evaluated for the buyer as acting character)
  buybackRate: z.number().min(0).max(1).optional(), // e.g. 0.5 = buys items at half value
})
export type ShopDef = z.infer<typeof ShopDef>

const DodgeAttack = z.object({
  seconds: z.number().positive().optional(),
  speed: z.number().positive().optional(),
  patterns: z.array(z.enum(DODGE_PATTERNS)).optional(),
  damagePerHit: z.number().int().min(0).optional(),
  soul: z.enum(DODGE_SOULS).optional(), // blue: gravity and jumping
  box: z.number().min(30).max(100).optional(),
  shrinkTo: z.number().min(30).max(100).optional(),
  text: optStr, // said before the attack (a telegraph: "It raises its spear.")
})
export type DodgeAttack = z.infer<typeof DodgeAttack>
const DodgeSpec = DodgeAttack.optional()
/** A scripted sequence: one attack per enemy turn, in order, then round again. */
const DodgeAttacks = z.array(DodgeAttack).optional()

/** A boss stage: when its HP falls to `atHp`, the enemy changes (a hit can't skip a stage: HP stops at the threshold). */
export const EnemyStage = z.object({
  atHp: z.number().int().min(1),
  name: optStr, // renamed (e.g. "The Keeper, unmasked")
  text: optStr, // shown as a pop-up when it changes
  lines: z.array(z.string()).optional(), // what it says on its turns in this stage
  dodge: DodgeSpec, // its attacks in this stage
  attacks: DodgeAttacks, // or a set sequence of attacks (one per turn), instead of the same one every turn
  damage: AmountSchema.optional(),
  spareAt: z.number().int().min(0).optional(),
  healTo: z.number().int().min(1).optional(), // a second wind: HP jumps to this
})
export type EnemyStage = z.infer<typeof EnemyStage>

export const EnemyDef = z.object({
  id: Id,
  name: z.string(),
  description: optStr,
  stats: statMap,
  maxHp: z.number().int().min(1).optional(),
  tags: z.array(TagInstance),
  damage: AmountSchema.optional(), // basic attack damage (default 1–3)
  attackStat: optStr,
  abilities: z.array(Id).optional(),
  abilityChance: z.number().min(0).max(100).optional(), // % chance per turn to use an ability instead of attacking (default 30)
  targeting: z.enum(['random', 'weakest', 'strongest', 'lowestHp']).optional(), // default random
  // Undertale-style: ACT options build mercy; at spareAt (default 100) the enemy can be spared
  acts: z.array(z.object({ id: Id, name: z.string(), text: optStr, mercy: z.number().int(), effects: z.array(EffectSchema).optional(), when: ConditionSchema.optional(), stages: z.array(z.number().int().min(1)).optional() })).optional(), // stages: only in these stages (1 = first form) // when: the ACT only shows up while this is true (e.g. the party holds the music box)
  spareAt: z.number().int().min(0).optional(),
  dodge: DodgeSpec, // its attacks in 'dodge' fights
  attacks: DodgeAttacks, // or a set sequence (one per turn, in order)
  lines: z.array(z.string()).optional(), // what it says on its turns (one per turn, in order)
  stages: z.array(EnemyStage).optional(), // a boss with several forms (in order of falling HP)
  reactions: z.array(ReactionSchema).optional(),
  triggers: z.array(TriggerSchema).optional(),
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

export const WeightedOutcome = Outcome.extend({ weight: z.number().min(0), modifiers: z.array(ModifierSchema).optional(), label: optStr })
export type WeightedOutcome = z.infer<typeof WeightedOutcome>

/** A typed command on a choice: its own trigger words, an optional condition, and its own result (instead of the choice's). */
export const TypedCommand = Outcome.extend({ id: Id, keywords: z.array(z.string()), when: ConditionSchema.optional() })
export type TypedCommand = z.infer<typeof TypedCommand>

/** "Use an item": which item(s) (or any item with a tag) do this; anything else falls to `otherwise`. */
export const UseItemRoute = Outcome.extend({ itemIds: z.array(Id).optional(), itemTag: optStr, consume: z.boolean().optional() })
export type UseItemRoute = z.infer<typeof UseItemRoute>
export const UseItem = z.object({ routes: z.array(UseItemRoute), otherwise: Outcome.optional() })
export type UseItem = z.infer<typeof UseItem>

/** One row of a "depends on" result: if `when` holds, go to `to` (first true row wins). */
export const BranchRoute = Outcome.extend({ when: ConditionSchema, label: optStr })
export type BranchRoute = z.infer<typeof BranchRoute>

export const Resolution = z.discriminatedUnion('type', [
  z.object({ type: z.literal('goto'), to: NodeRef, text: optStr }), // text: shown when taken; a pop-up card when it stays here
  z.object({ type: z.literal('check'), chance: ChanceSchema, success: Outcome, failure: Outcome }),
  z.object({ type: z.literal('weighted'), outcomes: z.array(WeightedOutcome).min(1) }),
  z.object({ type: z.literal('branch'), routes: z.array(BranchRoute).min(1), otherwise: Outcome }),
])
export type Resolution = z.infer<typeof Resolution>

/** Every outcome a result can pick, with its path inside the choice (for the validator and walker). */
export function resolutionOutcomes(r: Resolution): (Outcome & { seg: string })[] {
  switch (r.type) {
    case 'goto':
      return [{ to: r.to, text: r.text, seg: '.resolution' }]
    case 'check':
      return [
        { ...r.success, seg: '.resolution.success' },
        { ...r.failure, seg: '.resolution.failure' },
      ]
    case 'weighted':
      return r.outcomes.map((o, k) => ({ ...o, seg: `.resolution.outcomes[${k}]` }))
    case 'branch':
      return [...r.routes.map((o, k) => ({ ...o, seg: `.resolution.routes[${k}]` })), { ...r.otherwise, seg: '.resolution.otherwise' }]
  }
}

export const TakenBy = z.union([z.enum(['one', 'group', 'some']), z.object({ min: z.number().int().min(1), max: z.number().int().min(1) })])
export type TakenBy = z.infer<typeof TakenBy>

export const Choice = z.object({
  id: Id,
  label: z.string(),
  visibleIf: ConditionSchema.optional(), // hidden when false
  enabledIf: ConditionSchema.optional(), // shown but locked when false
  lockedText: optStr, // e.g. "Requires the Iron Key"; editor can auto-generate from enabledIf
  /**
   * How a failed enabledIf is shown (default: settings.defaultGateDisplay):
   * - showReason: locked button + reason
   * - hideReason: locked button, just "Locked"
   * - hidden: the choice doesn't appear at all
   * - tryAndFail: looks like a normal choice; taking it while the gate fails runs gateFailOutcome
   *   (default: stay here with the message lockedText ?? "That didn't work.")
   */
  gateDisplay: z.enum(['showReason', 'hideReason', 'hidden', 'tryAndFail']).optional(),
  gateFailOutcome: Outcome.optional(),
  fromBeat: z.number().int().min(0).optional(), // first slide index at which this choice appears (default: the last slide)
  once: z.boolean().optional(), // disappears after it's taken (per run); great with '$stay' for exploring
  /**
   * UI grouping. 'explore' choices are shown in a separate "Look around" section (examine objects,
   * search, read). Default: 'explore' when the resolution's every target is '$stay', otherwise 'action'.
   * Room state for multi-step exploration lives in node tags (e.g. set 'drawer-open' on currentNode,
   * and a second explore choice has visibleIf hasTag currentNode drawer-open).
   */
  kind: z.enum(['action', 'explore']).optional(),
  ghostAllowed: z.boolean().optional(),
  takenBy: TakenBy.optional(), // default 'one'
  actorFilter: ConditionSchema.optional(), // evaluated per candidate with `self`
  effects: z.array(EffectSchema).optional(), // applied before resolution
  afterEffects: z.array(EffectSchema).optional(), // after the result is decided, before arriving (whichever way it went)
  resolution: Resolution,
  encounterRoll: z.object({ poolId: Id, chance: ChanceSchema }).optional(),
  showOdds: z.enum(['shown', 'hidden']).optional(), // overrides campaign default
  /** Secret: players never see it (the DM does). Players find it by typing one of its trigger words ("play piano"). */
  secret: z.boolean().optional(),
  keywords: z.array(z.string()).optional(), // trigger words / phrases for typed commands; work on any choice
  staysFound: z.boolean().optional(), // a secret, once found by typing, shows as a normal choice from then on
  commands: z.array(TypedCommand).optional(), // typed command groups: different words → different results
  useItem: UseItem.optional(), // players pick something they carry; only the items set up here do anything
  revealDestination: z.boolean().optional(), // once the party has been to where it goes, show "→ <scene>" under the label
  visitedLabel: optStr, // label to use once the party has been to where it goes
})
export type Choice = z.infer<typeof Choice>

/**
 * A beat ("slide") inside a node. Slide 0 is the node's own text + onEnter (run on arrival).
 * Slides 1..n are node.beats; the DM (or player) clicks Continue to advance. Each beat's effects run
 * when it is reached, so a room can be described first and its event happen on the next click.
 */
export const Beat = z.object({
  id: Id,
  text: z.string(),
  effects: z.array(EffectSchema).optional(),
  showIf: ConditionSchema.optional(), // skipped (and its effects not run) when false at the moment it would be reached
})
export type Beat = z.infer<typeof Beat>

/**
 * A procedurally generated dungeon behind a scene (any scene with `dungeon` set; the start scene too).
 * At run start the engine builds the floors from this config and the run's seed (or `seed` for a fixed layout):
 * ordinary scenes + choices ("Go north"), fight encounters, loot, traps, shrines, stairs, a boss. See engine/dungeon.ts.
 */
const W = z.number().min(0).optional()
export const DungeonConfig = z.object({
  name: optStr, // e.g. "The Sunken Crypt" (defaults to the scene title)
  theme: z.enum(['dungeon', 'crypt', 'cave', 'sewer']).optional(),
  floors: z.number().int().min(1).max(20),
  roomsPerFloor: z.object({ min: z.number().int().min(2), max: z.number().int().min(2) }),
  rooms: z.object({ empty: W, monster: W, treasure: W, trap: W, shrine: W }).optional(), // weights (defaults 3/4/2/1/1)
  enemies: z.array(z.object({ enemyId: Id, weight: W, fromFloor: z.number().int().min(1).optional() })),
  enemiesPerRoom: z.object({ min: z.number().int().min(1), max: z.number().int().min(1) }).optional(), // default 1–2
  moreEnemiesEvery: z.number().int().min(1).optional(), // +1 enemy per room every N floors (default 2)
  boss: z.object({ enemyId: Id, minions: z.array(z.object({ enemyId: Id, count: z.number().int().min(1) })).optional() }).optional(),
  loot: z.array(z.object({ itemId: Id, weight: W, fromFloor: z.number().int().min(1).optional() })).optional(),
  gold: z.object({ currencyId: Id, min: z.number().int().min(0), max: z.number().int().min(0), perFloor: z.number().int().min(0).optional() }).optional(),
  trapDamage: AmountSchema.optional(), // default 2–4
  trapAvoidStat: optStr, // +5% per point above 3 to spot a trap (default: the defense stat)
  trapAvoidChance: z.number().min(0).max(100).optional(), // default 40
  shrineHeal: z.number().int().min(0).optional(), // default 5, every hero in the group
  fleeChance: z.number().min(0).max(100).optional(), // default 50; 0 = can't flee
  onWipe: z.enum(['gameOver', 'expelled']).optional(), // expelled: wake up outside at 1 HP (default gameOver)
  exitTo: optStr, // scene after leaving through the bottom; omitted: a generated victory ending
  seed: z.number().int().optional(), // same dungeon every run
  descriptions: z.record(z.string(), z.array(z.string())).optional(), // custom lines per room kind (empty, monster, treasure, trap, shrine, stairs, entrance, boss)
})
export type DungeonConfig = z.infer<typeof DungeonConfig>

/** Set on scenes the dungeon generator made (map + debugging). Never authored. */
export const GeneratedRoom = z.object({
  dungeonId: Id,
  floor: z.number().int(),
  x: z.number().int(),
  y: z.number().int(),
  kind: z.enum(['entrance', 'empty', 'monster', 'treasure', 'trap', 'shrine', 'stairs', 'boss']),
  links: z.array(Id),
})
export type GeneratedRoom = z.infer<typeof GeneratedRoom>

export const NodeType = z.enum(['start', 'story', 'encounter', 'ending'])
export type NodeType = z.infer<typeof NodeType>

export const StoryNode = z.object({
  id: Id,
  type: NodeType,
  title: z.string(),
  hideTitle: z.boolean().optional(), // players don't see the title (the DM does)
  text: z.string(), // plain text in v1; may contain {placeholders} (see engine/text.ts)
  position: z.object({ x: z.number(), y: z.number() }),
  tags: z.array(TagInstance),
  onEnter: z.array(EffectSchema).optional(), // runs on arrival, with slide 0 (the node text)
  beats: z.array(Beat).optional(), // further slides, advanced with Continue
  shopId: optStr, // a merchant is open here
  choices: z.array(Choice),
  triggers: z.array(TriggerSchema).optional(), // active while the active group is here
  ending: z.object({ kind: z.enum(['victory', 'defeat', 'neutral']) }).optional(),
  dungeon: DungeonConfig.optional(), // this scene is a dungeon entrance (engine/dungeon.ts)
  generated: GeneratedRoom.optional(), // made by the dungeon generator
})
export type StoryNode = z.infer<typeof StoryNode>

export const EnemyGroup = z.object({
  enemyId: Id,
  count: z.union([z.number().int().min(0), z.object({ min: z.number().int(), max: z.number().int() })]),
  countModifiers: z.array(z.object({ when: ConditionSchema, add: z.number().int() })).optional(),
})
export type EnemyGroup = z.infer<typeof EnemyGroup>

/** How a 'combat' encounter ends. Each outcome is an Outcome (effects + where to go; usually '$return'). */
export const CombatSpec = z.object({
  victory: Outcome,
  defeat: Outcome.optional(), // omitted: normal death / game-over rules apply
  flee: z.object({ chance: ChanceSchema, outcome: Outcome, fledTag: optStr }).optional(), // omitted: can't flee
  enemiesFirst: z.boolean().optional(), // ambush: enemies act before the first hero round
  style: z.enum(['classic', 'dodge']).optional(), // dodge: enemy attacks are Undertale-style dodge rounds (mini-game)
  attack: z.enum(['roll', 'timing']).optional(), // timing: heroes play a strike bar (accuracy → damage) instead of rolling to hit
  pacifist: Outcome.optional(), // every enemy spared, none killed (falls back to victory)
  intro: optStr,
})
export type CombatSpec = z.infer<typeof CombatSpec>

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
  resolution: z.enum(['probabilistic', 'combat']), // 'combat' = round-based fight (engine/combat.ts) using `combat`
  combat: CombatSpec.optional(),
  triggers: z.array(TriggerSchema).optional(), // active while this encounter is active
})
export type EncounterEntry = z.infer<typeof EncounterEntry>

export const EncounterPool = z.object({ id: Id, name: z.string(), description: optStr, entries: z.array(EncounterEntry) })
export type EncounterPool = z.infer<typeof EncounterPool>

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export const CampaignSettings = z.object({
  inventoryMode: z.enum(['shared', 'individual']),
  partyMode: z.enum(['together', 'allowSplit']),
  defaultShowOdds: z.enum(['shown', 'hidden']),
  defaultGateDisplay: z.enum(['showReason', 'hideReason', 'hidden', 'tryAndFail']).optional(), // default showReason
  healthEnabled: z.boolean(),
  defaultMaxHp: z.number().int().min(1),
  deathAtZeroHealth: z.boolean(),
  ghostsEnabled: z.boolean(),
  gameOverNodeId: optStr,
  allowPlayerCharacterCreation: z.boolean(), // players may make characters from classes (phones, play screen)
  creationPoints: z.number().int().min(0).optional(), // bonus stat points to spend when making a character (default 3)
  playersNameCharacters: z.boolean().optional(), // each player names the character they play
  defaultChanceMin: z.number(), // default 0
  defaultChanceMax: z.number(), // default 100
  reactionDepthLimit: z.number().int().min(1), // default 10
  mood: z.enum(['default', 'haunted']).optional(), // look while it's being played (DM screen, phones, TV)
  combat: z
    .object({
      baseHitChance: z.number().optional(), // default 60
      perStatPoint: z.number().optional(), // default 5 (% per point of attack stat over defense stat)
      minChance: z.number().optional(), // default 5
      maxChance: z.number().optional(), // default 95
      attackStat: optStr, // default first stat, e.g. STR
      defenseStat: optStr, // default second stat, e.g. DEX
      unarmedDamage: AmountSchema.optional(), // default 1–2
      enemyDamage: AmountSchema.optional(), // default 1–3
    })
    .optional(),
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
  defaultChanceMin: 0,
  defaultChanceMax: 100,
  reactionDepthLimit: 10,
}

/** The result's outcomes plus every typed command's (paths inside the choice). */
export function choiceOutcomes(c: { resolution: Resolution; commands?: TypedCommand[]; useItem?: UseItem }): (Outcome & { seg: string })[] {
  return [
    ...resolutionOutcomes(c.resolution),
    ...(c.commands ?? []).map((o, k) => ({ ...o, seg: `.commands[${k}]` })),
    ...(c.useItem?.routes ?? []).map((o, k) => ({ ...o, seg: `.useItem.routes[${k}]` })),
    ...(c.useItem?.otherwise ? [{ ...c.useItem.otherwise, seg: '.useItem.otherwise' }] : []),
  ]
}
