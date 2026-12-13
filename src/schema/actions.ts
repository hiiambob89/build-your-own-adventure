/**
 * Every change to a run is an Action passed to engine/applyAction.
 * UI code never mutates RunState directly.
 */
import { z } from 'zod'
import { Id, TagInstance } from './common'
import { PendingOverride, RunState } from './run'

/** Partial edits a DM can make live. Each field is optional; applied in order listed. */
export const StatePatch = z.object({
  characters: z
    .record(
      z.string(),
      z.object({
        stats: z.record(z.string(), z.number()).optional(),
        hp: z.object({ current: z.number().int().optional(), max: z.number().int().optional() }).optional(),
        tags: z.array(TagInstance).optional(), // replaces the tag list
        items: z.record(z.string(), z.number().int()).optional(), // replaces the inventory
        money: z.record(z.string(), z.number().int()).optional(), // replaces the wallet
      }),
    )
    .optional(),
  sharedItems: z.record(z.string(), z.number().int()).optional(),
  sharedMoney: z.record(z.string(), z.number().int()).optional(),
  gameTags: z.array(TagInstance).optional(),
  nodeTags: z.record(z.string(), z.array(TagInstance)).optional(),
  groups: z.array(z.object({ id: Id, characterIds: z.array(Id) })).optional(),
})
export type StatePatch = z.infer<typeof StatePatch>

export const Action = z.discriminatedUnion('type', [
  z.object({ type: z.literal('setActingCharacter'), characterId: Id }),
  z.object({ type: z.literal('renameCharacter'), characterId: Id, name: z.string().max(40) }), // a player names their character
  z.object({ type: z.literal('advanceBeat') }), // Continue: next slide in the active group's node
  z.object({ type: z.literal('takePlacement'), placementId: z.string() }), // pick up a scattered note/item in this room
  z.object({ type: z.literal('readItem'), characterId: Id, itemId: Id }), // read a note item
  z.object({ type: z.literal('buyItem'), shopId: Id, itemId: Id, characterId: Id, qty: z.number().int().min(1) }),
  z.object({ type: z.literal('sellItem'), shopId: Id, itemId: Id, characterId: Id, qty: z.number().int().min(1) }),
  z.object({ type: z.literal('takeChoice'), choiceId: Id, actorIds: z.array(Id).optional(), itemId: Id.optional() }), // itemId: what they picked for a "use an item" choice
  z.object({ type: z.literal('minigameStart'), resumeToken: z.string() }), // the DM starts a mini-game that waits for them
  z.object({ type: z.literal('tryCommand'), text: z.string().max(200), actorIds: z.array(Id).optional() }), // typed: "play piano"
  z.object({ type: z.literal('useItem'), characterId: Id, itemId: Id }),
  z.object({ type: z.literal('transferItem'), fromCharacterId: Id, toCharacterId: Id, itemId: Id, qty: z.number().int().min(1) }),
  z.object({ type: z.literal('splitParty'), characterIds: z.array(Id).min(1) }),
  z.object({ type: z.literal('switchGroup'), groupId: Id }),
  z.object({ type: z.literal('provideInput'), resumeToken: z.string(), characterIds: z.array(Id) }),
  z.object({ type: z.literal('minigameResult'), resumeToken: z.string(), success: z.boolean(), score: z.number().min(0).max(1000), playerId: Id.optional() }), // playerId: whose result, in an everyone-at-once game
  z.object({
    type: z.literal('combatAct'),
    actorId: Id,
    act: z.enum(['attack', 'ability', 'defend', 'flee', 'item', 'act', 'spare']),
    actId: Id.optional(), // for 'act': which of the enemy's ACT options
    abilityId: Id.optional(),
    itemId: Id.optional(),
    targetIds: z.array(Id).optional(),
    power: z.number().min(0).max(1).optional(), // a timing attack: how close to the centre the strike landed (1 = dead centre)
  }),
  z.object({ type: z.literal('combatEndTurn') }),
  z.object({
    type: z.literal('addCharacter'), // DM any time; players when settings.allowPlayerCharacterCreation
    id: Id.optional(),
    name: z.string().min(1).max(40),
    classId: Id.optional(),
    bonus: z.record(z.string(), z.number().int().min(0)).optional(), // extra stat points (≤ settings.creationPoints in total)
  }), // DM: skip remaining heroes, enemies act now
  z.object({ type: z.literal('resolveCombatManually'), outcomeIndex: z.number().int() }),
  // ---- DM only ----
  z.object({ type: z.literal('dmForceRoll'), override: PendingOverride }),
  z.object({ type: z.literal('dmJump'), groupId: Id, nodeId: Id, runOnEnter: z.boolean() }),
  z.object({ type: z.literal('dmEditState'), patch: StatePatch }),
  z.object({ type: z.literal('dmSetMode'), mode: z.enum(['normal', 'dm']) }),
  z.object({ type: z.literal('dmSetConfirmTargets'), on: z.boolean() }),
])
export type Action = z.infer<typeof Action>

/** Actions only allowed in DM mode / for the DM role. */
export const DM_ACTIONS: ReadonlySet<Action['type']> = new Set(['dmForceRoll', 'dmJump', 'dmEditState', 'dmSetConfirmTargets'])

/**
 * Not actions: these are handled outside the reducer by the store.
 * - startRun: engine/createRun(adventure, options) builds the initial RunState
 * - undo/redo: store keeps a stack of past RunStates (cap ~200)
 */
export type CreateRunOptions = {
  seed?: number
  mode?: 'normal' | 'dm'
  startNodeId?: string // 'play from here'
  stateOverrides?: Partial<Pick<RunState, 'characters' | 'gameTags' | 'sharedItems'>>
}
