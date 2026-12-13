/**
 * The effect interpreter: an EXPLICIT STACK MACHINE over state.execStack.
 *
 * WHY (do not replace with recursion): a `choose` target must pause mid-chain, wait for a human
 * (possibly after a page reload or over the network) and resume exactly where it stopped.
 *
 * Frames: { effects, index, bindings, answer?, context }. Child frames get a COPY of the parent's
 * bindings; when a child is popped its bindings are merged back into the parent, so an `as` inside
 * an `if` is visible after it (and this survives JSON serialization).
 *
 * executeEffect returns:
 *   'next'   → runStack advances the frame's index
 *   'pushed' → executeEffect already advanced the index and pushed child frames
 *   'pause'  → waiting for human input; index not advanced (the same effect re-runs with frame.answer)
 */
import { clampToNextStage, maybeAdvanceStage } from './stages'
import { endRound, enemyTurn } from './combat'
import { BUILTIN_CATEGORIES, SYSTEM_TAGS, type Effect, type ExecFrame, type MinigameSpec } from '../schema'
import { evalAmount } from './amounts'
import { describeCondition, describeTarget, evaluate, type NameLookup } from './conditions'
import { log, type EngineContext } from './context'
import { movedAway, resolveChoice } from './choices'
import { insertEncounter } from './encounters'
import { emit } from './events'
import { enterNode, enterOrReturn, markDead, teleport } from './lifecycle'
import { placeThing, revealLore } from './lore'
import { pickWeighted, rollChance } from './odds'
import { applyAfterReactions, applyBeforeReactions, applyTargetedReactions } from './reactions'
import { activeGroup, baseStat, changeHp, changeItem, changeMoney, characterName, currencyLabel, moneyOf, getTagValue, inventoryOf, isDead, removeTag, setTag, type TagHolder } from './state'
import { resolveTarget, type Scope } from './targets'
import { renderText } from './text'

export type Step = 'next' | 'pushed' | 'pause'
export type RunResult = 'done' | 'paused'

const STEP_CAP = 10_000

export function frameScope(frame: ExecFrame): Scope {
  return { bindings: frame.bindings, selfId: frame.context.selfId, sourceIds: frame.context.sourceIds }
}

/** Push a new chain to run (does not run it). */
export function pushEffects(ctx: EngineContext, effects: Effect[], frame: Partial<Omit<ExecFrame, 'effects' | 'index'>> & { context?: Partial<ExecFrame['context']> } = {}): void {
  if (effects.length === 0) return
  ctx.state.execStack.push({ effects, index: 0, bindings: frame.bindings ?? {}, context: { reactionDepth: 0, ...frame.context } })
}

/** Child frame inheriting a copy of the parent's bindings and context. */
export function childFrame(parent: ExecFrame, effects: Effect[], context: Partial<ExecFrame['context']> = {}): ExecFrame {
  return { effects, index: 0, bindings: { ...parent.bindings }, context: { ...parent.context, ...context } }
}

/** Advance the parent and push frames so they run in the given order. */
export function pushAfter(ctx: EngineContext, parent: ExecFrame, frames: ExecFrame[]): Step {
  parent.index++
  for (let i = frames.length - 1; i >= 0; i--) if (frames[i].effects.length) ctx.state.execStack.push(frames[i])
  return 'pushed'
}

/** Run until the stack is empty or a pause happens. */
export function runStack(ctx: EngineContext): RunResult {
  const stack = ctx.state.execStack
  let steps = 0
  while (stack.length) {
    if (ctx.state.status === 'ended' || ctx.state.status === 'gameOver') {
      stack.length = 0
      return 'done'
    }
    if (++steps > STEP_CAP) {
      log(ctx, { kind: 'warning', message: 'Logic ran too long (possible infinite loop); stopped.' })
      stack.length = 0
      return 'done'
    }
    const frame = stack[stack.length - 1]
    if (frame.index >= frame.effects.length) {
      stack.pop()
      const parent = stack[stack.length - 1]
      if (parent && frame.bindings !== parent.bindings) Object.assign(parent.bindings, frame.bindings)
      continue
    }
    const r = executeEffect(ctx, frame.effects[frame.index], frame)
    if (r === 'pause') return 'paused'
    if (r === 'next') frame.index++
  }
  return 'done'
}

/** Categories for reactions: author categories + built-ins. */
export function categoriesOf(effect: Effect, targeted: boolean): string[] {
  const cats = new Set(effect.categories ?? [])
  const builtin: Partial<Record<Effect['type'], (typeof BUILTIN_CATEGORIES)[number]>> = {
    damage: 'damage',
    heal: 'heal',
    revive: 'revive',
    removeItem: 'itemLoss',
    giveItem: 'itemGain',
    addTag: 'tagAdd',
    removeTag: 'tagRemove',
    toggleTag: 'tagAdd',
    modifyStat: 'statChange',
    setStat: 'statChange',
  }
  const b = builtin[effect.type]
  if (b) cats.add(b)
  if (targeted) cats.add('targeted')
  return [...cats]
}

