/**
 * Shared engine plumbing: adventure index, the per-call context, logging, errors.
 */
import type {
  Adventure,
  CharacterDef,
  Choice,
  ClassDef,
  EncounterEntry,
  EncounterPool,
  EnemyDef,
  ItemDef,
  LogEntry,
  RunState,
  StatDef,
  StoryNode,
  TagDef,
} from '../schema'
import type { Rng } from './rng'

/** Fast lookups over an adventure. Build once per adventure (memoize by object identity). */
export interface AdventureIndex {
  adventure: Adventure
  nodes: Map<string, StoryNode> // includes encounter entry nodes
  choices: Map<string, { choice: Choice; node: StoryNode }> // includes choices inside encounter nodes
  stats: Map<string, StatDef>
  tags: Map<string, TagDef>
  classes: Map<string, ClassDef>
  characters: Map<string, CharacterDef>
  items: Map<string, ItemDef>
  enemies: Map<string, EnemyDef>
  pools: Map<string, EncounterPool>
  entries: Map<string, { entry: EncounterEntry; pool: EncounterPool }>
  /** encounter-entry node id -> entry id */
  entryByNodeId: Map<string, string>
  startNodeId: string | undefined
}

const indexCache = new WeakMap<Adventure, AdventureIndex>()

export function indexAdventure(adventure: Adventure): AdventureIndex {
  const cached = indexCache.get(adventure)
  if (cached) return cached
  const byId = <T extends { id: string }>(xs: T[]) => new Map(xs.map((x) => [x.id, x]))
  const nodes = byId(adventure.nodes)
  const choices = new Map<string, { choice: Choice; node: StoryNode }>()
  const entries = new Map<string, { entry: EncounterEntry; pool: EncounterPool }>()
  const entryByNodeId = new Map<string, string>()
  for (const pool of adventure.pools) {
    for (const entry of pool.entries) {
      entries.set(entry.id, { entry, pool })
      nodes.set(entry.node.id, entry.node)
      entryByNodeId.set(entry.node.id, entry.id)
    }
  }
  for (const node of nodes.values()) for (const choice of node.choices) choices.set(choice.id, { choice, node })
  const idx: AdventureIndex = {
    adventure,
    nodes,
    choices,
    stats: byId(adventure.stats),
    tags: byId(adventure.tags),
    classes: byId(adventure.classes),
    characters: byId(adventure.characters),
    items: byId(adventure.items),
    enemies: byId(adventure.enemies),
    pools: byId(adventure.pools),
    entries,
    entryByNodeId,
    startNodeId: adventure.nodes.find((n) => n.type === 'start')?.id,
  }
  indexCache.set(adventure, idx)
  return idx
}

/**
 * Everything an engine function needs during ONE applyAction call.
 * `state` is a DRAFT: applyAction structuredClones the input state once,
 * and helpers mutate the draft freely. The original input is never mutated.
 */
export interface EngineContext {
  idx: AdventureIndex
  state: RunState
  rng: Rng
  actor: 'player' | 'dm' | string
  actionType: string
  /** Groups that moved during this call (not serialized). Only moved groups can merge with others. */
  moved?: Set<string>
}

export function log(ctx: EngineContext, entry: Omit<LogEntry, 'seq' | 'actionType' | 'actor'>): void {
  ctx.state.log.push({ ...entry, seq: ctx.state.seq++, actionType: ctx.actionType, actor: ctx.actor })
}

/** Thrown for authoring bugs the engine can't recover from. User mistakes should log + no-op instead. */
export class EngineError extends Error {}

/** Placeholder for unimplemented engine pieces. The ticket id points into docs/PLAN.md. */
export function notImplemented(ticket: string): never {
  throw new EngineError(`Not implemented yet (ticket ${ticket})`)
}
