/**
 * THE reducer. Every change to a run goes through here.
 *
 *   applyAction(adventure, state, action, actor?) → new state (input never mutated)
 *
 * - Pure given (adventure, state, action, actor): all randomness comes from state.rng.
 * - Never throws for player/author mistakes: logs and returns.
 * - No React/DOM imports anywhere in src/engine.
 */
import { combatAct, endHeroTurn } from './combat'
import { buildCharacter } from './createRun'
import type { Action, Adventure, RunState, StatePatch } from '../schema'
import { indexAdventure, log, type EngineContext } from './context'
import { takeChoice, tryCommand } from './choices'
import { runStack } from './interpreter'
import { advanceBeat, afterSettle, enterNode } from './lifecycle'
import { readItem, takePlacement } from './lore'
import { buyItem, sellItem } from './shop'
import { setActingCharacter, splitParty, switchGroup, transferItemAction, useItem } from './party'
import { canPerform } from './permissions'
import { createRng } from './rng'
import { sortByParty } from './state'

/** Run the stack and settle until nothing new happens (or a pause). */
export function runToRest(ctx: EngineContext): void {
  for (let i = 0; i < 50; i++) {
    if (runStack(ctx) === 'paused') return
    const again = afterSettle(ctx)
    if (!again && ctx.state.execStack.length === 0 && !ctx.state.pendingGoto) return
  }
  log(ctx, { kind: 'warning', message: 'Too many chained events; stopped.' })
  ctx.state.execStack.length = 0
}