function names(ctx: EngineContext): NameLookup {
  return (kind, id) => {
    const i = ctx.idx
    const m =
      kind === 'stat' ? i.stats : kind === 'tag' ? i.tags : kind === 'item' ? i.items : kind === 'class' ? i.classes : kind === 'character' ? i.characters : kind === 'pool' ? i.pools : undefined
    if (m) return (m.get(id) as { name?: string } | undefined)?.name ?? id
    if (kind === 'node') return i.nodes.get(id)?.title ?? id
    if (kind === 'entry') return i.entries.get(id)?.entry.name ?? id
    if (kind === 'lore') return i.adventure.lore?.find((l) => l.id === id)?.title ?? id
    if (kind === 'currency') return i.adventure.currencies?.find((c) => c.id === id)?.name ?? id
    return id
  }
}

const tagName = (ctx: EngineContext, id: string) => ctx.idx.tags.get(id)?.name ?? id
const itemName = (ctx: EngineContext, id: string) => ctx.idx.items.get(id)?.name ?? id
const statName = (ctx: EngineContext, id: string) => ctx.idx.stats.get(id)?.name ?? id

function holderLabel(ctx: EngineContext, h: TagHolder): string {
  switch (h.scope) {
    case 'game':
      return 'The world'
    case 'character':
      return characterName(ctx, h.id)
    case 'node':
      return `"${ctx.idx.nodes.get(h.id)?.title ?? h.id}"`
    case 'encounterEntry':
      return `"${ctx.idx.entries.get(h.id)?.entry.name ?? h.id}"`
    case 'pool':
      return `"${ctx.idx.pools.get(h.id)?.name ?? h.id}"`
  }
}

type CharacterEffect = Extract<Effect, { type: 'addTag' | 'removeTag' | 'toggleTag' | 'modifyTag' | 'modifyStat' | 'setStat' | 'damage' | 'heal' | 'revive' | 'giveItem' | 'removeItem' | 'bind' }>

const AMOUNT_EFFECTS = new Set(['damage', 'heal', 'revive', 'modifyStat', 'setStat', 'giveItem', 'removeItem', 'modifyTag'])

function amountOf(ctx: EngineContext, e: CharacterEffect, scope: Scope, id?: string): number | undefined {
  switch (e.type) {
    case 'damage':
    case 'heal':
      return evalAmount(ctx, e.amount, scope, id)
    case 'revive':
      return evalAmount(ctx, e.hp, scope, id)
    case 'modifyStat':
    case 'modifyTag':
      return evalAmount(ctx, e.add, scope, id)
    case 'setStat':
      return evalAmount(ctx, e.value, scope, id)
    case 'giveItem':
    case 'removeItem':
      return evalAmount(ctx, e.qty, scope, id)
  }
  return undefined
}

/** A toggle, for one holder, becomes the add or remove it means right now (a tag with a number flips 0 ↔ 1). */
function untoggle(ctx: EngineContext, e: CharacterEffect, h: TagHolder): CharacterEffect {
  if (e.type !== 'toggleTag') return e
  const numbered = !!ctx.idx.adventure.tags.find((t) => t.id === e.tagId)?.hasValue
  const on = (getTagValue(ctx, h, e.tagId) ?? 0) !== 0
  if (on) return numbered ? { ...e, type: 'addTag', value: 0 } : { ...e, type: 'removeTag' }
  return { ...e, type: 'addTag', ...(numbered ? { value: 1 } : {}) }
}

/** Apply a tag effect to a non-character holder. */
function applyToHolder(ctx: EngineContext, e0: CharacterEffect, h: TagHolder, scope: Scope): void {
  const e = untoggle(ctx, e0, h)
  const label = holderLabel(ctx, h)
  const quiet = 'tagId' in e && !!ctx.idx.adventure.tags.find((t) => t.id === e.tagId)?.quiet
  const say: typeof log = quiet ? () => {} : log
  if (e.type === 'addTag') {
    if (!setTag(ctx, h, e.tagId, e.value)) return
    if (e.tagId.startsWith('dg-')) return // dungeon bookkeeping (explored, floor…): no log line
    say(ctx, { kind: 'effect', message: `${label} gains ${tagName(ctx, e.tagId)}${e.value !== undefined ? ` (${e.value})` : ''}.`, detail: { dmOnly: true } })
  } else if (e.type === 'removeTag') {
    if (removeTag(ctx, h, e.tagId)) say(ctx, { kind: 'effect', message: `${label} loses ${tagName(ctx, e.tagId)}.`, detail: { dmOnly: true } })
  } else if (e.type === 'modifyTag') {
    const before = getTagValue(ctx, h, e.tagId) ?? 0
    const after = before + (amountOf(ctx, e, scope) ?? 0)
    if (!setTag(ctx, h, e.tagId, after)) return
    say(ctx, { kind: 'effect', message: `${label}: ${tagName(ctx, e.tagId)} ${before} → ${after}.`, detail: { dmOnly: true } })
  } else {
    log(ctx, { kind: 'warning', message: `${e.type} can't target ${label}.` })
  }
}

