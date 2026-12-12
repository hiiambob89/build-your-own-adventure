/**
 * What the player sees at a node, and taking a choice.
 */
import { matchTyped } from './commands'
import { resolutionOutcomes, type Adventure, type Choice, type ExecFrame, type Outcome, type RunState } from '../schema'
import { describeCondition, evaluate, type NameLookup } from './conditions'
import { indexAdventure, log, type EngineContext } from './context'
import { childFrame, pushAfter, type Step } from './interpreter'
import { emit } from './events'
import { computeChance, pickWeighted, rollChance } from './odds'
import { createRng } from './rng'
import { activeGroup, inventoryOf, isDead, isGhost, sortByParty } from './state'
import { filterCandidates } from './targets'
import { renderText } from './text'

export type GateDisplay = 'showReason' | 'hideReason' | 'hidden' | 'tryAndFail'

export interface ChoiceView {
  choice: Choice
  /** what the button says (the choice's label, or its visitedLabel once they've been there) */
  label: string
  /** "→ <scene>" once they've been there, when the choice reveals it */
  leadsTo?: string
  /** a "use an item" choice: what the people who can take it are carrying */
  items?: { id: string; name: string }[]
  kind: 'action' | 'explore'
  /** DM view only: players can't see this choice right now */
  hiddenFromPlayers?: boolean
  secret?: boolean // DM view: found only by typing
  enabled: boolean
  lockedReason?: string // only when locked AND gateDisplay is showReason ("Locked" for hideReason)
  odds?: { chance: number; breakdown: { label: string; add: number }[] }
  allowedActorIds: string[]
  minActors: number
  maxActors: number
}

export function gateDisplayOf(ctx: EngineContext, c: Choice): GateDisplay {
  return c.gateDisplay ?? ctx.idx.adventure.settings.defaultGateDisplay ?? 'showReason'
}

export function nameLookup(ctx: EngineContext): NameLookup {
  return (kind, id) => {
    const i = ctx.idx
    switch (kind) {
      case 'stat':
        return i.stats.get(id)?.name ?? id
      case 'tag':
        return i.tags.get(id)?.name ?? id
      case 'item':
        return i.items.get(id)?.name ?? id
      case 'class':
        return i.classes.get(id)?.name ?? id
      case 'character':
        return ctx.state.characters[id]?.name ?? i.characters.get(id)?.name ?? id
      case 'node':
        return i.nodes.get(id)?.title ?? id
      case 'pool':
        return i.pools.get(id)?.name ?? id
      case 'entry':
        return i.entries.get(id)?.entry.name ?? id
      case 'lore':
        return i.adventure.lore?.find((l) => l.id === id)?.title ?? id
      case 'currency':
        return i.adventure.currencies?.find((c) => c.id === id)?.name ?? id
    }
  }
}

/** 'explore' when marked, or when every possible target is '$stay'. */
export function choiceKind(c: Choice): 'action' | 'explore' {
  if (c.kind) return c.kind
  const r = c.resolution
  const targets = resolutionOutcomes(r).map((o) => o.to)
  return targets.every((t) => t === '$stay') ? 'explore' : 'action'
}

/** Characters allowed to take this choice: living members (+ ghosts if ghostAllowed) passing actorFilter. */
export function allowedActors(ctx: EngineContext, choice: Choice): string[] {
  const g = activeGroup(ctx)
  const base = g.characterIds.filter((id) => !isDead(ctx, id) || (choice.ghostAllowed && isGhost(ctx, id)))
  return sortByParty(ctx, filterCandidates(ctx, base, choice.actorFilter, { bindings: {} }))
}

/** Who takes a choice when the player doesn't say: the acting character if allowed, else the first allowed. */
export function defaultActors(ctx: EngineContext, choice: Choice, allowed: string[]): string[] {
  const t = choice.takenBy ?? 'one'
  const cur = ctx.state.currentActorIds[0]
  if (t === 'group') return allowed
  if (t === 'one' || t === 'some') return cur && allowed.includes(cur) ? [cur] : allowed.slice(0, 1)
  return allowed.slice(0, t.min)
}