export function applyAction(adventure: Adventure, state: RunState, action: Action, actor: 'player' | 'dm' | string = 'player'): RunState {
  const draft = structuredClone(state)
  draft.turnStartSeq = draft.seq
  const ctx: EngineContext = { idx: indexAdventure(adventure), state: draft, rng: createRng(draft.rng.state), actor, actionType: action.type }
  const isDm = actor === 'dm'
  const done = () => {
    draft.rng.state = ctx.rng.getState()
    return draft
  }
  const perm = canPerform(draft, { id: actor, isDm }, action)
  if (!perm.ok) {
    log(ctx, { kind: 'system', message: perm.reason })
    return done()
  }
  const dmAction = action.type.startsWith('dm')
  if ((draft.status === 'ended' || draft.status === 'gameOver') && !dmAction) {
    log(ctx, { kind: 'system', message: 'The adventure is over.' })
    return done()
  }
  if (draft.status === 'awaitingInput' && action.type !== 'provideInput' && action.type !== 'minigameResult' && action.type !== 'minigameStart' && !dmAction) {
    log(ctx, { kind: 'system', message: `Waiting: ${draft.pendingInput?.prompt ?? 'input needed'}` })
    return done()
  }

  switch (action.type) {
    case 'setActingCharacter':
      setActingCharacter(ctx, action.characterId)
      break
    case 'renameCharacter': {
      const c = draft.characters[action.characterId]
      const name = action.name.replace(/\s+/g, ' ').trim().slice(0, 24)
      if (!c || c.enemy) log(ctx, { kind: 'warning', message: 'No such character.' })
      else if (!name) log(ctx, { kind: 'warning', message: 'A name can’t be empty.' })
      else if (name !== c.name) {
        log(ctx, { kind: 'system', message: `${c.name} is now called ${name}.` })
        c.name = name
        c.named = true
      } else c.named = true
      break
    }
    case 'advanceBeat':
      if (!advanceBeat(ctx)) log(ctx, { kind: 'system', message: 'Nothing more here; make a choice.' })
      break
    case 'takePlacement':
      takePlacement(ctx, action.placementId)
      break
    case 'readItem':
      readItem(ctx, action.characterId, action.itemId)
      break
    case 'buyItem':
      buyItem(ctx, action.shopId, action.itemId, action.characterId, action.qty)
      break
    case 'sellItem':
      sellItem(ctx, action.shopId, action.itemId, action.characterId, action.qty)
      break
    case 'takeChoice':
      takeChoice(ctx, action.choiceId, action.actorIds, false, undefined, undefined, action.itemId)
      break
    case 'minigameStart': {
      const p = draft.pendingInput
      if (p?.kind === 'minigame' && p.resumeToken === action.resumeToken && !p.started) p.started = true
      return done() // nothing resumes: the game is still waiting for its result
    }
    case 'tryCommand':
      tryCommand(ctx, action.text, action.actorIds)
      break
    case 'useItem':
      useItem(ctx, action.characterId, action.itemId)
      break
    case 'transferItem':
      transferItemAction(ctx, action.fromCharacterId, action.toCharacterId, action.itemId, action.qty)
      break
    case 'splitParty':
      splitParty(ctx, action.characterIds)
      break
    case 'switchGroup':
      switchGroup(ctx, action.groupId)
      break
    case 'provideInput': {
      const p = draft.pendingInput
      const top = draft.execStack[draft.execStack.length - 1]
      if (!p || p.kind !== 'chooseTarget' || !top || action.resumeToken !== p.resumeToken) {
        log(ctx, { kind: 'system', message: 'That answer is out of date.' })
        return done()
      }
      if (p.by === 'dm' && !isDm) {
        log(ctx, { kind: 'system', message: 'The DM has to choose this.' })
        return done()
      }
      const ids = [...new Set(action.characterIds)]
      const min = typeof p.count === 'number' ? p.count : p.count.min
      const max = typeof p.count === 'number' ? p.count : p.count.max
      if (ids.some((id) => !p.candidates.includes(id)) || ids.length < Math.min(min, p.candidates.length) || ids.length > max) {
        log(ctx, { kind: 'system', message: `Pick ${min === max ? min : `${min}–${max}`} from the list.` })
        return done()
      }
      top.answer = sortByParty(ctx, ids)
      draft.pendingInput = undefined
      draft.status = 'playing'
      log(ctx, { kind: 'system', message: `Chosen: ${ids.map((i) => draft.characters[i]?.name ?? i).join(', ')}.` })
      break
    }
    case 'minigameResult': {
      const p = draft.pendingInput
      const top = draft.execStack[draft.execStack.length - 1]
      if (!p || p.kind !== 'minigame' || !top || action.resumeToken !== p.resumeToken) {
        log(ctx, { kind: 'system', message: 'That game result is out of date.' })
        return done()
      }
      const overrideLog = (who?: string) =>
        isDm &&
        actor === 'dm' &&
        log(ctx, { kind: 'override', message: `DM${who ? ` for ${who}` : ''}: ${action.success ? 'pass' : 'fail'}${p.game.kind === 'dodge' ? ` (${Math.round(action.score)} hit${action.score === 1 ? '' : 's'})` : ''}.` })
      if (p.playerIds) {
        // everyone at once: collect each player's result; carry on when the last one is in
        const results = (p.results ??= {})
        const pid = action.playerId && p.playerIds.includes(action.playerId) && !results[action.playerId] ? action.playerId : p.playerIds.find((id) => !results[id])
        if (!pid) return done()
        results[pid] = { success: action.success, score: Math.round(action.score) }
        overrideLog(draft.characters[pid]?.name)
        if (p.playerIds.some((id) => !results[id])) return done()
        top.gameResults = p.playerIds.map((id) => ({ ...results[id], playerId: id }))
      } else {
        top.gameResult = { success: action.success, score: Math.round(action.score), playerId: p.playerId }
        overrideLog()
      }
      draft.pendingInput = undefined
      draft.status = 'playing'
      break
    }
    case 'combatAct': {
      const err = combatAct(ctx, action, (cid, itemId) => useItem(ctx, cid, itemId))
      if (err) log(ctx, { kind: 'system', message: err })
      break
    }
    case 'addCharacter': {
      const err = addCharacter(ctx, action, isDm)
      if (err) log(ctx, { kind: 'system', message: err })
      break
    }
    case 'combatEndTurn': {
      const err = endHeroTurn(ctx)
      if (err) log(ctx, { kind: 'system', message: err })
      break
    }
    case 'resolveCombatManually': {
      const enc = draft.activeEncounter
      const node = enc ? ctx.idx.entries.get(enc.entryId)?.entry.node : undefined
      const choice = node?.choices[action.outcomeIndex]
      if (!choice) {
        log(ctx, { kind: 'system', message: 'No combat outcome to pick.' })
        break
      }
      takeChoice(ctx, choice.id, draft.currentActorIds)
      break
    }
    case 'dmForceRoll':
      draft.pendingOverride = action.override
      log(ctx, { kind: 'override', message: `DM armed: ${describeOverride(action.override)}.` })
      break
    case 'dmJump':
      log(ctx, { kind: 'override', message: `DM moves the group to "${ctx.idx.nodes.get(action.nodeId)?.title ?? action.nodeId}".` })
      if (draft.status !== 'playing') draft.status = 'playing'
      draft.execStack = []
      draft.pendingInput = undefined
      enterNode(ctx, action.groupId, action.nodeId, action.runOnEnter)
      break
    case 'dmEditState':
      applyPatch(ctx, action.patch)
      break
    case 'dmSetConfirmTargets':
      draft.dmConfirmTargets = action.on || undefined
      log(ctx, { kind: 'system', message: action.on ? 'DM confirms automatic target picks.' : 'Automatic target picks apply directly.' })
      break
    case 'dmSetMode':
      draft.mode = action.mode
      log(ctx, { kind: 'system', message: action.mode === 'dm' ? 'DM mode on.' : 'DM mode off.' })
      break
  }
  runToRest(ctx)
  return done()
}

function describeOverride(o: NonNullable<RunState['pendingOverride']>): string {
  switch (o.type) {
    case 'success':
      return 'next roll succeeds'
    case 'failure':
      return 'next roll fails'
    case 'outcome':
      return `next random pick is option ${o.index + 1}`
    case 'encounterEntry':
      return 'next encounter is chosen'
    case 'rollValue':
      return `next roll is a ${o.value}`
    case 'noEncounter':
      return 'next encounter is skipped'
  }
}