/** Apply an effect to ONE character with a precomputed amount. No reactions here. */
export function applyRaw(ctx: EngineContext, e0: CharacterEffect, id: string, amount: number | undefined): void {
  const s = ctx.state
  const c = s.characters[id]
  if (!c) return
  const name = c.name
  const health = ctx.idx.adventure.settings.healthEnabled
  const h: TagHolder = { scope: 'character', id }
  const e = untoggle(ctx, e0, h)
  switch (e.type) {
    case 'damage': {
      if (!health || !c.hp) return log(ctx, { kind: 'effect', message: `${name} would take damage, but health is off.` })
      const before = c.hp.current
      // a boss with stages: HP stops at the next stage's threshold (no skipping a stage)
      const wanted = c.enemy ? clampToNextStage(ctx, id, before - (amount ?? 0)) : before - (amount ?? 0)
      const d = -changeHp(ctx, id, wanted - before)
      log(ctx, { kind: 'effect', message: `${name} takes ${d} damage (${before} → ${c.hp.current}).` })
      if (c.hp.current <= 0 && ctx.idx.adventure.settings.deathAtZeroHealth && !isDead(ctx, id)) markDead(ctx, id)
      if (c.enemy) maybeAdvanceStage(ctx, id)
      return
    }
    case 'heal': {
      if (!health || !c.hp) return
      if (isDead(ctx, id)) return log(ctx, { kind: 'effect', message: `${name} is dead and can't be healed.` })
      const before = c.hp.current
      const d = changeHp(ctx, id, amount ?? 0)
      log(ctx, { kind: 'effect', message: `${name} heals ${d} (${before} → ${c.hp.current}).` })
      return
    }
    case 'revive': {
      if (!isDead(ctx, id)) return log(ctx, { kind: 'effect', message: `${name} isn't dead.` })
      removeTag(ctx, h, SYSTEM_TAGS.dead)
      removeTag(ctx, h, SYSTEM_TAGS.ghost)
      delete c.deathSeq
      if (c.hp) c.hp.current = Math.min(c.hp.max, Math.max(1, amount ?? 1))
      log(ctx, { kind: 'effect', message: `${name} is revived${c.hp ? ` with ${c.hp.current} HP` : ''}.` })
      emit(ctx, 'characterRevived', { subjectId: id })
      return
    }
    case 'modifyStat':
    case 'setStat': {
      const before = baseStat(ctx, id, e.statId)
      let after = e.type === 'setStat' ? (amount ?? 0) : before + (amount ?? 0)
      const def = ctx.idx.stats.get(e.statId)
      if (def?.min !== undefined) after = Math.max(def.min, after)
      if (def?.max !== undefined) after = Math.min(def.max, after)
      c.stats[e.statId] = after
      log(ctx, { kind: 'effect', message: `${name}'s ${statName(ctx, e.statId)} ${before} → ${after}.` })
      return
    }
    case 'giveItem': {
      const d = changeItem(ctx, id, e.itemId, amount ?? 0)
      if (d) log(ctx, { kind: 'effect', message: `${name} gets ${d}× ${itemName(ctx, e.itemId)}.` })
      return
    }
    case 'removeItem': {
      const d = -changeItem(ctx, id, e.itemId, -(amount ?? 0))
      if (d) log(ctx, { kind: 'effect', message: `${name} loses ${d}× ${itemName(ctx, e.itemId)}.` })
      else log(ctx, { kind: 'effect', message: `${name} has no ${itemName(ctx, e.itemId)} to lose.` })
      return
    }
    case 'addTag': {
      if (e.tagId === SYSTEM_TAGS.dead) {
        if (!isDead(ctx, id)) markDead(ctx, id)
        return
      }
      setTag(ctx, h, e.tagId, e.value)
      log(ctx, { kind: 'effect', message: `${name} is now ${tagName(ctx, e.tagId)}${e.value !== undefined ? ` (${e.value})` : ''}.` })
      return
    }
    case 'removeTag': {
      if (removeTag(ctx, h, e.tagId)) {
        if (e.tagId === SYSTEM_TAGS.dead) delete c.deathSeq
        log(ctx, { kind: 'effect', message: `${name} is no longer ${tagName(ctx, e.tagId)}.` })
      }
      return
    }
    case 'modifyTag': {
      const before = getTagValue(ctx, h, e.tagId) ?? 0
      const after = before + (amount ?? 0)
      setTag(ctx, h, e.tagId, after)
      log(ctx, { kind: 'effect', message: `${name}'s ${tagName(ctx, e.tagId)} ${before} → ${after}.` })
      return
    }
    case 'bind':
      return
  }
}