function actorBounds(choice: Choice, allowed: number): { min: number; max: number } {
  const t = choice.takenBy ?? 'one'
  if (t === 'one') return { min: 1, max: 1 }
  if (t === 'group') return { min: allowed, max: allowed }
  if (t === 'some') return { min: 1, max: Math.max(1, allowed) }
  return { min: t.min, max: t.max }
}

/** Choices at the active group's node. Works on a scratch copy; never changes the given state. */
export function getChoiceViews(adventure: Adventure, state: RunState): ChoiceView[] {
  const scratch = structuredClone(state)
  const ctx: EngineContext = { idx: indexAdventure(adventure), state: scratch, rng: createRng(scratch.rng.state), actor: 'view', actionType: 'view' }
  return availableChoices(ctx)
}

export function availableChoices(ctx: EngineContext): ChoiceView[] {
  const node = ctx.idx.nodes.get(activeGroup(ctx).nodeId)
  if (!node) return []
  const dm = ctx.state.mode === 'dm'
  const scope = { bindings: {} }
  if (ctx.state.combat) return [] // the fight replaces the scene's choices until it ends
  const hasParty = Object.keys(ctx.state.characters).length > 0
  const beat = activeGroup(ctx).beat ?? 0
  const lastBeat = node.beats?.length ?? 0
  const used = new Set(ctx.state.usedChoices ?? [])
  const out: ChoiceView[] = []
  for (const choice of node.choices) {
    if ((choice.fromBeat ?? lastBeat) > beat) continue
    if (choice.once && used.has(`${node.id}:${choice.id}`)) continue
    const secretHidden = !!choice.secret && !(choice.staysFound && (ctx.state.foundSecrets ?? []).includes(`${node.id}:${choice.id}`))
    const visible = evaluate(ctx, choice.visibleIf, scope) && !secretHidden
    if (!visible && !dm) continue
    const allowed = allowedActors(ctx, choice)
    const saved = ctx.state.currentActorIds
    ctx.state.currentActorIds = defaultActors(ctx, choice, allowed)
    const gateOk = evaluate(ctx, choice.enabledIf, scope)
    ctx.state.currentActorIds = saved
    const display = gateDisplayOf(ctx, choice)
    if (!gateOk && display === 'hidden' && !dm) continue
    const hiddenFromPlayers = dm && (!visible || (!gateOk && display === 'hidden'))
    const actorsOk = !hasParty || allowed.length > 0
    // tryAndFail: looks enabled even though the gate fails
    const enabled = actorsOk && (gateOk || display === 'tryAndFail')
    let lockedReason: string | undefined
    if (!gateOk && (display === 'showReason' || dm)) lockedReason = choice.lockedText ?? `Requires: ${describeCondition(choice.enabledIf!, nameLookup(ctx))}`
    else if (!gateOk && display === 'hideReason') lockedReason = 'Locked'
    if (gateOk && !actorsOk) lockedReason = 'Nobody here can do that.'
    let odds: ChoiceView['odds']
    const showOdds = dm || (choice.showOdds ?? ctx.idx.adventure.settings.defaultShowOdds) === 'shown'
    if (showOdds && choice.resolution.type === 'check') {
      const c = computeChance(ctx, choice.resolution.chance, scope)
      odds = { chance: c.total, breakdown: c.parts }
    }
    const { min, max } = actorBounds(choice, allowed.length)
    // where it goes, once they've been there
    const dest = choice.resolution.type === 'goto' && !choice.resolution.to.startsWith('$') ? ctx.idx.nodes.get(choice.resolution.to) : undefined
    const been = !!dest && (ctx.state.visits?.[dest.id] ?? 0) > 0
    out.push({
      choice,
      label: (been && choice.visitedLabel) || choice.label,
      leadsTo: been && choice.revealDestination && (!dest!.hideTitle || dm) ? dest!.title : undefined,
      items: choice.useItem ? carried(ctx, allowed) : undefined,
      kind: choiceKind(choice),
      hiddenFromPlayers: hiddenFromPlayers || undefined,
      secret: (dm && secretHidden) || undefined,
      enabled: enabled || (dm && actorsOk),
      lockedReason,
      odds,
      allowedActorIds: allowed,
      minActors: min,
      maxActors: max,
    })
  }
  return out
}

