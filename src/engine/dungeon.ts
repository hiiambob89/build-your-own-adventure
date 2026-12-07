/**
 * Procedural dungeons. `withDungeons(adventure, runSeed)` returns a copy of the adventure in which every scene
 * with a `dungeon` config gets an "Enter the dungeon" choice and its floors exist as ordinary content:
 *
 *   - scenes (rooms) with "Go north/south/east/west" choices, on a grid built by a random walk (+ a few loops)
 *   - a fight encounter per monster room and a boss fight on the last floor (one generated pool per dungeon)
 *   - treasure (search once: gold + a weighted loot pick), traps (spot roll or damage), shrines (heal once)
 *   - stairs down; the last floor's exit leads to `exitTo` or a generated victory ending
 *
 * Generation is pure and deterministic: same adventure + seed → same dungeon, so a save only needs the run seed.
 * Room state lives in node tags (dg-seen / dg-cleared / dg-sprung) and the game tag dg-depth.
 * Nothing generated is ever written back to the adventure file; the editor never sees it.
 */
import type { Adventure, DungeonConfig, Effect, EncounterEntry, EncounterPool, GeneratedRoom, RunState, StoryNode, TagDef } from '../schema'
import { indexAdventure, type EngineContext } from './context'
import { createRng, type Rng } from './rng'
import { getTags } from './state'

export const DG_TAGS = { seen: 'dg-seen', cleared: 'dg-cleared', sprung: 'dg-sprung', depth: 'dg-depth' } as const
const DG_TAG_DEFS: TagDef[] = [
  { id: DG_TAGS.seen, name: 'Explored', kind: 'plain', scopes: ['node'], system: true },
  { id: DG_TAGS.cleared, name: 'Cleared', kind: 'plain', scopes: ['node'], system: true },
  { id: DG_TAGS.sprung, name: 'Trap sprung', kind: 'plain', scopes: ['node'], system: true },
  { id: DG_TAGS.depth, name: 'Dungeon floor', kind: 'plain', scopes: ['game'], hasValue: true, system: true },
]