/** Resolve, react, apply. Handles pauses for `choose`. */
function characterEffect(ctx: EngineContext, e: CharacterEffect, frame: ExecFrame): Step {
  const scope = frameScope(frame)
  const statHint = e.type === 'modifyStat' || e.type === 'setStat' ? e.statId : undefined
  const r = resolveTarget(ctx, e.target, scope, { purpose: 'effect', statHint, includeDead: e.type === 'revive', answer: frame.answer, confirmable: true })
  if (r.kind === 'needsInput') return pauseForInput(ctx, r)
  delete frame.answer
  if (r.kind === 'holders') {
    for (const h of r.holders) applyToHolder(ctx, e, h, scope)
    return 'next'
  }
  const depth = frame.context.reactionDepth
  const cats = categoriesOf(e, !!r.selected)
  let ids = r.ids
  if (r.selected && e.type !== 'bind') ids = applyTargetedReactions(ctx, e, cats, ids, r.remaining ?? [], depth)
  // removeItem from "anyone": take from the first holder only. Item effects in shared inventory apply once.
  if (e.type === 'removeItem' && e.target === 'anyInGroup') {
    const holder = ids.find((id) => (inventoryOf(ctx, id)[e.itemId] ?? 0) > 0)
    ids = holder ? [holder] : ids.slice(0, 1)
  }
  if ((e.type === 'giveItem' || e.type === 'removeItem') && ctx.idx.adventure.settings.inventoryMode === 'shared') ids = ids.slice(0, 1)
  if (e.as) frame.bindings[e.as] = ids
  if (e.type === 'bind') return 'next'
  if (ids.length === 0) {
    log(ctx, { kind: 'effect', message: `${summarizeEffect(e, names(ctx))}: no valid targets.` })
    return 'next'
  }
  const deferred: ExecFrame[] = []
  for (const id of ids) {
    let amount = AMOUNT_EFFECTS.has(e.type) ? amountOf(ctx, e, scope, id) : undefined
    const before = applyBeforeReactions(ctx, e, cats, id, amount, frame, deferred)
    if (before.type === 'blocked') continue
    if (before.type === 'redirected') {
      for (const rid of before.toIds) applyRaw(ctx, e, rid, AMOUNT_EFFECTS.has(e.type) ? amountOf(ctx, e, scope, rid) : undefined)
      continue
    }
    amount = before.amount ?? amount
    applyRaw(ctx, e, id, amount)
    applyAfterReactions(ctx, e, cats, id, frame, deferred)
  }
  if (deferred.length) return pushAfter(ctx, frame, deferred)
  return 'next'
}

function pauseForInput(ctx: EngineContext, r: Extract<ReturnType<typeof resolveTarget>, { kind: 'needsInput' }>): Step {
  ctx.state.pendingInput = {
    kind: 'chooseTarget',
    prompt: r.prompt,
    candidates: r.candidates,
    count: r.count,
    by: r.by,
    ...(r.preselected ? { preselected: r.preselected } : {}),
    resumeToken: String(ctx.state.seq),
  }
  ctx.state.status = 'awaitingInput'
  log(ctx, { kind: 'system', message: `Waiting: ${r.prompt}` })
  return 'pause'
}

export const MINIGAME_TITLES: Record<MinigameSpec['kind'], string> = {
  dodge: 'Dodge!',
  timing: 'Timing',
  memory: 'Memory',
  slide: 'Slide puzzle',
  lights: 'Lights out',
  riddle: 'Riddle',
  platform: 'Platformer',
}

/**
 * Mini-game: first pass resolves who plays and pauses (pendingInput kind 'minigame'); the minigameResult action stores
 * the result on the frame; the second pass applies dodge damage and runs the success/failure branch.
 */
