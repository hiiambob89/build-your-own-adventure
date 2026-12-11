/**
 * Build the initial RunState for an adventure.
 */
import { SAVE_SCHEMA_VERSION, type Adventure, type CharacterDef, type CharacterState, type CreateRunOptions, type RunState, type TagInstance } from '../schema'
import { indexAdventure, log, type EngineContext } from './context'
import { hashAdventure } from './hash'
import { runToRest } from './applyAction'
import { emit } from './events'
import { enterNode } from './lifecycle'
import { applyScatter } from './lore'
import { createRng } from './rng'

/** Tags with a starting value, as instances (a value only when the tag has a number). */
function startingTags(adventure: Adventure, scope: 'game' | 'character'): TagInstance[] {
  return adventure.tags.filter((t) => t.start !== undefined && t.scopes.includes(scope)).map((t) => (t.hasValue ? { tagId: t.id, value: Math.trunc(t.start!) } : { tagId: t.id }))
}

function mergeTags(a: TagInstance[], b: TagInstance[]): TagInstance[] {
  const m = new Map<string, TagInstance>()
  for (const t of [...a, ...b]) m.set(t.tagId, { ...t })
  return [...m.values()]
}

/**
 * A CharacterState from a premade/created CharacterDef: class base stats → def overrides, starting items/money
 * (into the shared bag/purse in shared mode), max HP, merged tags.
 */
export function buildCharacter(adventure: Adventure, ch: CharacterDef, joinOrder: number, sharedItems: Record<string, number>, sharedMoney: Record<string, number>): CharacterState {
  const settings = adventure.settings
  const cls = ch.classId ? adventure.classes.find((c) => c.id === ch.classId) : undefined
  const stats: Record<string, number> = {}
  for (const sd of adventure.stats) stats[sd.id] = ch.stats[sd.id] ?? cls?.baseStats[sd.id] ?? sd.default
  for (const [k, v] of Object.entries(ch.stats)) stats[k] ??= v
  const items: Record<string, number> = {}
  const target = settings.inventoryMode === 'individual' ? items : sharedItems
  for (const st of [...(cls?.startingItems ?? []), ...ch.items]) target[st.itemId] = (target[st.itemId] ?? 0) + st.qty
  const money: Record<string, number> = {}
  const purse = settings.inventoryMode === 'individual' ? money : sharedMoney
  for (const src of [cls?.startingMoney ?? {}, ch.money ?? {}]) for (const [k, v] of Object.entries(src)) purse[k] = (purse[k] ?? 0) + v
  const max = ch.maxHp ?? cls?.baseMaxHp ?? settings.defaultMaxHp
  return {
    id: ch.id,
    name: ch.name,
    ...(ch.classId ? { classId: ch.classId } : {}),
    stats,
    ...(settings.healthEnabled ? { hp: { current: max, max } } : {}),
    tags: mergeTags(mergeTags(startingTags(adventure, 'character'), cls?.startingTags ?? []), ch.tags),
    items,
    ...(settings.inventoryMode === 'individual' && Object.keys(money).length ? { money } : {}),
    joinOrder,
  }
}

export function createRun(adventure: Adventure, options: CreateRunOptions = {}): RunState {
  const idx = indexAdventure(adventure)
  const seed = (options.seed ?? Date.now()) >>> 0
  const characters: Record<string, CharacterState> = {}
  const sharedItems: Record<string, number> = {}
  const sharedMoney: Record<string, number> = {}
  adventure.characters.forEach((ch, i) => {
    characters[ch.id] = buildCharacter(adventure, ch, i, sharedItems, sharedMoney)
  })
  const startNodeId = options.startNodeId ?? idx.startNodeId ?? adventure.nodes[0]?.id ?? 'missing-start'
  const charIds = adventure.characters.map((c) => c.id)
  let state: RunState = {
    schemaVersion: SAVE_SCHEMA_VERSION,
    kind: 'save',
    adventureId: adventure.id,
    adventureHash: hashAdventure(adventure),
    mode: options.mode ?? 'normal',
    rng: { seed, state: seed },
    seq: 0,
    gameTags: startingTags(adventure, 'game'),
    nodeTags: {},
    entryTags: {},
    poolTags: {},
    characters,
    sharedItems,
    ...(Object.keys(sharedMoney).length ? { sharedMoney } : {}),
    groups: [{ id: 'g1', characterIds: charIds, nodeId: startNodeId, returnStack: [] }],
    activeGroupId: 'g1',
    currentActorIds: charIds.slice(0, 1),
    usedUniqueEncounters: [],
    encounterStack: [],
    execStack: [],
    status: 'playing',
    log: [],
  }
  if (options.stateOverrides) state = { ...state, ...structuredClone(options.stateOverrides) }

  const ctx: EngineContext = { idx, state, rng: createRng(seed), actor: 'system', actionType: 'startRun' }
  log(ctx, { kind: 'system', message: `Started "${adventure.title}".` })
  if (options.startNodeId) {
    const n = idx.nodes.get(options.startNodeId)
    log(ctx, { kind: 'system', message: `Test run from "${n?.title ?? options.startNodeId}".` })
  }
  applyScatter(ctx)
  enterNode(ctx, 'g1', startNodeId, true, { silent: true })
  emit(ctx, 'gameStart')
  runToRest(ctx)
  ctx.state.rng.state = ctx.rng.getState()
  return ctx.state
}