/** Validate actors, then queue [choice effects, __resolveChoice, afterChoice triggers]. */
/** viaCommand: the choice was found by typing, so a secret one may be taken. */
export function takeChoice(ctx: EngineContext, choiceId: string, actorIds?: string[], viaCommand = false, commandId?: string, typed?: string, itemId?: string): void {
  const s = ctx.state
  const node = ctx.idx.nodes.get(activeGroup(ctx).nodeId)
  const choice = node?.choices.find((c) => c.id === choiceId)
  if (!node || !choice) {
    log(ctx, { kind: 'system', message: "That choice isn't available here." })
    return
  }
  const beatNow = activeGroup(ctx).beat ?? 0
  const usedOnce = choice.once && (s.usedChoices ?? []).includes(`${node.id}:${choice.id}`)
  if (((choice.fromBeat ?? node.beats?.length ?? 0) > beatNow || usedOnce) && !(s.mode === 'dm' && ctx.actor === 'dm')) {
    log(ctx, { kind: 'system', message: "That choice isn't available yet." })
    return
  }
  const dm = s.mode === 'dm' && ctx.actor === 'dm'
  const hasParty = Object.keys(s.characters).length > 0
  const allowed = allowedActors(ctx, choice)
  const { min, max } = actorBounds(choice, allowed.length)
  const actors = actorIds ?? defaultActors(ctx, choice, allowed)
  if (hasParty) {
    const bad = actors.filter((a) => !allowed.includes(a))
    const countBad = actors.length < min || actors.length > max
    if (bad.length || countBad || actors.length === 0) {
      if (!dm) {
        const why = bad.length ? `${bad.map((b) => s.characters[b]?.name ?? b).join(', ')} can't do that.` : `This needs ${min === max ? min : `${min}–${max}`} character${max === 1 ? '' : 's'}.`
        log(ctx, { kind: 'system', message: why })
        return
      }
      log(ctx, { kind: 'override', message: `DM overrides who can take "${choice.label}".` })
    }
  }
  s.currentActorIds = actors
  if (actors[0]) s.lastActorId = actors[0]
  const scope = { bindings: {} }
  const secretLocked = choice.secret && !viaCommand && !(choice.staysFound && (s.foundSecrets ?? []).includes(`${node.id}:${choice.id}`))
  if ((!evaluate(ctx, choice.visibleIf, scope) || secretLocked) && !dm) {
    log(ctx, { kind: 'system', message: "That choice isn't available here." })
    return
  }
  // "use an item": they must actually carry what they picked
  const usedItem = choice.useItem && itemId ? itemId : undefined
  if (usedItem && !actors.some((a) => (inventoryOf(ctx, a)[usedItem] ?? 0) > 0)) {
    log(ctx, { kind: 'system', message: "You don't have that." })
    return
  }
  s.turns = (s.turns ?? 0) + 1
  const gateOk = evaluate(ctx, choice.enabledIf, scope)
  const display = gateDisplayOf(ctx, choice)
  const who = actors.map((a) => s.characters[a]?.name ?? a).join(', ')
  // a typed command group: show what they typed, not the label of the choice it hangs off
  const itemName = usedItem ? (ctx.idx.adventure.items.find((i) => i.id === usedItem)?.name ?? usedItem) : undefined
  log(ctx, { kind: 'move', message: `${who ? who + ': ' : ''}${commandId && typed ? `“${typed}”` : choice.label}${itemName ? ` (${itemName})` : ''}` })
  const label = `Choice: ${choice.label}`
  if (!gateOk && !dm) {
    if (display !== 'tryAndFail') {
      log(ctx, { kind: 'system', message: choice.lockedText ?? "You can't do that yet." })
      return
    }
    // try and fail: run the failure outcome instead of the choice
    const fail: Outcome = choice.gateFailOutcome ?? { to: node.id, text: choice.lockedText ?? "That didn't work." }
    if (fail.text) log(ctx, { kind: 'message', message: fail.text })
    s.execStack.push({
      effects: [...(fail.effects ?? []), { type: '__enterNode', target: fail.to }, { type: '__emit', event: 'afterChoice' }],
      index: 0,
      bindings: {},
      context: { reactionDepth: 0, label, sourceIds: actors },
    })
    return
  }
  if (!gateOk && dm) log(ctx, { kind: 'override', message: `DM bypasses the requirement on "${choice.label}".` })
  s.execStack.push({
    effects: [
      ...(choice.effects ?? []),
      { type: '__resolveChoice', choiceId, ...(commandId ? { commandId } : {}), ...(usedItem ? { itemId: usedItem } : {}) },
      { type: '__emit', event: 'afterChoice' },
    ],
    index: 0,
    bindings: {},
    context: { reactionDepth: 0, label, sourceIds: actors },
  })
  if (choice.once) (s.usedChoices ??= []).push(`${node.id}:${choice.id}`)
  // beforeChoice triggers run first (pushed on top)
  emit(ctx, 'beforeChoice')
}