function runMinigame(ctx: EngineContext, e: Extract<Effect, { type: 'minigame' }>, frame: ExecFrame, scope: Scope): Step {
  const s = ctx.state
  const label = e.label ?? MINIGAME_TITLES[e.game.kind]
  const r = frame.gameResult
  if (r) {
    frame.gameResult = undefined
    frame.awaitingGame = undefined
    const fx: Effect[] = []
    const who = s.characters[r.playerId]?.name ?? 'Someone'
    log(ctx, {
      kind: 'effect',
      message: `${who} · ${label}: ${r.success ? 'success' : 'failed'}${e.game.kind === 'dodge' ? ` (${r.score} hit${r.score === 1 ? '' : 's'})` : e.game.kind === 'platform' && r.score > 0 ? ` (${r.score} fall${r.score === 1 ? '' : 's'})` : ''}.`,
    })
    const perHit = e.game.kind === 'dodge' ? e.game.damagePerHit : e.game.kind === 'platform' ? e.game.damagePerFall : undefined
    let dmg = perHit && r.score > 0 ? r.score * perHit : 0
    if (!r.success && e.failDamage) dmg += e.failDamage
    if (s.combat?.defending.includes(r.playerId)) dmg = Math.floor(dmg / 2)
    if (dmg > 0 && s.characters[r.playerId]) fx.push({ type: 'damage', target: { type: 'character', characterId: r.playerId }, amount: dmg, categories: ['attack'] })
    if (e.everyone) {
      frame.gameAllOk = (frame.gameAllOk ?? true) && r.success
      // everyone else still to play: next one up (after this player's damage lands)
      const next = (frame.gameQueue ?? []).filter((id) => s.characters[id] && !isDead(ctx, id))
      if (next.length) {
        frame.gameQueue = next
        // their damage first, then come back to this effect for the next player
        return fx.length ? pushChildKeepingIndex(ctx, frame, fx) : startMinigameFor(ctx, e, frame, label, next)
      }
      const allOk = frame.gameAllOk
      frame.gameQueue = undefined
      frame.gameAllOk = undefined
      fx.push(...(allOk ? e.success : (e.failure ?? [])))
      return pushAfter(ctx, frame, [childFrame(frame, fx)])
    }
    fx.push(...(r.success ? e.success : (e.failure ?? [])))
    return pushAfter(ctx, frame, [childFrame(frame, fx)])
  }
  // already paused on this game (something else ran meanwhile, e.g. a DM tool): keep the same puzzle and token
  const p = s.pendingInput
  if (p?.kind === 'minigame' && frame.awaitingGame === p.resumeToken && s.status === 'awaitingInput') return 'pause'
  // 'everyone': between players (after the last one's damage), start the next
  if (e.everyone && frame.gameQueue?.length) {
    const next = frame.gameQueue.filter((id) => s.characters[id] && !isDead(ctx, id))
    if (next.length) return startMinigameFor(ctx, e, frame, label, next)
    const allOk = frame.gameAllOk ?? false
    frame.gameQueue = undefined
    frame.gameAllOk = undefined
    return pushAfter(ctx, frame, [childFrame(frame, allOk ? e.success : (e.failure ?? []))])
  }
  if (e.everyone) {
    const players = activeGroup(ctx).characterIds.filter((id: string) => s.characters[id] && !isDead(ctx, id))
    if (!players.length) {
      log(ctx, { kind: 'warning', message: 'Mini-game: nobody to play it; counts as failed.' })
      return pushAfter(ctx, frame, [childFrame(frame, e.failure ?? [])])
    }
    frame.gameAllOk = true
    return startMinigameFor(ctx, e, frame, label, players)
  }
  const res = resolveTarget(ctx, e.player ?? 'actingCharacter', scope, { purpose: 'effect', answer: frame.answer, confirmable: true })
  if (res.kind === 'needsInput') return pauseForInput(ctx, res)
  frame.answer = undefined
  const playerId = res.kind === 'characters' ? res.ids.find((id) => s.characters[id] && !isDead(ctx, id)) : undefined
  if (!playerId) {
    log(ctx, { kind: 'warning', message: 'Mini-game: nobody to play it; counts as failed.' })
    return pushAfter(ctx, frame, [childFrame(frame, e.failure ?? [])])
  }
  return startMinigameFor(ctx, e, frame, label, [playerId])
}

/** Pause for the first of `queue` to play; the rest wait in frame.gameQueue ('everyone' games). */
function startMinigameFor(ctx: EngineContext, e: Extract<Effect, { type: 'minigame' }>, frame: ExecFrame, label: string, queue: string[]): Step {
  const s = ctx.state
  const [playerId, ...rest] = queue
  if (e.everyone) frame.gameQueue = rest
  s.pendingInput = {
    kind: 'minigame',
    prompt: `${s.characters[playerId].name}: ${label}`,
    game: e.game,
    playerId,
    seed: ctx.rng.int(1, 2_000_000_000),
    resumeToken: String(s.seq),
    start: e.start && e.start !== 'now' ? e.start : undefined,
  }
  s.status = 'awaitingInput'
  frame.awaitingGame = s.pendingInput.resumeToken
  log(ctx, { kind: 'system', message: `${s.characters[playerId].name} plays: ${label}`, detail: { dmOnly: true } })
  return 'pause'
}

/** Run `fx` now, then come back to this same effect (the frame index stays put). */
function pushChildKeepingIndex(ctx: EngineContext, frame: ExecFrame, fx: Effect[]): Step {
  ctx.state.execStack.push(childFrame(frame, fx))
  return 'pushed'
}

