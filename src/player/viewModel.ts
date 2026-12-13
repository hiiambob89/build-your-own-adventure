/**
 * Pure view model for the play screens (player, DM, TV display). No React here, so it's easy to test.
 */
import {
  effectiveStatOf,
  getChoiceViews,
  getCombatView,
  getDungeonMap,
  type CombatView,
  type DungeonMapView,
  placementsHere,
  renderForView,
  shopHere,
  type ChoiceView,
  type PlacementView,
  type ShopView,
} from '../engine'
import type { Adventure, LogEntry, RunState, StoryNode, ChooseTargetInput, MinigameInput } from '../schema'

export interface CharacterView {
  id: string
  name: string
  className?: string
  hp?: { current: number; max: number }
  stats: { id: string; name: string; value: number; base: number }[]
  tags: { id: string; name: string; value?: number; kind: string }[]
  items: { id: string; name: string; qty: number; usable: boolean; readable: boolean }[]
  money: { id: string; label: string }[]
  dead: boolean
  ghost: boolean
  acting: boolean
  named: boolean // a player has named this character
  groupId: string
}

export interface PlayView {
  node: StoryNode
  isEncounter: boolean
  slides: string[] // node text, then the current beat's text (if any)
  moreBeats: boolean
  actions: ChoiceView[]
  explore: ChoiceView[]
  placements: PlacementView[]
  recent: LogEntry[]
  party: CharacterView[]
  groups: { id: string; nodeTitle: string; names: string[]; active: boolean }[]
  journal: { id: string; title: string; text: string; category: string }[]
  purse?: { id: string; label: string }[] // shared inventory: party purse
  sharedItems?: CharacterView['items']
  shop?: ShopView
  enemies: { name: string; count: number }[]
  combat?: CombatView
  dungeonMap?: DungeonMapView
  status: RunState['status']
  ending?: { title: string; kind: string; text: string }
  pendingInput?: ChooseTargetInput & { candidateNames: Record<string, string> }
  minigame?: MinigameInput & { playerName: string; seats: MinigameSeat[] }
  armed?: string
  fmtMoney: (p?: { currencyId: string; amount: number }) => string
}

const money = (adv: Adventure, m: Record<string, number> | undefined) =>
  Object.entries(m ?? {}).map(([id, amt]) => {
    const c = adv.currencies?.find((x) => x.id === id)
    return { id, label: c?.symbol ? `${amt}${c.symbol}` : `${amt} ${c?.name ?? id}` }
  })

function itemsView(adv: Adventure, inv: Record<string, number>): CharacterView['items'] {
  return Object.entries(inv)
    .filter(([, q]) => q > 0)
    .map(([id, qty]) => {
      const it = adv.items.find((i) => i.id === id)
      return { id, name: it?.name ?? id, qty, usable: !!(it?.onUse?.length || it?.consumable), readable: !!it?.readable }
    })
}

export function findNode(adv: Adventure, id: string): StoryNode | undefined {
  return adv.nodes.find((n) => n.id === id) ?? adv.pools.flatMap((p) => p.entries).find((e) => e.node.id === id)?.node
}

export function describeOverride(o: RunState['pendingOverride']): string | undefined {
  if (!o) return undefined
  switch (o.type) {
    case 'success':
      return 'Next roll: success'
    case 'failure':
      return 'Next roll: failure'
    case 'rollValue':
      return `Next roll: ${o.value}`
    case 'outcome':
      return `Next random pick: option ${o.index + 1}`
    case 'encounterEntry':
      return 'Next encounter: chosen'
    case 'noEncounter':
      return 'Next encounter: skipped'
  }
}