const THEMES: Record<NonNullable<DungeonConfig['theme']>, { room: string[]; lines: Record<GeneratedRoom['kind'], string[]> }> = {
  dungeon: {
    room: ['Hall', 'Cell block', 'Guard room', 'Corridor', 'Storeroom', 'Chamber', 'Armory', 'Barracks'],
    lines: {
      entrance: ['Stone steps lead down into torchlit dark.', 'A heavy door groans shut behind you.'],
      empty: ['Old chains hang from the walls.', 'Dust, and the drip of water somewhere.', 'Broken crates and a cold firepit.', 'Scratch marks count days on the wall.'],
      monster: ['Something moves in the shadows.', 'Eyes glint in the dark.', 'A low growl echoes off the stone.'],
      treasure: ['A battered chest sits in the corner.', 'Something glitters among the rubble.'],
      trap: ['The floor stones here look newer than the rest.', 'A thin wire catches the torchlight.'],
      shrine: ['A small altar glows with a faint, warm light.', 'Candles burn before a worn statue.'],
      stairs: ['A stairway spirals further down.', 'Steps lead down into deeper dark.'],
      boss: ['A vast chamber. Something huge waits at its heart.'],
    },
  },
  crypt: {
    room: ['Ossuary', 'Tomb', 'Burial niche', 'Catacomb', 'Mausoleum', 'Chapel', 'Bone hall'],
    lines: {
      entrance: ['Cold air rises from the crypt below.', 'Names are carved on every step.'],
      empty: ['Skulls line the walls in neat rows.', 'Cobwebs drape an empty sarcophagus.', 'Faded murals of a funeral procession.', 'The silence presses on your ears.'],
      monster: ['Bones rattle and begin to stand.', 'A shape rises from a coffin.', 'The dead are not resting here.'],
      treasure: ['Grave goods lie beside a cracked coffin.', 'A reliquary glints in a niche.'],
      trap: ['The flagstones are etched with warding runes.', 'A tomb lid sits slightly ajar.'],
      shrine: ['A shrine to a forgotten saint still holds its blessing.', 'Holy water pools in a stone basin.'],
      stairs: ['Narrow steps descend to older tombs.', 'A shaft leads down into deeper graves.'],
      boss: ['The great tomb. Its occupant is awake.'],
    },
  },
  cave: {
    room: ['Cavern', 'Grotto', 'Tunnel', 'Hollow', 'Chasm ledge', 'Crystal cave', 'Underground pool'],
    lines: {
      entrance: ['The cave mouth swallows the daylight.', 'Cool, damp air flows out of the dark.'],
      empty: ['Stalactites drip in the dark.', 'Glowing moss lights the walls faintly.', 'Bats stir high overhead.', 'An underground stream gurgles past.'],
      monster: ['Something big shifts in the dark.', 'Bones crunch under your boots. Then something else moves.', 'A hiss echoes through the cavern.'],
      treasure: ['A dead adventurer’s pack lies here.', 'Ore glints in the rock, and something else beside it.'],
      trap: ['The ground here is cracked and loose.', 'Rocks overhead look ready to fall.'],
      shrine: ['A natural spring glows with soft blue light.', 'Someone carved a shrine into the rock long ago.'],
      stairs: ['A steep slope leads deeper underground.', 'A crack in the floor opens onto a lower cavern.'],
      boss: ['The cavern opens into a great lair.'],
    },
  },
  sewer: {
    room: ['Tunnel', 'Junction', 'Cistern', 'Overflow', 'Pump room', 'Grate', 'Drain'],
    lines: {
      entrance: ['A rusty ladder leads down into the sewers.', 'The stink hits you first.'],
      empty: ['Filthy water rushes past.', 'Rats scatter at your light.', 'Old pipes groan overhead.', 'Someone lived here once: a bedroll, a cold pot.'],
      monster: ['Something splashes in the dark water.', 'Red eyes. Lots of them.', 'A wet slithering sound comes closer.'],
      treasure: ['A smuggler’s stash, hidden behind a loose brick.', 'Coins glint in the muck.'],
      trap: ['A tripwire stretches across the walkway.', 'The walkway planks look rotten.'],
      shrine: ['Someone keeps a little shrine down here, candles still lit.', 'Clean water trickles from a carved fountain.'],
      stairs: ['A shaft drops to the older tunnels below.', 'Iron rungs lead further down.'],
      boss: ['The great cistern. Something lives in it.'],
    },
  },
}

const DIRS = [
  { dx: 0, dy: -1, name: 'north' },
  { dx: 1, dy: 0, name: 'east' },
  { dx: 0, dy: 1, name: 'south' },
  { dx: -1, dy: 0, name: 'west' },
] as const