/** Execute one effect. */
export function executeEffect(ctx: EngineContext, e: Effect, frame: ExecFrame): Step {
  const scope = frameScope(frame)
  switch (e.type) {
    case 'addTag':
    case 'removeTag':
    case 'toggleTag':
    case 'modifyTag':
    case 'modifyStat':
    case 'setStat':
    case 'damage':
    case 'heal':
    case 'revive':
    case 'giveItem':
    case 'removeItem':
    case 'bind':
      return characterEffect(ctx, e, frame)
    case 'transferItem': {
      if (ctx.idx.adventure.settings.inventoryMode === 'shared') {
        log(ctx, { kind: 'effect', message: 'Item transfer has no effect with a shared inventory.' })
        return 'next'
      }
      const from = resolveTarget(ctx, e.from, scope, { purpose: 'effect' })
      const to = resolveTarget(ctx, e.to, scope, { purpose: 'effect' })
      const f = from.kind === 'characters' ? from.ids[0] : undefined
      const t = to.kind === 'characters' ? to.ids[0] : undefined
      if (!f || !t) {
        log(ctx, { kind: 'effect', message: 'Item transfer: no valid giver or receiver.' })
        return 'next'
      }
      const qty = evalAmount(ctx, e.qty, scope, f)
      const moved = -changeItem(ctx, f, e.itemId, -qty)
      changeItem(ctx, t, e.itemId, moved)
      log(ctx, { kind: 'effect', message: `${characterName(ctx, f)} gives ${moved}× ${itemName(ctx, e.itemId)} to ${characterName(ctx, t)}.` })
      return 'next'
    }
    case 'message':
      log(ctx, { kind: 'message', message: renderText(ctx, e.text, scope), ...(e.popup !== undefined ? { detail: { popup: e.popup.trim() || 'What happens' } } : {}) })
      return 'next'
    case 'revealLore':
      revealLore(ctx, e.loreId, e.show ?? true)
      return 'next'
    case 'removeTaggedItems': {
      const r = resolveTarget(ctx, e.target, scope, { purpose: 'effect', answer: frame.answer, confirmable: true })
      if (r.kind === 'needsInput') return pauseForInput(ctx, r)
      delete frame.answer
      let ids = r.kind === 'characters' ? r.ids : []
      if (ctx.idx.adventure.settings.inventoryMode === 'shared') ids = ids.slice(0, 1)
      if (e.as) frame.bindings[e.as] = ids
      let left = evalAmount(ctx, e.qty, scope)
      const taken: string[] = []
      for (const id of ids) {
        for (const [itemId, qty] of Object.entries({ ...inventoryOf(ctx, id) })) {
          if (left <= 0) break
          if (qty <= 0 || !ctx.idx.items.get(itemId)?.tags.some((t) => t.tagId === e.tagId)) continue
          const d = -changeItem(ctx, id, itemId, -Math.min(qty, left))
          left -= d
          if (d) taken.push(`${d}× ${itemName(ctx, itemId)} from ${characterName(ctx, id)}`)
        }
      }
      log(ctx, { kind: 'effect', message: taken.length ? `Spent ${taken.join(', ')}.` : `No ${tagName(ctx, e.tagId)} items to spend.` })
      return 'next'
    }
    case 'giveMoney':
    case 'takeMoney': {
      const r = resolveTarget(ctx, e.target, scope, { purpose: 'effect', answer: frame.answer, confirmable: true })
      if (r.kind === 'needsInput') return pauseForInput(ctx, r)
      delete frame.answer
      let ids = r.kind === 'characters' ? r.ids : []
      if (ctx.idx.adventure.settings.inventoryMode === 'shared') ids = ids.slice(0, 1)
      if (e.type === 'takeMoney' && e.target === 'anyInGroup') {
        const payer = ids.find((id) => (moneyOf(ctx, id)[e.currencyId] ?? 0) > 0)
        ids = payer ? [payer] : ids.slice(0, 1)
      }
      if (e.as) frame.bindings[e.as] = ids
      if (!ids.length) log(ctx, { kind: 'effect', message: `${summarizeEffect(e, names(ctx))}: no valid targets.` })
      const shared = ctx.idx.adventure.settings.inventoryMode === 'shared'
      for (const id of ids) {
        const amt = evalAmount(ctx, e.amount, scope, id)
        const d = changeMoney(ctx, id, e.currencyId, e.type === 'giveMoney' ? amt : -amt)
        const who = shared ? 'The party' : characterName(ctx, id)
        log(ctx, { kind: 'effect', message: d >= 0 ? `${who} gains ${currencyLabel(ctx, e.currencyId, d)}.` : `${who} pays ${currencyLabel(ctx, e.currencyId, -d)}.` })
      }
      return 'next'
    }
    case 'teleport': {
      const r = resolveTarget(ctx, e.target, scope, { purpose: 'effect', answer: frame.answer, confirmable: true })
      if (r.kind === 'needsInput') return pauseForInput(ctx, r)
      delete frame.answer
      const ids = r.kind === 'characters' ? r.ids : []
      if (e.as) frame.bindings[e.as] = ids
      frame.index++
      teleport(ctx, ids, e.nodeId)
      return 'pushed'
    }
    case 'whisper': {
      const r = resolveTarget(ctx, e.target, scope, { purpose: 'effect', answer: frame.answer, confirmable: true })
      if (r.kind === 'needsInput') return pauseForInput(ctx, r)
      delete frame.answer
      const ids = r.kind === 'characters' ? r.ids : []
      if (e.as) frame.bindings[e.as] = ids
      for (const id of ids) {
        const name = ctx.state.characters[id]?.name ?? 'Someone'
        const say = renderText(ctx, e.text, { ...scope, bindings: { ...scope.bindings, whisper: [id] } })
        log(ctx, { kind: 'message', message: say, detail: { whisperTo: id, popup: `For ${name} only` } })
        log(ctx, { kind: 'message', message: e.cover ? renderText(ctx, e.cover, { ...scope, bindings: { ...scope.bindings, whisper: [id] } }) : `${name} hears something meant only for them.` })
      }
      return 'next'
    }
    case 'placeThing': {
      let room = e.nodeId
      if (!room && e.where) {
        let rooms = e.where.nodeIds?.filter((id) => ctx.idx.nodes.has(id)) ?? []
        if (e.where.nodeTag) rooms = [...rooms, ...ctx.idx.adventure.nodes.filter((n) => n.tags.some((t) => t.tagId === e.where!.nodeTag)).map((n) => n.id)]
        if (rooms.length) room = ctx.rng.pick(rooms)
      }
      if (!room || !ctx.idx.nodes.has(room)) {
        log(ctx, { kind: 'warning', message: 'Place: no valid room.' })
        return 'next'
      }
      let qty = e.qty ?? 1
      if (e.from && e.kind === 'item') {
        const r = resolveTarget(ctx, e.from, scope, { purpose: 'effect' })
        const from = r.kind === 'characters' ? r.ids[0] : undefined
        qty = from ? -changeItem(ctx, from, e.thingId, -qty) : 0
        if (!qty) {
          log(ctx, { kind: 'effect', message: `Nobody had ${itemName(ctx, e.thingId)} to move.` })
          return 'next'
        }
      }
      placeThing(ctx, room, e.kind, e.thingId, qty, e.label)
      return 'next'
    }
    case 'if':
      return pushAfter(ctx, frame, [childFrame(frame, evaluate(ctx, e.when, scope) ? e.then : (e.else ?? []))])
    case 'random': {
      const i = pickWeighted(ctx, e.options, scope, e.note ?? 'Random')
      return pushAfter(ctx, frame, [childFrame(frame, e.options[i]?.effects ?? [])])
    }
    case 'roll': {
      const ok = rollChance(ctx, e.chance, scope, e.label ?? 'Roll', e.words)
      return pushAfter(ctx, frame, [childFrame(frame, ok ? e.success : (e.failure ?? []))])
    }
    case 'minigame':
      return runMinigame(ctx, e, frame, scope)
    case 'gotoNode':
      if (!ctx.idx.nodes.has(e.nodeId)) {
        log(ctx, { kind: 'warning', message: `Go to: unknown scene "${e.nodeId}".` })
        return 'next'
      }
      ctx.state.pendingGoto = { nodeId: e.nodeId, group: e.group ?? 'active' }
      return 'next'
    case 'triggerEncounter': {
      const poolId = e.poolId ?? (e.entryId ? ctx.idx.entries.get(e.entryId)?.pool.id : undefined)
      if (!poolId) {
        log(ctx, { kind: 'warning', message: 'Trigger encounter: no pool or entry given.' })
        return 'next'
      }
      frame.index++
      insertEncounter(ctx, poolId, activeGroup(ctx).nodeId, e.entryId)
      return 'pushed'
    }
    case 'endGame': {
      const nodeId = e.endingNodeId
      if (nodeId && ctx.idx.nodes.has(nodeId)) {
        frame.index++
        enterNode(ctx, ctx.state.activeGroupId, nodeId, true)
        ctx.state.endingNodeId = nodeId
        return 'pushed'
      }
      ctx.state.status = 'ended'
      log(ctx, { kind: 'system', message: 'The adventure ends.' })
      return 'next'
    }
    case '__resolveChoice':
      return resolveChoice(ctx, e.choiceId, frame, e.commandId, e.itemId)
    case '__enterNode':
      frame.index++
      if (e.unlessMoved && movedAway(ctx)) return 'next' // an outcome's "go to" replaces its scene
      enterOrReturn(ctx, e.target, e.groupId, e.encounterPoolId, e.forceEntryId)
      return 'pushed'
    case '__emit':
      frame.index++
      emit(ctx, e.event, { subjectId: e.subjectId, depth: frame.context.reactionDepth })
      return 'pushed'
    case '__combatEnemy':
      return enemyTurn(ctx, e.enemyId, frame)
    case '__combatRound':
      return endRound(ctx, frame)
  }
}