/** Did logic already send the party somewhere (a pending go to, or the game ended)? */
export function movedAway(ctx: EngineContext): boolean {
  return !!ctx.state.pendingGoto || !!ctx.state.endingNodeId || ctx.state.status === 'ended' || ctx.state.status === 'gameOver'
}

/** __resolveChoice: roll the resolution, maybe insert an encounter, then move. */
export function resolveChoice(ctx: EngineContext, choiceId: string, frame: ExecFrame, commandId?: string, itemId?: string): Step {
  const found = ctx.idx.choices.get(choiceId)
  if (!found) {
    log(ctx, { kind: 'warning', message: `Unknown choice "${choiceId}".` })
    return 'next'
  }
  const { choice } = found
  // a "go to" (or ending) in the choice's own logic replaces its result
  if (movedAway(ctx)) return choice.afterEffects?.length ? pushAfter(ctx, frame, [childFrame(frame, choice.afterEffects)]) : 'next'
  const scope = { bindings: frame.bindings, sourceIds: frame.context.sourceIds }
  let outcome: Outcome
  const r = choice.resolution
  const cmd = commandId ? choice.commands?.find((x) => x.id === commandId) : undefined
  if (choice.useItem && !cmd) outcome = itemOutcome(ctx, choice.useItem, itemId)
  else if (cmd) outcome = cmd
  else if (r.type === 'goto') outcome = { to: r.to, text: r.text }
  else if (r.type === 'check') outcome = rollChance(ctx, r.chance, scope, choice.label) ? r.success : r.failure
  else if (r.type === 'branch') outcome = r.routes.find((x) => evaluate(ctx, x.when, scope)) ?? r.otherwise
  else outcome = r.outcomes[pickWeighted(ctx, r.outcomes, scope, choice.label)]
  // pop-up title: the choice, or for a typed command group what it does ("Lay body on altar")
  const popupTitle = cmd?.keywords[0] ? cmd.keywords[0][0].toUpperCase() + cmd.keywords[0].slice(1) : choice.label
  if (outcome.text) log(ctx, { kind: 'message', message: renderText(ctx, outcome.text, scope), ...(outcome.to === '$stay' ? { detail: { popup: popupTitle } } : {}) })
  let encounterPoolId: string | undefined
  let forceEntryId: string | undefined
  if (choice.encounterRoll && !cmd) {
    const o = ctx.state.pendingOverride
    let hit: boolean
    if (o?.type === 'noEncounter') {
      ctx.state.pendingOverride = undefined
      log(ctx, { kind: 'override', message: 'DM skipped the encounter.' })
      hit = false
    } else if (o?.type === 'encounterEntry') {
      hit = true // insertEncounter consumes the override and picks that entry
    } else {
      hit = rollChance(ctx, choice.encounterRoll.chance, scope, 'Random encounter', ['an encounter!', 'nothing this time'], { dmOnly: true }) // players see the encounter itself, not the check
    }
    if (hit) encounterPoolId = choice.encounterRoll.poolId
  }
  return pushAfter(ctx, frame, [
    childFrame(frame, [...(outcome.effects ?? []), ...(choice.afterEffects ?? []), { type: '__enterNode', target: outcome.to, encounterPoolId, forceEntryId, unlessMoved: true }]),
  ])
}

