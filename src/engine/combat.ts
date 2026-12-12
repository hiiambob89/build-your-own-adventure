/**
 * Round-based combat for encounter entries with resolution 'combat' and a `combat` spec.
 *
 * - Enemies are spawned into `state.characters` (with `enemy` set) so every existing effect, tag,
 *   reaction, trigger and DM override works on them. They belong to no group and are removed at the end.
 * - Round: every living hero acts once (combatAct), then each living enemy acts (internal effect
 *   `__combatEnemy`), then `__combatRound` ends the round (fires afterChoice: DoTs and decay tick once per round).
 * - Hit chance: base + perStatPoint × (attacker's attack stat − target's defense stat), clamped.
 * - The fight ends from afterSettle (checkCombat): victory, defeat (full wipe; heroes wake at 1 HP),
 *   or flee. The chosen Outcome's effects run, then the group goes to outcome.to.
 */
import type { AbilityDef, Adventure, Amount, RunState, CombatSpec, Effect, EncounterEntry, ExecFrame, Outcome } from '../schema'
import { evalAmount } from './amounts'
import { indexAdventure, log, type EngineContext } from './context'
import { createRng } from './rng'
import { emit } from './events'
import { childFrame, pushAfter, type Step } from './interpreter'
import { rollChance } from './odds'
import { effectiveStat, inventoryOf, isDead, removeTag, setTag } from './state'
import { SYSTEM_TAGS } from '../schema'
import { evaluate } from './conditions'
import { attackFor, stageNumber, stageOf } from './stages'

const DEFAULTS = { baseHitChance: 60, perStatPoint: 5, minChance: 5, maxChance: 95, unarmed: { min: 1, max: 2 }, enemy: { min: 1, max: 3 } }

export function combatSettings(ctx: EngineContext) {
  const c = ctx.idx.adventure.settings.combat ?? {}
  const stats = ctx.idx.adventure.stats
  return {
    base: c.baseHitChance ?? DEFAULTS.baseHitChance,
    step: c.perStatPoint ?? DEFAULTS.perStatPoint,
    min: c.minChance ?? DEFAULTS.minChance,
    max: c.maxChance ?? DEFAULTS.maxChance,
    attackStat: c.attackStat ?? stats[0]?.id,
    defenseStat: c.defenseStat ?? stats[1]?.id ?? stats[0]?.id,
    unarmed: (c.unarmedDamage ?? DEFAULTS.unarmed) as Amount,
    enemyDamage: (c.enemyDamage ?? DEFAULTS.enemy) as Amount,
  }
}

export function combatSpecOf(ctx: EngineContext, entryId: string): { entry: EncounterEntry; spec: CombatSpec } | undefined {
  const entry = ctx.idx.entries.get(entryId)?.entry
  return entry?.resolution === 'combat' && entry.combat ? { entry, spec: entry.combat } : undefined
}

export const isEnemy = (ctx: EngineContext, id: string) => !!ctx.state.characters[id]?.enemy
export const livingEnemies = (ctx: EngineContext) => (ctx.state.combat?.enemyIds ?? []).filter((id) => ctx.state.characters[id] && !isDead(ctx, id) && !ctx.state.combat?.spared?.includes(id))
const enemyDef = (ctx: EngineContext, id: string) => {
  const c = ctx.state.characters[id]
  return c?.enemy ? ctx.idx.enemies.get(c.enemy.enemyId) : undefined
}
export const spareAt = (ctx: EngineContext, id: string) => stageOf(ctx, id)?.spareAt ?? enemyDef(ctx, id)?.spareAt ?? 100
/** ACT options available now: their `when`, and the stage they belong to. */
const actsNow = (ctx: EngineContext, id: string, scope: { bindings: Record<string, string[]> }) =>
  (enemyDef(ctx, id)?.acts ?? []).filter((x) => (!x.stages?.length || x.stages.includes(stageNumber(ctx, id))) && evaluate(ctx, x.when, scope))