// ---------------------------------------------------------------------------
// Summaries (logs, canvas badges, the wizard's sentence tree)
// ---------------------------------------------------------------------------

function amountText(a: unknown): string {
  if (typeof a === 'number') return String(a)
  if (a && typeof a === 'object') {
    const o = a as Record<string, unknown>
    if (o.type === 'percentOf') return `${o.value}% of ${o.of === 'maxHp' ? 'max' : 'current'} HP`
    if (o.type === 'formula') return `(${o.formula})`
    if (o.type === 'stat') return `their ${o.statId}${o.multiplier ? ` × ${o.multiplier}` : ''}`
    if ('min' in o) return `${o.min}–${o.max}`
  }
  return '?'
}

export function summarizeEffect(e: Effect, n: NameLookup): string {
  const who = (t: Parameters<typeof describeTarget>[0]) => describeTarget(t, n)
  switch (e.type) {
    case 'addTag':
      return `${who(e.target)} gains ${n('tag', e.tagId)}`
    case 'removeTag':
      return `${who(e.target)} loses ${n('tag', e.tagId)}`
    case 'toggleTag':
      return `flip ${who(e.target)}'s ${n('tag', e.tagId)}`
    case 'modifyTag':
      return `${who(e.target)}: ${n('tag', e.tagId)} +${amountText(e.add)}`
    case 'modifyStat':
      return `${who(e.target)}: ${n('stat', e.statId)} +${amountText(e.add)}`
    case 'setStat':
      return `${who(e.target)}: set ${n('stat', e.statId)} to ${amountText(e.value)}`
    case 'damage':
      return `${who(e.target)} takes ${amountText(e.amount)} damage`
    case 'heal':
      return `${who(e.target)} heals ${amountText(e.amount)}`
    case 'revive':
      return `revive ${who(e.target)} at ${amountText(e.hp)} HP`
    case 'giveItem':
      return `give ${amountText(e.qty)}× ${n('item', e.itemId)} to ${who(e.target)}`
    case 'removeItem':
      return `take ${amountText(e.qty)}× ${n('item', e.itemId)} from ${who(e.target)}`
    case 'transferItem':
      return `${who(e.from)} gives ${amountText(e.qty)}× ${n('item', e.itemId)} to ${who(e.to)}`
    case 'bind':
      return `remember ${who(e.target)} as ${e.as ?? '?'}`
    case 'message':
      return `say "${e.text.length > 40 ? e.text.slice(0, 40) + '…' : e.text}"`
    case 'whisper':
      return `whisper to ${who(e.target)}: "${e.text.length > 30 ? e.text.slice(0, 30) + '…' : e.text}"`
    case 'if': {
      const c = describeCondition(e.when, n)
      return `if ${c.length > 60 ? c.slice(0, 60) + '…' : c} → ${e.then.length} step${e.then.length === 1 ? '' : 's'}${e.else?.length ? `, otherwise ${e.else.length}` : ''}`
    }
    case 'random':
      return `random (${e.options.length} options)`
    case 'minigame':
      return `play a mini-game: ${e.label ?? MINIGAME_TITLES[e.game.kind]}`
    case 'roll':
      return `roll ${e.label ?? 'a check'}${typeof e.chance.base === 'number' ? ` (${e.chance.base}%${e.chance.modifiers?.length ? ' ± modifiers' : ''})` : ''}`
    case 'gotoNode':
      return `go to "${n('node', e.nodeId)}"`
    case 'triggerEncounter':
      return `start an encounter${e.poolId ? ` from "${n('pool', e.poolId)}"` : ''}`
    case 'endGame':
      return 'end the adventure'
    case 'revealLore':
      return `reveal "${n('lore', e.loreId)}"`
    case 'removeTaggedItems':
      return `spend ${amountText(e.qty)} ${n('tag', e.tagId)} items from ${who(e.target)}`
    case 'giveMoney':
      return `give ${amountText(e.amount)} ${n('currency', e.currencyId)} to ${who(e.target)}`
    case 'takeMoney':
      return `take ${amountText(e.amount)} ${n('currency', e.currencyId)} from ${who(e.target)}`
    case 'teleport':
      return `teleport ${who(e.target)} to "${n('node', e.nodeId)}"`
    case 'placeThing':
      return `put ${e.kind === 'item' ? n('item', e.thingId) : `"${n('lore', e.thingId)}"`} in ${e.nodeId ? `"${n('node', e.nodeId)}"` : 'a random room'}`
    default:
      return e.type
  }
}