/** A typed command: take the scene choice it matches (finding secrets), or say nothing happens. */
export function tryCommand(ctx: EngineContext, text: string, actorIds?: string[]): void {
  const s = ctx.state
  const node = ctx.idx.nodes.get(activeGroup(ctx).nodeId)
  const said = text.trim().slice(0, 200)
  if (!node || !said) return
  // a command group whose "only when" fails is skipped, so another group with the same words can answer
  const m = matchTyped(said, node.choices, (cid, kid) => {
    const w = node.choices.find((c) => c.id === cid)?.commands?.find((k) => k.id === kid)?.when
    return !w || evaluate(ctx, w, { bindings: {} })
  })
  const choice = node.choices.find((c) => c.id === m?.choiceId)
  const cmd = choice?.commands?.find((x) => x.id === m?.commandId)
  const avail = choice && availableToTry(ctx, node.id, choice) && (!cmd?.when || evaluate(ctx, cmd.when, { bindings: {} }))
  if (!choice || !avail) {
    log(ctx, { kind: 'message', message: `“${said}”: nothing happens.` })
    return
  }
  log(ctx, { kind: 'system', message: `“${said}”`, detail: { dmOnly: true } })
  if (choice.secret && choice.staysFound) {
    const key = `${node.id}:${choice.id}`
    if (!(s.foundSecrets ?? []).includes(key)) s.foundSecrets = [...(s.foundSecrets ?? []), key]
  }
  takeChoice(ctx, choice.id, actorIds, true, cmd?.id, said)
}

/** Can this choice be taken by typing right now? (right slide, not used up, its own visibility condition passes) */
function availableToTry(ctx: EngineContext, nodeId: string, choice: Choice): boolean {
  const node = ctx.idx.nodes.get(nodeId)!
  const beat = activeGroup(ctx).beat ?? 0
  if ((choice.fromBeat ?? node.beats?.length ?? 0) > beat) return false
  if (choice.once && (ctx.state.usedChoices ?? []).includes(`${nodeId}:${choice.id}`)) return false
  return evaluate(ctx, choice.visibleIf, { bindings: {} })
}

/** "Use an item": the row for the picked item (by id, or by one of its tags), else "anything else" (default: nothing happens). */
function itemOutcome(ctx: EngineContext, use: NonNullable<Choice['useItem']>, itemId: string | undefined): Outcome {
  const def = itemId ? ctx.idx.adventure.items.find((i) => i.id === itemId) : undefined
  const row = itemId ? use.routes.find((r) => r.itemIds?.includes(itemId) || (!!r.itemTag && !!def?.tags.some((t) => t.tagId === r.itemTag))) : undefined
  if (!row) return use.otherwise ?? { to: '$stay', text: 'Nothing happens.' }
  if (!row.consume || !itemId) return row
  return { ...row, effects: [{ type: 'removeItem', target: 'actingCharacter', itemId, qty: 1 }, ...(row.effects ?? [])] }
}

/** Items the given characters carry (shared inventory included), by name. */
function carried(ctx: EngineContext, ids: string[]): { id: string; name: string }[] {
  const out = new Map<string, string>()
  for (const id of ids) for (const [itemId, qty] of Object.entries(inventoryOf(ctx, id))) if (qty > 0) out.set(itemId, ctx.idx.adventure.items.find((i) => i.id === itemId)?.name ?? itemId)
  return [...out].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
}