/** viewer: the characters this screen plays ('all' = the DM's / a shared screen). Whispers to others are left out. */
export function buildView(adv: Adventure, run: RunState, viewer: string[] | 'all' = 'all'): PlayView {
  const group = run.groups.find((g) => g.id === run.activeGroupId) ?? run.groups[0]
  const node = findNode(adv, group.nodeId) ?? { id: group.nodeId, type: 'story', title: '???', text: 'This scene no longer exists.', position: { x: 0, y: 0 }, tags: [], choices: [] }
  const beat = group.beat ?? 0
  const beats = node.beats ?? []
  const slides = [renderForView(adv, run, node.text)]
  if (beat > 0 && beats[beat - 1]) slides.push(renderForView(adv, run, beats[beat - 1].text))
  const views = run.status === 'playing' ? getChoiceViews(adv, run) : []
  const party: CharacterView[] = Object.values(run.characters)
    .filter((c) => !c.enemy)
    .sort((a, b) => a.joinOrder - b.joinOrder)
    .map((c) => {
      const tags = c.tags.map((t) => {
        const d = adv.tags.find((x) => x.id === t.tagId)
        return { id: t.tagId, name: d?.name ?? t.tagId, value: t.value, kind: d?.kind ?? 'plain' }
      })
      return {
        id: c.id,
        name: c.name,
        className: adv.classes.find((k) => k.id === c.classId)?.name,
        hp: c.hp,
        stats: adv.stats.map((s) => ({ id: s.id, name: s.name, base: c.stats[s.id] ?? s.default, value: effectiveStatOf(adv, run, c.id, s.id) })),
        tags: tags.filter((t) => t.id !== 'dead' && t.id !== 'ghost'),
        items: itemsView(adv, c.items),
        money: money(adv, c.money),
        dead: tags.some((t) => t.id === 'dead'),
        ghost: tags.some((t) => t.id === 'ghost'),
        acting: run.currentActorIds[0] === c.id,
        named: !!c.named,
        groupId: run.groups.find((g) => g.characterIds.includes(c.id))?.id ?? '',
      }
    })
  const shared = adv.settings.inventoryMode === 'shared'
  const enc = run.activeEncounter
  const endingNode = run.endingNodeId ? findNode(adv, run.endingNodeId) : undefined
  return {
    node,
    isEncounter: adv.pools.some((p) => p.entries.some((e) => e.node.id === node.id)),
    slides,
    moreBeats: beat < beats.length,
    actions: views.filter((v) => v.kind === 'action'),
    explore: views.filter((v) => v.kind === 'explore'),
    placements: run.status === 'playing' ? placementsHere(adv, run) : [],
    recent: run.log.filter(
      (l) => l.seq >= (run.turnStartSeq ?? 0) && !(l.kind === 'message' && slides.includes(l.message)) && (!l.detail?.whisperTo || viewer === 'all' || viewer.includes(l.detail.whisperTo)),
    ),
    party,
    groups: run.groups.map((g) => ({
      id: g.id,
      nodeTitle: findNode(adv, g.nodeId)?.title ?? g.nodeId,
      names: g.characterIds.map((id) => run.characters[id]?.name ?? id),
      active: g.id === run.activeGroupId,
    })),
    journal: (run.discoveredLore ?? [])
      .map((id) => adv.lore?.find((l) => l.id === id))
      .filter((l): l is NonNullable<typeof l> => !!l)
      .map((l) => ({ id: l.id, title: l.title, text: l.text, category: l.category ?? 'Notes' }))
      .reverse(),
    purse: shared ? money(adv, run.sharedMoney) : undefined,
    sharedItems: shared ? itemsView(adv, run.sharedItems) : undefined,
    shop: run.status === 'playing' ? shopHere(adv, run) : undefined,
    enemies: (enc?.enemies ?? []).filter((e) => e.count > 0).map((e) => ({ name: adv.enemies.find((x) => x.id === e.enemyId)?.name ?? e.enemyId, count: e.count })),
    combat: run.status === 'playing' || run.status === 'awaitingInput' ? getCombatView(adv, run) : undefined,
    dungeonMap: run.status === 'playing' || run.status === 'awaitingInput' ? getDungeonMap(adv, run) : undefined,
    status: run.status,
    ending:
      run.status === 'ended' || run.status === 'gameOver'
        ? {
            title: endingNode ? (endingNode.hideTitle ? 'The End' : endingNode.title) : 'Game over',
            kind: run.status === 'gameOver' ? 'defeat' : (endingNode?.ending?.kind ?? 'neutral'),
            text: endingNode ? renderForView(adv, run, endingNode.text) : 'The whole party has fallen.',
          }
        : undefined,
    pendingInput:
      run.pendingInput?.kind === 'chooseTarget'
        ? { ...run.pendingInput, candidateNames: Object.fromEntries(run.pendingInput.candidates.map((id) => [id, run.characters[id]?.name ?? id])) }
        : undefined,
    minigame: run.pendingInput?.kind === 'minigame' ? minigameView(run, run.pendingInput) : undefined,
    armed: describeOverride(run.pendingOverride),
    fmtMoney: (p) => (p ? money(adv, { [p.currencyId]: p.amount })[0].label : '—'),
  }
}