function hashStr(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

function weighted<T>(rng: Rng, items: { item: T; weight: number }[]): T | undefined {
  const live = items.filter((x) => x.weight > 0)
  if (!live.length) return undefined
  return live[rng.weightedIndex(live.map((x) => x.weight))].item
}

const roomId = (d: string, f: number, i: number) => `dg-${d}-f${f}-r${i}`
const nodeTarget = (id: string) => ({ type: 'node' as const, nodeId: id })
const notTagged = (id: string, tagId: string) => ({ type: 'not' as const, condition: { type: 'hasTag' as const, target: nodeTarget(id), tagId } })

interface Cell {
  x: number
  y: number
  links: Set<number>
}

/** Random-walk grid layout: n connected cells, plus a few extra loops. */
function layout(rng: Rng, n: number): Cell[] {
  const cells: Cell[] = [{ x: 0, y: 0, links: new Set() }]
  const at = new Map<string, number>([['0,0', 0]])
  let guard = 0
  while (cells.length < n && guard++ < n * 50) {
    const from = rng.int(0, cells.length - 1)
    const d = DIRS[rng.int(0, 3)]
    const x = cells[from].x + d.dx
    const y = cells[from].y + d.dy
    const key = `${x},${y}`
    if (at.has(key)) continue
    const i = cells.length
    cells.push({ x, y, links: new Set([from]) })
    cells[from].links.add(i)
    at.set(key, i)
  }
  // extra loops between neighbours (15%)
  for (let i = 0; i < cells.length; i++)
    for (const d of DIRS) {
      const j = at.get(`${cells[i].x + d.dx},${cells[i].y + d.dy}`)
      if (j !== undefined && j > i && !cells[i].links.has(j) && rng.float() < 0.15) {
        cells[i].links.add(j)
        cells[j].links.add(i)
      }
    }
  return cells
}

function farthest(cells: Cell[]): number {
  const dist = new Map<number, number>([[0, 0]])
  const q = [0]
  while (q.length) {
    const c = q.shift()!
    for (const n of cells[c].links)
      if (!dist.has(n)) {
        dist.set(n, dist.get(c)! + 1)
        q.push(n)
      }
  }
  let best = 0
  for (const [i, d] of dist) if (d > (dist.get(best) ?? 0)) best = i
  return best
}

/** Generate one dungeon's scenes, pool and (maybe) ending. */
export function generateDungeon(adv: Adventure, entrance: StoryNode, runSeed: number): { nodes: StoryNode[]; pool: EncounterPool; ending?: StoryNode; enter: string } {
  const cfg = entrance.dungeon!
  const d = entrance.id
  const rng = createRng(hashStr(`${cfg.seed ?? runSeed}:${d}`))
  const theme = THEMES[cfg.theme ?? 'dungeon']
  const line = (kind: GeneratedRoom['kind']) => {
    const list = cfg.descriptions?.[kind]?.length ? cfg.descriptions[kind] : theme.lines[kind]
    return list[rng.int(0, list.length - 1)]
  }
  const name = cfg.name || entrance.title || 'The dungeon'
  const weights = { empty: 3, monster: 4, treasure: 2, trap: 1, shrine: 1, ...cfg.rooms }
  const enemyIds = new Set(adv.enemies.map((e) => e.id))
  const itemIds = new Set(adv.items.map((i) => i.id))
  const pool: EncounterPool = { id: `dg-${d}-pool`, name: `${name} (generated)`, entries: [] }
  const nodes: StoryNode[] = []
  const endingId = `dg-${d}-end`
  const outside = cfg.exitTo && adv.nodes.some((n) => n.id === cfg.exitTo) ? cfg.exitTo : endingId
  const fleeChance = cfg.fleeChance ?? 50
  const perRoom = cfg.enemiesPerRoom ?? { min: 1, max: 2 }
  const every = cfg.moreEnemiesEvery ?? 2

  const fight = (roomIdStr: string, floor: number, title: string, enemies: EncounterEntry['enemies'], fleeTo: string, boss = false): Effect[] => {
    const entryId = `${roomIdStr}-fight`
    pool.entries.push({
      id: entryId,
      name: `${title} (floor ${floor})`,
      weight: 0,
      node: { id: `${roomIdStr}-enc`, type: 'encounter', title: boss ? `${title}!` : title, text: line(boss ? 'boss' : 'monster'), position: { x: 0, y: 0 }, tags: [], choices: [] },
      enemies,
      resolution: 'combat',
      combat: {
        victory: { to: '$return', effects: [{ type: 'addTag', target: nodeTarget(roomIdStr), tagId: DG_TAGS.cleared }] },
        ...(cfg.onWipe === 'expelled' ? { defeat: { to: d, text: `You wake up outside ${name}, battered and bruised.` } } : {}),
        ...(fleeChance > 0 && !boss ? { flee: { chance: { base: fleeChance }, outcome: { to: fleeTo, text: 'You fall back the way you came.' } } } : {}),
      },
    })
    return [{ type: 'if', when: notTagged(roomIdStr, DG_TAGS.cleared), then: [{ type: 'triggerEncounter', poolId: pool.id, entryId }] }]
  }

  for (let f = 1; f <= cfg.floors; f++) {
    const n = Math.max(2, rng.int(cfg.roomsPerFloor.min, Math.max(cfg.roomsPerFloor.min, cfg.roomsPerFloor.max)))
    const cells = layout(rng, n)
    const stairs = farthest(cells)
    const last = f === cfg.floors
    const enemiesHere = cfg.enemies.filter((e) => enemyIds.has(e.enemyId) && (e.fromFloor ?? 1) <= f)
    const lootHere = (cfg.loot ?? []).filter((l) => itemIds.has(l.itemId) && (l.fromFloor ?? 1) <= f)
    const entranceId = roomId(d, f, 0)
    cells.forEach((cell, i) => {
      const id = roomId(d, f, i)
      let kind: GeneratedRoom['kind']
      if (i === 0) kind = 'entrance'
      else if (i === stairs) kind = last && cfg.boss && enemyIds.has(cfg.boss.enemyId) ? 'boss' : 'stairs'
      else
        kind =
          weighted<GeneratedRoom['kind']>(rng, [
            { item: 'empty', weight: weights.empty ?? 0 },
            { item: 'monster', weight: enemiesHere.length ? (weights.monster ?? 0) : 0 },
            { item: 'treasure', weight: weights.treasure ?? 0 },
            { item: 'trap', weight: weights.trap ?? 0 },
            { item: 'shrine', weight: weights.shrine ?? 0 },
          ]) ?? 'empty'
      const roomName = kind === 'entrance' ? (f === 1 ? 'Entrance' : 'Landing') : kind === 'stairs' ? 'Stairway' : kind === 'boss' ? 'The deepest chamber' : theme.room[rng.int(0, theme.room.length - 1)]
      const onEnter: Effect[] = [{ type: 'addTag', target: 'currentNode', tagId: DG_TAGS.seen }]
      const choices: StoryNode['choices'] = []
      // exits
      for (const j of [...cell.links].sort((a, b) => a - b)) {
        const o = cells[j]
        const dir = DIRS.find((x) => x.dx === o.x - cell.x && x.dy === o.y - cell.y)?.name ?? 'on'
        choices.push({ id: `${id}-go-${j}`, label: `Go ${dir}`, resolution: { type: 'goto', to: roomId(d, f, j) }, kind: 'action' })
      }
      if (kind === 'entrance') {
        onEnter.unshift({ type: 'addTag', target: 'game', tagId: DG_TAGS.depth, value: f })
        onEnter.unshift({ type: 'if', when: notTagged(id, DG_TAGS.seen), then: [{ type: 'message', text: f === 1 ? `You enter ${name}.` : `Floor ${f} of ${cfg.floors}.` }] })
        if (f === 1) choices.push({ id: `${id}-out`, label: `Leave ${name}`, resolution: { type: 'goto', to: d }, kind: 'action' })
      }
      if (kind === 'monster') {
        const extra = Math.floor((f - 1) / every)
        const groups: Record<string, number> = {}
        const count = rng.int(perRoom.min, Math.max(perRoom.min, perRoom.max)) + extra
        for (let k = 0; k < count; k++) {
          const e = weighted(rng, enemiesHere.map((x) => ({ item: x.enemyId, weight: x.weight ?? 1 })))
          if (e) groups[e] = (groups[e] ?? 0) + 1
        }
        const enemies = Object.entries(groups).map(([enemyId, c]) => ({ enemyId, count: c }))
        onEnter.push(...fight(id, f, roomName, enemies, entranceId))
      }
      if (kind === 'boss') {
        const enemies = [{ enemyId: cfg.boss!.enemyId, count: 1 }, ...(cfg.boss!.minions ?? []).filter((m) => enemyIds.has(m.enemyId))]
        onEnter.push(...fight(id, f, adv.enemies.find((e) => e.id === cfg.boss!.enemyId)?.name ?? 'Boss', enemies, entranceId, true))
      }
      if (kind === 'treasure') {
        const fx: Effect[] = []
        if (cfg.gold && (adv.currencies ?? []).some((c) => c.id === cfg.gold!.currencyId)) {
          const bonus = (cfg.gold.perFloor ?? 0) * (f - 1)
          fx.push({ type: 'giveMoney', target: 'initiator', currencyId: cfg.gold.currencyId, amount: { min: cfg.gold.min + bonus, max: Math.max(cfg.gold.min, cfg.gold.max) + bonus } })
        }
        if (lootHere.length) {
          const total = lootHere.reduce((a, l) => a + (l.weight ?? 1), 0)
          fx.push({
            type: 'random',
            note: 'Loot',
            options: [...lootHere.map((l) => ({ weight: l.weight ?? 1, effects: [{ type: 'giveItem' as const, target: 'initiator' as const, itemId: l.itemId, qty: 1 }] })), { weight: Math.max(1, Math.round(total / 3)), effects: [{ type: 'message' as const, text: 'Nothing else of value.' }] }],
          })
        }
        if (!fx.length) fx.push({ type: 'message', text: 'Empty. Someone got here first.' })
        choices.push({ id: `${id}-search`, label: 'Search the room', resolution: { type: 'goto', to: '$stay' }, kind: 'explore', once: true, effects: fx })
      }
      if (kind === 'trap') {
        const stat = cfg.trapAvoidStat ?? adv.settings.combat?.defenseStat ?? adv.stats[1]?.id ?? adv.stats[0]?.id
        onEnter.push({
          type: 'if',
          when: notTagged(id, DG_TAGS.sprung),
          then: [
            { type: 'addTag', target: 'currentNode', tagId: DG_TAGS.sprung },
            {
              type: 'roll',
              label: 'Spot the trap',
              chance: { base: cfg.trapAvoidChance ?? 40, modifiers: stat ? [{ type: 'perStatPoint', target: 'bestInGroup', statId: stat, perPoint: 5, above: 3, label: 'sharpest eyes' }] : [] },
              success: [{ type: 'message', text: 'You spot the trap and step around it.' }],
              failure: [
                { type: 'message', text: 'Click. The trap goes off!' },
                { type: 'damage', target: { type: 'select', pick: 'random', from: 'group' }, amount: cfg.trapDamage ?? { min: 2, max: 4 }, categories: ['trap'] },
              ],
            },
          ],
        })
      }
      if (kind === 'shrine') {
        choices.push({
          id: `${id}-pray`,
          label: 'Pray at the shrine',
          resolution: { type: 'goto', to: '$stay' },
          kind: 'explore',
          once: true,
          effects: [{ type: 'heal', target: { type: 'select', pick: 'all', from: 'group' }, amount: cfg.shrineHeal ?? 5 }, { type: 'message', text: 'Warmth washes over you.' }],
        })
      }
      if (kind === 'stairs') choices.push({ id: `${id}-down`, label: `Go down to floor ${f + 1}`, resolution: { type: 'goto', to: roomId(d, f + 1, 0) }, kind: 'action' })
      if (kind === 'stairs' && last) choices[choices.length - 1] = { id: `${id}-exit`, label: `Leave ${name}`, resolution: { type: 'goto', to: outside }, kind: 'action' }
      if (kind === 'boss') choices.push({ id: `${id}-exit`, label: `Leave ${name}`, resolution: { type: 'goto', to: outside }, kind: 'action' })
      nodes.push({
        id,
        type: 'story',
        title: `${roomName} · floor ${f}`,
        text: line(kind),
        position: { x: cell.x, y: cell.y },
        tags: [],
        onEnter,
        choices,
        generated: { dungeonId: d, floor: f, x: cell.x, y: cell.y, kind, links: [...cell.links].map((j) => roomId(d, f, j)) },
      })
    })
  }
  const ending: StoryNode | undefined =
    outside === endingId
      ? { id: endingId, type: 'ending', title: `Out of ${name}`, text: `You climb out of ${name} alive, after ${cfg.floors} floor${cfg.floors > 1 ? 's' : ''}.`, position: { x: 0, y: 0 }, tags: [], choices: [], ending: { kind: 'victory' } }
      : undefined
  return { nodes, pool, ending, enter: roomId(d, 1, 0) }
}

const cache = new WeakMap<Adventure, Map<number, Adventure>>()

/** The adventure with every dungeon generated for this run seed (cached; returns the input if it has no dungeons). */
export function withDungeons(adv: Adventure, runSeed: number): Adventure {
  const entrances = adv.nodes.filter((n) => n.dungeon && !n.generated)
  if (!entrances.length || adv.nodes.some((n) => n.generated)) return adv
  const bySeed = cache.get(adv) ?? new Map<number, Adventure>()
  cache.set(adv, bySeed)
  const hit = bySeed.get(runSeed)
  if (hit) return hit
  const out: Adventure = { ...adv, nodes: [...adv.nodes], pools: [...adv.pools], tags: [...adv.tags] }
  for (const t of DG_TAG_DEFS) if (!out.tags.some((x) => x.id === t.id)) out.tags.push(t)
  for (const e of entrances) {
    const g = generateDungeon(adv, e, runSeed)
    const i = out.nodes.findIndex((n) => n.id === e.id)
    out.nodes[i] = { ...e, choices: [{ id: `dg-${e.id}-enter`, label: `Enter ${e.dungeon!.name || 'the dungeon'}`, resolution: { type: 'goto', to: g.enter }, kind: 'action' }, ...e.choices] }
    out.nodes.push(...g.nodes)
    if (g.ending) out.nodes.push(g.ending)
    out.pools.push(g.pool)
  }
  bySeed.set(runSeed, out)
  return out
}

/** For a run: the playable adventure (dungeons generated from the run's seed). */
export const playableAdventure = (adv: Adventure, run: RunState) => withDungeons(adv, run.rng.seed)

// ---------------------------------------------------------------------------
// Map (DM screen + TV)
// ---------------------------------------------------------------------------

export interface DungeonMapView {
  name: string
  floor: number
  floors: number
  rooms: { id: string; x: number; y: number; kind: GeneratedRoom['kind']; seen: boolean; here: boolean; cleared: boolean; links: string[] }[]
}

/** The current floor's map if the active group is inside a generated dungeon (or one of its fights). */
export function getDungeonMap(adv: Adventure, run: RunState): DungeonMapView | undefined {
  const group = run.groups.find((g) => g.id === run.activeGroupId)
  if (!group) return undefined
  let here = adv.nodes.find((n) => n.id === group.nodeId)
  // inside a fight: the room is the top of the return stack
  if (!here?.generated) {
    const back = group.returnStack[group.returnStack.length - 1]
    here = back ? adv.nodes.find((n) => n.id === back) : undefined
  }
  const g = here?.generated
  if (!here || !g) return undefined
  const ctx: EngineContext = { idx: indexAdventure(adv), state: run, rng: createRng(1), actor: 'view', actionType: 'view' }
  const entrance = adv.nodes.find((n) => n.id === g.dungeonId)
  const has = (id: string, tag: string) => getTags(ctx, { scope: 'node', id }).some((t) => t.tagId === tag)
  const rooms = adv.nodes
    .filter((n) => n.generated?.dungeonId === g.dungeonId && n.generated.floor === g.floor)
    .map((n) => ({ id: n.id, x: n.generated!.x, y: n.generated!.y, kind: n.generated!.kind, seen: has(n.id, DG_TAGS.seen), here: n.id === here!.id, cleared: has(n.id, DG_TAGS.cleared), links: n.generated!.links }))
  return { name: entrance?.dungeon?.name || entrance?.title || 'Dungeon', floor: g.floor, floors: entrance?.dungeon?.floors ?? g.floor, rooms }
}

/** Sensible defaults for a new dungeon, using what the adventure already has. */
export function defaultDungeonConfig(adv: Adventure): DungeonConfig {
  const enemies = adv.enemies.slice(0, 4).map((e) => ({ enemyId: e.id }))
  const strongest = [...adv.enemies].sort((a, b) => (b.maxHp ?? 5) - (a.maxHp ?? 5))[0]
  const loot = adv.items.filter((i) => i.value || i.onUse?.length || i.damage).slice(0, 6).map((i) => ({ itemId: i.id }))
  const gold = adv.currencies?.[0]
  return {
    theme: 'dungeon',
    floors: 3,
    roomsPerFloor: { min: 6, max: 9 },
    enemies,
    ...(strongest ? { boss: { enemyId: strongest.id } } : {}),
    loot,
    ...(gold ? { gold: { currencyId: gold.id, min: 3, max: 10, perFloor: 3 } } : {}),
  }
}