export const mercyOf = (ctx: EngineContext, id: string) => ctx.state.combat?.mercy?.[id] ?? 0
export const livingHeroes = (ctx: EngineContext) => {
  const cb = ctx.state.combat
  const here = ctx.state.groups.find((g) => g.id === cb?.groupId)?.characterIds ?? []
  return (cb?.heroIds ?? []).filter((id) => ctx.state.characters[id] && here.includes(id) && !isDead(ctx, id))
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

/** Called by enterNode for a combat encounter's node. */
export function startCombat(ctx: EngineContext, entryId: string, groupId: string): void {
  const s = ctx.state
  const found = combatSpecOf(ctx, entryId)
  if (!found || s.combat) return
  const { entry, spec } = found
  const counts =
    s.activeEncounter?.entryId === entryId ? s.activeEncounter.enemies : (entry.enemies ?? []).map((g) => ({ enemyId: g.enemyId, count: typeof g.count === 'number' ? g.count : g.count.min }))
  const group = s.groups.find((g) => g.id === groupId)
  const heroIds = (group?.characterIds ?? []).filter((id) => !isDead(ctx, id))
  const enemyIds: string[] = []
  let order = 1000 + Object.keys(s.characters).length
  for (const { enemyId, count } of counts) {
    const def = ctx.idx.enemies.get(enemyId)
    if (!def) continue
    for (let i = 1; i <= count; i++) {
      let id = `${enemyId}#${i}`
      for (let k = i; s.characters[id]; k += 100) id = `${enemyId}#${k}`
      const stats: Record<string, number> = {}
      for (const st of ctx.idx.adventure.stats) stats[st.id] = def.stats[st.id] ?? st.default
      const maxHp = def.maxHp ?? 5
      s.characters[id] = {
        id,
        name: count > 1 ? `${def.name} ${i}` : def.name,
        stats,
        hp: { current: maxHp, max: maxHp },
        tags: structuredClone(def.tags),
        items: {},
        joinOrder: order++,
        enemy: { enemyId },
      }
      enemyIds.push(id)
    }
  }
  s.combat = { entryId, groupId, round: 1, phase: 'heroes', heroIds, enemyIds, acted: [], defending: [], uses: {} }
  log(ctx, { kind: 'system', message: spec.intro ?? `Fight! ${enemyIds.map((id) => s.characters[id].name).join(', ')}.` })
  if (!enemyIds.length) return // nothing to fight: checkCombat ends it as a victory
  if (spec.enemiesFirst) {
    log(ctx, { kind: 'system', message: 'Ambush! The enemies strike first.' })
    queueEnemyPhase(ctx)
  } else log(ctx, { kind: 'system', message: 'Round 1.', detail: { dmOnly: true } })
}

// ---------------------------------------------------------------------------
// Abilities and numbers
// ---------------------------------------------------------------------------

/** Abilities a combatant can use (class, carried items, tags, enemy def), de-duplicated. */
export function abilitiesOf(ctx: EngineContext, id: string): AbilityDef[] {
  const c = ctx.state.characters[id]
  if (!c) return []
  const ids: string[] = []
  if (c.enemy) ids.push(...(ctx.idx.enemies.get(c.enemy.enemyId)?.abilities ?? []))
  if (c.classId) ids.push(...(ctx.idx.classes.get(c.classId)?.abilities ?? []))
  if (!c.enemy) for (const [itemId, qty] of Object.entries(inventoryOf(ctx, id))) if (qty > 0) ids.push(...(ctx.idx.items.get(itemId)?.abilities ?? []))
  for (const t of c.tags) ids.push(...(ctx.idx.tags.get(t.tagId)?.abilities ?? []))
  const all = ctx.idx.adventure.abilities ?? []
  return [...new Set(ids)].map((a) => all.find((x) => x.id === a)).filter((a): a is AbilityDef => !!a)
}

export function usesLeft(ctx: EngineContext, id: string, a: AbilityDef): number | undefined {
  if (!a.usesPerCombat) return undefined
  return a.usesPerCombat - (ctx.state.combat?.uses[`${id}:${a.id}`] ?? 0)
}

/** The basic attack: best carried weapon (by average damage), else unarmed / the enemy's attack. */
export function basicAttack(ctx: EngineContext, id: string): { damage: Amount; stat?: string; with?: string } {
  const c = ctx.state.characters[id]
  const set = combatSettings(ctx)
  if (c?.enemy) {
    const def = ctx.idx.enemies.get(c.enemy.enemyId)
    return { damage: stageOf(ctx, id)?.damage ?? def?.damage ?? set.enemyDamage, stat: def?.attackStat ?? set.attackStat }
  }
  let best: { damage: Amount; stat?: string; with?: string } | undefined
  let bestAvg = -1
  for (const [itemId, qty] of Object.entries(inventoryOf(ctx, id))) {
    const it = ctx.idx.items.get(itemId)
    if (!qty || !it?.damage) continue
    const avg = typeof it.damage === 'number' ? it.damage : 'min' in it.damage && 'max' in it.damage ? (it.damage.min + it.damage.max) / 2 : 1
    if (avg > bestAvg) ((bestAvg = avg), (best = { damage: it.damage, stat: it.attackStat ?? set.attackStat, with: it.name }))
  }
  return best ?? { damage: set.unarmed, stat: set.attackStat }
}

/** % to hit: base + step × (attacker stat − target defense stat), clamped. */
export function hitChance(ctx: EngineContext, attackerId: string, targetId: string, stat?: string): number {
  const set = combatSettings(ctx)
  const atk = stat ?? set.attackStat
  const a = atk ? effectiveStat(ctx, attackerId, atk) : 0
  const d = set.defenseStat ? effectiveStat(ctx, targetId, set.defenseStat) : 0
  return Math.max(set.min, Math.min(set.max, Math.round(set.base + set.step * (a - d))))
}

function damageFx(ctx: EngineContext, targetId: string, amount: Amount, userId: string): Effect {
  const s = ctx.state
  // Defending halves incoming combat damage (rolled now so the halving is exact)
  if (s.combat?.defending.includes(targetId)) {
    const n = evalAmount(ctx, amount, { bindings: {}, selfId: userId }, targetId)
    return { type: 'damage', target: { type: 'character', characterId: targetId }, amount: Math.floor(n / 2), categories: ['attack'], note: 'defending: half damage' }
  }
  return { type: 'damage', target: { type: 'character', characterId: targetId }, amount, categories: ['attack'] }
}

const name = (ctx: EngineContext, id: string) => ctx.state.characters[id]?.name ?? id

/** Frames for one ability use (one per target) or a basic attack. */
function actionFrames(ctx: EngineContext, userId: string, targets: string[], ability?: AbilityDef): ExecFrame[] {
  const base: ExecFrame = { effects: [], index: 0, bindings: {}, context: { reactionDepth: 0, selfId: userId, sourceIds: [userId], label: `Combat: ${name(ctx, userId)}` } }
  const frames: ExecFrame[] = []
  if (ability && (ability.roll ?? (ability.target === 'enemy' || ability.target === 'allEnemies' ? 'attack' : 'none')) === 'none')
    log(ctx, { kind: 'effect', message: `${name(ctx, userId)}: ${ability.name}${targets.length === 1 && targets[0] === userId ? '' : ` → ${targets.map((t) => name(ctx, t)).join(', ')}`}` })
  for (const t of targets) {
    const hostile = ability ? ability.target === 'enemy' || ability.target === 'allEnemies' : true
    const roll = ability ? (ability.roll ?? (hostile ? 'attack' : 'none')) : 'attack'
    const atk = ability ? undefined : basicAttack(ctx, userId)
    const label = ability ? `${name(ctx, userId)}: ${ability.name} → ${name(ctx, t)}` : `${name(ctx, userId)} attacks ${name(ctx, t)}${atk?.with ? ` (${atk.with})` : ''}`
    const onHit: Effect[] = []
    const dmg = ability ? ability.damage : atk!.damage
    if (dmg !== undefined) onHit.push(damageFx(ctx, t, dmg, userId))
    if (ability?.effects?.length) onHit.push(...ability.effects)
    const onMiss: Effect[] = ability?.missEffects?.length ? [...ability.missEffects] : [] // the roll line already says it failed
    let fx: Effect[]
    if (roll === 'none') {
      fx = onHit
    } else {
      const chance = roll === 'custom' && ability?.chance ? ability.chance : { base: hitChance(ctx, userId, t, ability?.stat ?? atk?.stat) }
      fx = [{ type: 'roll', label, chance, success: onHit, failure: onMiss, words: ability && !hostile ? ['it works', 'it fails'] : ['hit', 'miss'] }]
    }
    frames.push({ ...base, effects: fx, bindings: { target: [t] } })
  }
  return frames
}

/**
 * A timing strike (the FIGHT bar): power 0..1 is how close to the centre it landed.
 * Under 0.08: a miss. Otherwise weapon damage × (0.5 + 1.5 × power); 0.93+ is a critical (×2 on top).
 */
export function strikeDamage(rolled: number, power: number): { damage: number; grade: 'miss' | 'graze' | 'hit' | 'critical' } {
  if (power < 0.08) return { damage: 0, grade: 'miss' }
  const crit = power >= 0.93
  const damage = Math.max(1, Math.round(rolled * (0.5 + 1.5 * power) * (crit ? 2 : 1)))
  return { damage, grade: crit ? 'critical' : power >= 0.6 ? 'hit' : 'graze' }
}
function strikeFrames(ctx: EngineContext, userId: string, targetId: string, power: number): ExecFrame[] {
  const atk = basicAttack(ctx, userId)
  const rolled = evalAmount(ctx, atk.damage, { bindings: {}, selfId: userId }, targetId)
  const { damage, grade } = strikeDamage(rolled, power)
  const words = { miss: 'misses', graze: 'grazes', hit: 'hits', critical: 'lands a critical hit on' }[grade]
  log(ctx, { kind: 'effect', message: `${name(ctx, userId)} ${words} ${name(ctx, targetId)}${atk.with ? ` (${atk.with})` : ''}${grade === 'critical' ? '!' : '.'}`, detail: { outcome: grade === 'miss' ? 'failure' : 'success' } })
  if (!damage) return []
  return [{ effects: [damageFx(ctx, targetId, damage, userId)], index: 0, bindings: { target: [targetId] }, context: { reactionDepth: 0, selfId: userId, sourceIds: [userId], label: `Combat: ${name(ctx, userId)}` } }]
}

function resolveTargets(ctx: EngineContext, userId: string, who: AbilityDef['target'], picked: string[] | undefined): string[] {
  const heroSide = !isEnemy(ctx, userId)
  const foes = heroSide ? livingEnemies(ctx) : livingHeroes(ctx)
  const friends = heroSide ? livingHeroes(ctx) : livingEnemies(ctx)
  switch (who) {
    case 'self':
      return [userId]
    case 'allEnemies':
      return foes
    case 'allAllies':
      return friends
    case 'enemy':
      return (picked ?? []).filter((id) => foes.includes(id)).slice(0, 1)
    case 'ally':
      return (picked ?? []).filter((id) => friends.includes(id)).slice(0, 1)
  }
}

// ---------------------------------------------------------------------------
// Hero actions
// ---------------------------------------------------------------------------

export type CombatActInput = { actorId: string; act: 'attack' | 'ability' | 'defend' | 'flee' | 'item' | 'act' | 'spare'; abilityId?: string; itemId?: string; actId?: string; targetIds?: string[]; power?: number }

/** Validate and queue a hero's action. Returns an error message, or undefined when queued. useItem is injected to avoid a cycle. */
export function combatAct(ctx: EngineContext, a: CombatActInput, useItem: (charId: string, itemId: string) => void): string | undefined {
  const s = ctx.state
  const cb = s.combat
  if (!cb) return 'There is no fight going on.'
  if (cb.phase !== 'heroes') return 'Wait for the enemies to finish.'
  if (!livingHeroes(ctx).includes(a.actorId)) return `${name(ctx, a.actorId)} can't act.`
  if (cb.acted.includes(a.actorId)) return `${name(ctx, a.actorId)} already acted this round.`
  const who = name(ctx, a.actorId)
  switch (a.act) {
    case 'attack': {
      const t = resolveTargets(ctx, a.actorId, 'enemy', a.targetIds)
      if (!t.length) return 'Pick an enemy to attack.'
      const timing = combatSpecOf(ctx, cb.entryId)?.spec.attack === 'timing' && a.power !== undefined
      queue(ctx, timing ? strikeFrames(ctx, a.actorId, t[0], a.power!) : actionFrames(ctx, a.actorId, t))
      break
    }
    case 'ability': {
      const ab = abilitiesOf(ctx, a.actorId).find((x) => x.id === a.abilityId)
      if (!ab) return `${who} doesn't have that ability.`
      if (usesLeft(ctx, a.actorId, ab) === 0) return `${ab.name} is used up for this fight.`
      const t = resolveTargets(ctx, a.actorId, ab.target, a.targetIds)
      if (!t.length) return 'Pick a target.'
      cb.uses[`${a.actorId}:${ab.id}`] = (cb.uses[`${a.actorId}:${ab.id}`] ?? 0) + 1
      queue(ctx, actionFrames(ctx, a.actorId, t, ab))
      break
    }
    case 'defend':
      cb.defending.push(a.actorId)
      log(ctx, { kind: 'effect', message: `${who} defends (half damage until their next turn).` })
      break
    case 'flee': {
      const spec = combatSpecOf(ctx, cb.entryId)?.spec
      if (!spec?.flee) return 'There is no escaping this fight.'
      const ok = rollChance(ctx, spec.flee.chance, { bindings: {}, selfId: a.actorId, sourceIds: [a.actorId] }, `${who} tries to get everyone out`)
      if (ok) {
        cb.acted.push(a.actorId)
        endCombat(ctx, 'flee')
        return undefined
      }
      log(ctx, { kind: 'effect', message: 'No way out yet!' })
      break
    }
    case 'item': {
      if (!a.itemId || !(inventoryOf(ctx, a.actorId)[a.itemId] > 0)) return `${who} doesn't have that item.`
      useItem(a.actorId, a.itemId)
      break
    }
    case 'act': {
      const t = resolveTargets(ctx, a.actorId, 'enemy', a.targetIds)[0]
      if (!t) return 'Pick who to ACT on.'
      const option = enemyDef(ctx, t)?.acts?.find((x) => x.id === a.actId)
      if (!option) return 'That enemy has no such ACT.'
      if (!actsNow(ctx, t, { bindings: { self: [a.actorId], target: [t] } }).includes(option)) return `${who} can't do that yet.`
      const mercy = { ...(cb.mercy ?? {}) }
      const wasReady = (mercy[t] ?? 0) >= spareAt(ctx, t)
      mercy[t] = Math.max(0, (mercy[t] ?? 0) + option.mercy)
      cb.mercy = mercy
      log(ctx, { kind: 'effect', message: `${who} · ${option.name} → ${name(ctx, t)}${option.text ? `: ${option.text}` : ''}` })
      if (!wasReady && mercy[t] >= spareAt(ctx, t)) log(ctx, { kind: 'effect', message: `${name(ctx, t)} doesn’t want to fight anymore. (SPARE)` })
      if (option.effects?.length)
        queue(ctx, [{ effects: option.effects, index: 0, bindings: { target: [t] }, context: { reactionDepth: 0, selfId: a.actorId, sourceIds: [a.actorId], label: `ACT: ${option.name}` } }])
      break
    }
    case 'spare': {
      const t = resolveTargets(ctx, a.actorId, 'enemy', a.targetIds)[0]
      if (!t) return 'Pick who to spare.'
      if (mercyOf(ctx, t) >= spareAt(ctx, t)) {
        cb.spared = [...(cb.spared ?? []), t]
        log(ctx, { kind: 'effect', message: `${who} spares ${name(ctx, t)}. It leaves peacefully.` })
      } else log(ctx, { kind: 'effect', message: `${who} tries to spare ${name(ctx, t)}… it isn’t ready yet.` })
      break
    }
  }
  if (s.combat) {
    cb.acted.push(a.actorId)
    if (cb.defending.includes(a.actorId) && a.act !== 'defend') cb.defending = cb.defending.filter((x) => x !== a.actorId)
  }
  return undefined
}

function queue(ctx: EngineContext, frames: ExecFrame[]) {
  for (let i = frames.length - 1; i >= 0; i--) if (frames[i].effects.length) ctx.state.execStack.push(frames[i])
}

/** DM: end the heroes' turn now (heroes who haven't acted lose their action). */
export function endHeroTurn(ctx: EngineContext): string | undefined {
  const cb = ctx.state.combat
  if (!cb || cb.phase !== 'heroes') return 'Not the heroes’ turn.'
  log(ctx, { kind: 'override', message: 'DM ends the heroes’ turn.' })
  queueEnemyPhase(ctx)
  return undefined
}

function queueEnemyPhase(ctx: EngineContext) {
  const cb = ctx.state.combat!
  cb.phase = 'enemies'
  const fx: Effect[] = [...livingEnemies(ctx).map((enemyId): Effect => ({ type: '__combatEnemy', enemyId })), { type: '__combatRound' }]
  ctx.state.execStack.push({ effects: fx, index: 0, bindings: {}, context: { reactionDepth: 0, label: 'Enemies' } })
}

// ---------------------------------------------------------------------------
// Enemy turns and round end (internal effects)
// ---------------------------------------------------------------------------

export function enemyTurn(ctx: EngineContext, enemyId: string, frame: ExecFrame): Step {
  const s = ctx.state
  if (!s.combat || !s.characters[enemyId] || isDead(ctx, enemyId)) return 'next'
  const heroes = livingHeroes(ctx)
  if (!heroes.length) return 'next'
  const def = ctx.idx.enemies.get(s.characters[enemyId].enemy!.enemyId)
  const usable = abilitiesOf(ctx, enemyId).filter((a) => usesLeft(ctx, enemyId, a) !== 0)
  const useAbility = usable.length > 0 && ctx.rng.float() * 100 < (def?.abilityChance ?? 30)
  const ability = useAbility ? usable[Math.floor(ctx.rng.float() * usable.length)] : undefined
  const pickOne = (pool: string[]) => {
    const t = def?.targeting ?? 'random'
    const hpOf = (id: string) => s.characters[id].hp?.current ?? 0
    const power = (id: string) => (combatSettings(ctx).attackStat ? effectiveStat(ctx, id, combatSettings(ctx).attackStat!) : 0)
    if (t === 'lowestHp') return [...pool].sort((a, b) => hpOf(a) - hpOf(b))[0]
    if (t === 'weakest') return [...pool].sort((a, b) => power(a) - power(b))[0]
    if (t === 'strongest') return [...pool].sort((a, b) => power(b) - power(a))[0]
    return pool[Math.floor(ctx.rng.float() * pool.length)]
  }
  let targets: string[]
  if (ability) {
    const friends = livingEnemies(ctx)
    targets = ability.target === 'enemy' ? [pickOne(heroes)] : ability.target === 'ally' ? [pickOne(friends)] : resolveTargets(ctx, enemyId, ability.target, undefined)
    s.combat.uses[`${enemyId}:${ability.id}`] = (s.combat.uses[`${enemyId}:${ability.id}`] ?? 0) + 1
  } else targets = [pickOne(heroes)]
  const style = combatSpecOf(ctx, s.combat.entryId)?.spec.style
  // what it says this turn (a line per turn, in order, from its current stage)
  const lines = stageOf(ctx, enemyId)?.lines ?? def?.lines
  if (lines?.length) {
    const said = (s.combat.said ?? 0) % lines.length
    s.combat.said = (s.combat.said ?? 0) + 1
    log(ctx, { kind: 'message', message: `${name(ctx, enemyId)}: “${lines[said]}”` })
  }
  if (style === 'dodge' && !ability) {
    // Undertale-style: the targeted hero's player dodges; damage per hit taken
    const t = targets[0]
    const dg = attackFor(ctx, enemyId, s.combat.turn ?? 0)
    s.combat.turn = (s.combat.turn ?? 0) + 1
    if (dg.text) log(ctx, { kind: 'message', message: dg.text })
    const fx: Effect[] = [
      {
        type: 'minigame',
        game: {
          kind: 'dodge',
          seconds: dg.seconds ?? 5,
          speed: dg.speed ?? 1,
          ...(dg.patterns?.length ? { patterns: dg.patterns } : {}),
          damagePerHit: dg.damagePerHit ?? 1,
          allowedHits: 0,
          ...(dg.soul && dg.soul !== 'red' ? { soul: dg.soul } : {}),
          ...(dg.box ? { box: dg.box } : {}),
          ...(dg.shrinkTo ? { shrinkTo: dg.shrinkTo } : {}),
          ...(dg.text ? { intro: dg.text } : {}),
        },
        player: { type: 'character', characterId: t },
        label: `${name(ctx, enemyId)} attacks ${name(ctx, t)}`,
        success: [],
        failure: [],
        start: 'ready', // the player sees the attack coming and taps Start when ready
      },
    ]
    return pushAfter(ctx, frame, [childFrame(frame, fx, { selfId: enemyId, sourceIds: [enemyId], label: `Combat: ${name(ctx, enemyId)}` })])
  }
  const frames = actionFrames(ctx, enemyId, targets, ability).map((f) => ({ ...childFrame(frame, f.effects, f.context), bindings: f.bindings }))
  return pushAfter(ctx, frame, frames)
}

export function endRound(ctx: EngineContext, frame: ExecFrame): Step {
  const cb = ctx.state.combat
  frame.index++
  if (!cb) return 'pushed'
  cb.round++
  cb.phase = 'heroes'
  cb.acted = []
  cb.defending = []
  // statuses tick once per round
  emit(ctx, 'afterChoice', { depth: frame.context.reactionDepth })
  if (livingEnemies(ctx).length && livingHeroes(ctx).length) log(ctx, { kind: 'system', message: `Round ${cb.round}.`, detail: { dmOnly: true } })
  return 'pushed'
}

// ---------------------------------------------------------------------------
// End of the fight (called from afterSettle when the stack is empty)
// ---------------------------------------------------------------------------

/** Returns true when it queued work (afterSettle loops). */
export function checkCombat(ctx: EngineContext): boolean {
  const cb = ctx.state.combat
  if (!cb) return false
  if (!ctx.state.groups.some((g) => g.id === cb.groupId)) return (cleanup(ctx), false) // the fighting group merged away
  if (!livingEnemies(ctx).length) {
    const spec = combatSpecOf(ctx, cb.entryId)?.spec
    const allSpared = cb.enemyIds.length > 0 && cb.enemyIds.every((id) => cb.spared?.includes(id))
    return (endCombat(ctx, allSpared && spec?.pacifist ? 'pacifist' : 'victory'), true)
  }
  if (!livingHeroes(ctx).length) {
    const spec = combatSpecOf(ctx, cb.entryId)?.spec
    if (spec?.defeat) return (endCombat(ctx, 'defeat'), true)
    cleanup(ctx) // no defeat outcome: normal death / game-over rules
    return false
  }
  if (cb.phase === 'heroes' && livingHeroes(ctx).every((id) => cb.acted.includes(id))) {
    queueEnemyPhase(ctx)
    return true
  }
  return false
}

/** The fighting group left the fight's scene some other way (DM jump, teleport): drop the fight. */
export function abandonCombat(ctx: EngineContext, groupId: string, nodeId: string): void {
  const cb = ctx.state.combat
  if (!cb || cb.groupId !== groupId) return
  if (ctx.idx.entries.get(cb.entryId)?.entry.node.id === nodeId) return
  log(ctx, { kind: 'system', message: 'The fight is left behind.' })
  cleanup(ctx)
}

function cleanup(ctx: EngineContext) {
  const s = ctx.state
  const cb = s.combat
  if (!cb) return
  const survivors: Record<string, number> = {}
  for (const id of cb.enemyIds) {
    const c = s.characters[id]
    if (c?.enemy && !isDead(ctx, id) && !cb.spared?.includes(id)) survivors[c.enemy.enemyId] = (survivors[c.enemy.enemyId] ?? 0) + 1
    delete s.characters[id]
  }
  if (s.activeEncounter?.entryId === cb.entryId) s.activeEncounter.enemies = s.activeEncounter.enemies.map((e) => ({ ...e, count: survivors[e.enemyId] ?? 0 }))
  s.combat = undefined
  return survivors
}

export function endCombat(ctx: EngineContext, kind: 'victory' | 'defeat' | 'flee' | 'pacifist'): void {
  const s = ctx.state
  const cb = s.combat!
  const spec = combatSpecOf(ctx, cb.entryId)?.spec
  const heroes = cb.heroIds
  const survivors = cleanup(ctx) ?? {}
  let outcome: Outcome | undefined
  if (kind === 'victory') {
    log(ctx, { kind: 'system', message: 'Victory!' })
    outcome = spec?.victory
  } else if (kind === 'pacifist') {
    log(ctx, { kind: 'system', message: 'Nobody had to die. Everyone was spared.' })
    outcome = spec?.pacifist
  } else if (kind === 'defeat') {
    log(ctx, { kind: 'system', message: 'The party is overwhelmed… and wakes up later, battered.' })
    for (const id of heroes) {
      const c = s.characters[id]
      if (!c) continue
      removeTag(ctx, { scope: 'character', id }, SYSTEM_TAGS.dead)
      removeTag(ctx, { scope: 'character', id }, SYSTEM_TAGS.ghost)
      c.deathSeq = undefined
      if (c.hp) c.hp.current = Math.max(1, c.hp.current)
    }
    outcome = spec?.defeat
  } else {
    log(ctx, { kind: 'system', message: 'The party escapes!' })
    const left = Object.values(survivors).reduce((a, n) => a + n, 0)
    if (spec?.flee?.fledTag && left) setTag(ctx, { scope: 'game' }, spec.flee.fledTag, left)
    outcome = spec?.flee?.outcome
  }
  if (!outcome) return
  if (outcome.text) log(ctx, { kind: 'message', message: outcome.text })
  s.execStack.push({
    effects: [...(outcome.effects ?? []), { type: '__enterNode', target: outcome.to, groupId: cb.groupId }],
    index: 0,
    bindings: {},
    context: { reactionDepth: 0, label: `Fight: ${kind}`, sourceIds: heroes },
  })
}

// ---------------------------------------------------------------------------
// View (for the play screens)
// ---------------------------------------------------------------------------

export interface CombatantView {
  id: string
  name: string
  hp?: { current: number; max: number }
  tags: { id: string; name: string; value?: number }[]
  dead: boolean
}
export interface HeroCombatView extends CombatantView {
  acted: boolean
  defending: boolean
  attack: { with?: string; chance: Record<string, number> } // enemy id -> % to hit
  abilities: { id: string; name: string; description?: string; target: AbilityDef['target']; usesLeft?: number; chance?: Record<string, number> }[]
  items: { id: string; name: string; qty: number }[]
}
export interface EnemyCombatView extends CombatantView {
  mercy: number
  spareAt: number
  spared: boolean
  acts: { id: string; name: string }[]
}
export interface CombatView {
  round: number
  phase: 'heroes' | 'enemies'
  heroes: HeroCombatView[]
  enemies: EnemyCombatView[]
  canFlee: boolean
  style: 'classic' | 'dodge'
  /** timing: attacks are a strike bar (send `power`) */
  attackStyle: 'roll' | 'timing'
}

export function getCombatView(adventure: Adventure, state: RunState): CombatView | undefined {
  if (!state.combat) return undefined
  const scratch = structuredClone(state)
  const ctx: EngineContext = { idx: indexAdventure(adventure), state: scratch, rng: createRng(scratch.rng.state), actor: 'view', actionType: 'view' }
  const cb = scratch.combat!
  const tagsOf = (id: string) =>
    scratch.characters[id].tags
      .filter((t) => t.tagId !== SYSTEM_TAGS.dead && t.tagId !== SYSTEM_TAGS.ghost)
      .map((t) => ({ id: t.tagId, name: ctx.idx.tags.get(t.tagId)?.name ?? t.tagId, value: t.value }))
  const base = (id: string): CombatantView => ({ id, name: name(ctx, id), hp: scratch.characters[id].hp, tags: tagsOf(id), dead: isDead(ctx, id) })
  const foes = livingEnemies(ctx)
  const chances = (id: string, stat?: string) => Object.fromEntries(foes.map((f) => [f, hitChance(ctx, id, f, stat)]))
  const heroes = cb.heroIds
    .filter((id) => scratch.characters[id])
    .map((id): HeroCombatView => {
      const atk = basicAttack(ctx, id)
      return {
        ...base(id),
        acted: cb.acted.includes(id),
        defending: cb.defending.includes(id),
        attack: { with: atk.with, chance: chances(id, atk.stat) },
        abilities: abilitiesOf(ctx, id).map((a) => {
          const hostile = a.target === 'enemy' || a.target === 'allEnemies'
          const roll = a.roll ?? (hostile ? 'attack' : 'none')
          return { id: a.id, name: a.name, description: a.description, target: a.target, usesLeft: usesLeft(ctx, id, a), chance: roll === 'attack' ? chances(id, a.stat) : undefined }
        }),
        items: Object.entries(inventoryOf(ctx, id))
          .filter(([itemId, q]) => q > 0 && !!ctx.idx.items.get(itemId)?.onUse?.length)
          .map(([itemId, qty]) => ({ id: itemId, name: ctx.idx.items.get(itemId)!.name, qty })),
      }
    })
  const spec = combatSpecOf(ctx, cb.entryId)?.spec
  const enemies = cb.enemyIds
    .filter((id) => scratch.characters[id])
    .map((id): EnemyCombatView => ({
      ...base(id),
      mercy: mercyOf(ctx, id),
      spareAt: spareAt(ctx, id),
      spared: !!cb.spared?.includes(id),
      acts: actsNow(ctx, id, { bindings: { target: [id] } }).map((x) => ({ id: x.id, name: x.name })),
    }))
  return { round: cb.round, phase: cb.phase, heroes, enemies, canFlee: !!spec?.flee, style: spec?.style ?? 'classic', attackStyle: spec?.attack ?? 'roll' }
}