/** Log entries players should see (no odds numbers unless shown). */
/** What happened, worded for the table. Players never see roll numbers or bookkeeping; the DM (dm = true) sees every line in full. */
export function playerLog(entries: LogEntry[], dm = false): { text: string; kind: LogEntry['kind'] }[] {
  const out: { text: string; kind: LogEntry['kind'] }[] = []
  for (const l of entries) {
    if (l.kind === 'warning' || l.kind === 'override') continue
    if (l.kind === 'move' && l.message.startsWith('→')) continue
    if (dm) {
      // the DM's narration skips bookkeeping rolls (rule chances, which random option came up); the DM log keeps them.
      // The random-encounter check stays: the DM wants to know a fight was close.
      if (!(l.detail?.dmOnly && l.kind === 'roll' && l.detail.outcome !== 'success' && l.detail.outcome !== 'failure'))
        out.push({ text: l.detail?.whisperTo ? `🤫 ${l.detail.popup ?? 'Whisper'}: ${l.message}` : l.message, kind: l.kind })
      continue
    }
    if (l.detail?.dmOnly) continue
    if (l.kind === 'roll') {
      // the odds were on the choice before it was taken; afterwards players only need what happened
      if (l.detail?.outcome === 'success' || l.detail?.outcome === 'failure') {
        const said = l.detail.say ?? (l.detail.outcome === 'success' ? 'success' : 'failed')
        out.push({ text: `${l.message.split(':')[0]}: ${said[0].toUpperCase()}${said.slice(1)}${/[!?.]$/.test(said) ? '' : '.'}`, kind: l.kind })
      }
      continue
    }
    out.push({ text: l.detail?.whisperTo ? `🤫 ${l.detail.popup ?? 'Whisper'}: ${l.message}` : l.message, kind: l.kind })
  }
  return out
}

/** One player's place in a mini-game. An everyone-at-once game has one seat per player; each screen plays its own. */
export interface MinigameSeat {
  playerId: string
  playerName: string
  prompt: string // "Wren: The dart corridor"
  done?: { success: boolean }
}
function minigameView(run: RunState, p: MinigameInput): MinigameInput & { playerName: string; seats: MinigameSeat[] } {
  const name = (id: string) => run.characters[id]?.name ?? 'Someone'
  const label = p.playerIds ? p.prompt.replace(/^Everyone: /, '') : p.prompt.slice(p.prompt.indexOf(': ') + 2)
  const seats = (p.playerIds ?? [p.playerId]).map((id) => ({ playerId: id, playerName: name(id), prompt: p.playerIds ? `${name(id)}: ${label}` : p.prompt, done: p.results?.[id] ? { success: p.results[id].success } : undefined }))
  return { ...p, playerName: name(p.playerId), seats }
}