function applyPatch(ctx: EngineContext, p: StatePatch): void {
  const s = ctx.state
  const changes: string[] = []
  for (const [id, c] of Object.entries(p.characters ?? {})) {
    const ch = s.characters[id]
    if (!ch) continue
    if (c.stats) Object.assign(ch.stats, c.stats)
    if (c.hp && ch.hp) {
      if (c.hp.max !== undefined) ch.hp.max = Math.max(1, c.hp.max)
      if (c.hp.current !== undefined) ch.hp.current = Math.max(0, Math.min(ch.hp.max, c.hp.current))
    }
    if (c.tags) ch.tags = structuredClone(c.tags)
    if (c.items) ch.items = Object.fromEntries(Object.entries(c.items).filter(([, q]) => q > 0))
    if (c.money) ch.money = Object.fromEntries(Object.entries(c.money).map(([k, q]) => [k, Math.max(0, q)]))
    changes.push(ch.name)
  }
  if (p.sharedItems) {
    s.sharedItems = Object.fromEntries(Object.entries(p.sharedItems).filter(([, q]) => q > 0))
    changes.push('shared items')
  }
  if (p.sharedMoney) {
    s.sharedMoney = Object.fromEntries(Object.entries(p.sharedMoney).map(([k, q]) => [k, Math.max(0, q)]))
    changes.push('the party purse')
  }
  if (p.gameTags) {
    s.gameTags = structuredClone(p.gameTags)
    changes.push('world tags')
  }
  for (const [nodeId, tags] of Object.entries(p.nodeTags ?? {})) {
    s.nodeTags[nodeId] = structuredClone(tags)
    changes.push(`tags on "${ctx.idx.nodes.get(nodeId)?.title ?? nodeId}"`)
  }
  if (p.groups) {
    for (const pg of p.groups) {
      const g = s.groups.find((x) => x.id === pg.id)
      if (g) g.characterIds = pg.characterIds.filter((id) => s.characters[id])
    }
    s.groups = s.groups.filter((g) => g.characterIds.length > 0)
    if (!s.groups.some((g) => g.id === s.activeGroupId) && s.groups[0]) s.activeGroupId = s.groups[0].id
    changes.push('groups')
  }
  log(ctx, { kind: 'override', message: `DM edited ${changes.join(', ') || 'nothing'}.` })
}

/** A new party member made from a class (+ bonus points). Joins the active group. Returns an error message or undefined. */
function addCharacter(ctx: EngineContext, a: Extract<Action, { type: 'addCharacter' }>, isDm: boolean): string | undefined {
  const adv = ctx.idx.adventure
  const s = ctx.state
  if (!isDm && !adv.settings.allowPlayerCharacterCreation) return 'Making new characters is turned off for this adventure.'
  const name = a.name.trim().slice(0, 40)
  if (!name) return 'Give your character a name.'
  if (a.classId && !ctx.idx.classes.has(a.classId)) return 'Unknown class.'
  const budget = adv.settings.creationPoints ?? 3
  const bonus = Object.entries(a.bonus ?? {}).filter(([, v]) => v > 0)
  if (bonus.some(([k]) => !adv.stats.some((st) => st.id === k))) return 'Unknown stat.'
  const spent = bonus.reduce((n, [, v]) => n + v, 0)
  if (!isDm && spent > budget) return `You can only spend ${budget} bonus point${budget === 1 ? '' : 's'}.`
  let id =
    a.id && /^[A-Za-z0-9_-]{1,40}$/.test(a.id)
      ? a.id
      : `pc-${
          name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .slice(0, 20) || 'hero'
        }`
  if (s.characters[id]) {
    let n = 2
    while (s.characters[`${id}-${n}`]) n++
    id = `${id}-${n}`
  }
  const cls = a.classId ? ctx.idx.classes.get(a.classId) : undefined
  const stats: Record<string, number> = {}
  for (const st of adv.stats) {
    const base = cls?.baseStats[st.id] ?? st.default
    const add = (a.bonus ?? {})[st.id] ?? 0
    stats[st.id] = st.max !== undefined ? Math.min(st.max, base + add) : base + add
  }
  const sharedItems = s.sharedItems
  const sharedMoney = (s.sharedMoney ??= {})
  const joinOrder =
    Math.max(
      -1,
      ...Object.values(s.characters)
        .filter((c) => !c.enemy)
        .map((c) => c.joinOrder),
    ) + 1
  s.characters[id] = buildCharacter(adv, { id, name, classId: a.classId, stats, tags: [], items: [] }, joinOrder, sharedItems, sharedMoney)
  s.characters[id].named = true // they typed the name themselves
  if (!Object.keys(sharedMoney).length) delete s.sharedMoney
  const group = s.groups.find((g) => g.id === s.activeGroupId) ?? s.groups[0]
  group.characterIds.push(id)
  if (!s.currentActorIds.length) s.currentActorIds = [id]
  log(ctx, { kind: 'system', message: `${name}${cls ? ` the ${cls.name}` : ''} joins the party.` })
  return undefined
}
