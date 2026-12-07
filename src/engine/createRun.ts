/**
 * Build the initial RunState for an adventure.
 */
import { SAVE_SCHEMA_VERSION, type Adventure, type CharacterState, type CreateRunOptions, type RunState, type TagInstance } from '../schema'
import { indexAdventure, log, type EngineContext } from './context'
import { hashAdventure } from './hash'
import { runToRest } from './applyAction'
import { emit } from './events'
import { enterNode } from './lifecycle'
import { applyScatter } from './lore'
import { createRng } from './rng'

function mergeTags(a: TagInstance[], b: TagInstance[]): TagInstance[] {
  const m = new Map<string, TagInstance>()
  for (const t of [...a, ...b]) m.set(t.tagId, { ...t })
  return [...m.values()]
}

export function createRun(adventure: Adventure, options: CreateRunOptions = {}): RunState {
  const idx = indexAdventure(adventure)
  const settings = adventure.settings
  const seed = (options.seed ?? Date.now()) >>> 0
  const characters: Record<string, CharacterState> = {}
  const sharedItems: Record<string, number> = {}
  const sharedMoney: Record<string, number> = {}
  adventure.characters.forEach((ch, i) => {
    const cls = ch.classId ? idx.classes.get(ch.classId) : undefined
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
    characters[ch.id] = {
      id: ch.id,
      name: ch.name,
      ...(ch.classId ? { classId: ch.classId } : {}),
      stats,
      ...(settings.healthEnabled ? { hp: { current: max, max } } : {}),
      tags: mergeTags(cls?.startingTags ?? [], ch.tags),
      items,
      ...(settings.inventoryMode === 'individual' && Object.keys(money).length ? { money } : {}),
      joinOrder: i,
    }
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
    gameTags: [],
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
