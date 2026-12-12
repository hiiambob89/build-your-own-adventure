/**
 * Structural validation of an adventure for the editor's problems panel.
 * Pure function of the Adventure; no RunState. Checks are STRUCTURAL: gates and odds are ignored
 * (a locked path counts as a path).
 */
import { commandWords } from './commands'
import { Adventure as AdventureSchema, INTERNAL_EFFECT_TYPES, choiceOutcomes, type Adventure, type Effect, type StoryNode } from '../schema'
import { checkFormula } from './formula'
import { walkAdventure, walkEffects, type RefKind, type WalkCtx } from './walk'

export type ProblemCode =
  | 'noStart'
  | 'combatNoSpec'
  | 'dungeonConfig'
  | 'heavyImages'
  | 'combatNoHealth'
  | 'combatNoEnemies'
  | 'bossStages'
  | 'multipleStarts'
  | 'unreachable'
  | 'cannotFinish'
  | 'deadEnd'
  | 'trappedLoop'
  | 'brokenRef'
  | 'returnOutsideEncounter'
  | 'internalEffect'
  | 'badFormula'
  | 'badPlaceholder'
  | 'chooseInCondition'
  | 'unboundRef'
  | 'emptyBranch'
  | 'zeroWeights'
  | 'badChanceRange'
  | 'tagScope'
  | 'healthDisabled'
  | 'targetedReactionNotBlock'
  | 'beatOutOfRange'
  | 'noPrice'
  | 'unusedPool'
  | 'duplicateId'
  | 'calcLoop'
  | 'deadTrigger'
  | 'routeAlways'
  | 'badValue'

export interface Problem {
  severity: 'error' | 'warning'
  code: ProblemCode
  message: string
  nodeId?: string
  choiceId?: string
  path?: string
}

const CHAR_ROOTS = new Set(['acting', 'initiator', 'self', 'source'])

/** Every node: main nodes + encounter entry nodes. */
function allNodes(adv: Adventure): { node: StoryNode; entry?: { poolId: string; entryId: string } }[] {
  return [...adv.nodes.map((node) => ({ node })), ...adv.pools.flatMap((p) => p.entries.map((e) => ({ node: e.node, entry: { poolId: p.id, entryId: e.id } })))]
}

/** Node ids reachable by story-moving effects in a chain (gotoNode / endGame / teleport) + pools triggered. */
function chainExits(effects: Effect[] | undefined): { nodes: string[]; pools: string[]; entries: string[] } {
  const out = { nodes: [] as string[], pools: [] as string[], entries: [] as string[] }
  walkEffects(
    effects,
    { path: '', inEncounterNode: false, bindings: new Set(), where: '' },
    {
      effect(e) {
        if (e.type === 'gotoNode' || e.type === 'teleport') out.nodes.push(e.nodeId)
        if (e.type === 'endGame' && e.endingNodeId) out.nodes.push(e.endingNodeId)
        if (e.type === 'triggerEncounter') {
          if (e.poolId) out.pools.push(e.poolId)
          if (e.entryId) out.entries.push(e.entryId)
        }
      },
    },
  )
  return out
}

export interface Graph {
  edges: Map<string, Set<string>>
  /** nodes that can be reached from anywhere (global/tag/item/class trigger gotos, game-over node) */
  globalTargets: Set<string>
  /** encounter scenes inserted by a global rule: their "return to the path" goes back to wherever the party was */
  returnsAnywhere: Set<string>
}

/** Build the structural story graph (exported for the editor's path highlighting). */
export function buildGraph(adv: Adventure): Graph {
  const edges = new Map<string, Set<string>>()
  const add = (a: string, b: string) => {
    if (!edges.has(a)) edges.set(a, new Set())
    edges.get(a)!.add(b)
  }
  const poolNodes = new Map(adv.pools.map((p) => [p.id, p.entries.map((e) => e.node.id)]))
  const entryNode = new Map(adv.pools.flatMap((p) => p.entries.map((e) => [e.id, e.node.id] as const)))
  const entryPool = new Map(adv.pools.flatMap((p) => p.entries.map((e) => [e.node.id, p.id] as const)))
  // who can insert each pool, and the normal targets of those choices (for '$return' edges)
  const returnTargets = new Map<string, Set<string>>()
  const all = allNodes(adv)
  for (const { node } of all) edges.set(node.id, edges.get(node.id) ?? new Set())

  const linkExits = (from: string, x: ReturnType<typeof chainExits>, returnTo?: string[]) => {
    x.nodes.forEach((n) => add(from, n))
    for (const p of x.pools) {
      for (const n of poolNodes.get(p) ?? []) add(from, n)
      for (const r of returnTo ?? [from]) (returnTargets.get(p) ?? returnTargets.set(p, new Set()).get(p)!).add(r)
    }
    for (const e of x.entries) {
      const n = entryNode.get(e)
      if (n) add(from, n)
    }
  }
  for (const { node } of all) {
    if (node.dungeon?.exitTo) add(node.id, node.dungeon.exitTo)
    linkExits(node.id, chainExits(node.onEnter))
    for (const b of node.beats ?? []) linkExits(node.id, chainExits(b.effects))
    for (const t of node.triggers ?? []) linkExits(node.id, chainExits(t.effects))
    for (const ch of node.choices) {
      const outs = choiceOutcomes(ch)
      const targets = outs.map((o) => (o.to === '$stay' ? node.id : o.to)).filter((t) => t !== '$return')
      for (const o of outs) {
        if (o.to !== '$stay' && o.to !== '$return') add(node.id, o.to)
        if ('effects' in o) linkExits(node.id, chainExits(o.effects), targets)
      }
      if (ch.gateFailOutcome && ch.gateFailOutcome.to !== '$stay' && ch.gateFailOutcome.to !== '$return') add(node.id, ch.gateFailOutcome.to)
      linkExits(node.id, chainExits(ch.effects), targets)
      linkExits(node.id, chainExits(ch.afterEffects), targets)
      if (ch.encounterRoll) {
        for (const n of poolNodes.get(ch.encounterRoll.poolId) ?? []) add(node.id, n)
        const set = returnTargets.get(ch.encounterRoll.poolId) ?? returnTargets.set(ch.encounterRoll.poolId, new Set()).get(ch.encounterRoll.poolId)!
        for (const t of targets) set.add(t)
      }
    }
  }
  // fight outcomes are exits of the encounter node
  const fightOuts = new Map<string, { to: string; effects?: Effect[] }[]>()
  for (const p of adv.pools)
    for (const e of p.entries) {
      if (e.resolution !== 'combat' || !e.combat) continue
      const outs = [e.combat.victory, e.combat.defeat, e.combat.flee?.outcome, e.combat.pacifist].filter((o): o is NonNullable<typeof o> => !!o)
      fightOuts.set(e.node.id, outs)
      for (const o of outs) {
        if (o.to !== '$stay' && o.to !== '$return') add(e.node.id, o.to)
        linkExits(e.node.id, chainExits(o.effects))
      }
    }
  // '$return' from an encounter node → every place its pool can return to
  for (const { node, entry } of all) {
    if (!entry) continue
    const usesReturn =
      (fightOuts.get(node.id) ?? []).some((o) => o.to === '$return') ||
      node.choices.some((ch) => {
        const outs = choiceOutcomes(ch)
        return outs.some((o) => o.to === '$return') || ch.gateFailOutcome?.to === '$return'
      })
    if (usesReturn) for (const t of returnTargets.get(entryPool.get(node.id)!) ?? []) add(node.id, t)
  }
  const globalTargets = new Set<string>()
  const globalChains = [
    ...(adv.triggers ?? []).map((t) => t.effects),
    ...adv.tags.flatMap((t) => [...(t.triggers ?? []).map((x) => x.effects), ...(t.reactions ?? []).map((r) => (r.do.type === 'effects' ? r.do.effects : []))]),
    ...adv.items.flatMap((i) => [i.onUse ?? [], ...(i.triggers ?? []).map((x) => x.effects), ...(i.reactions ?? []).map((r) => (r.do.type === 'effects' ? r.do.effects : []))]),
    ...adv.classes.flatMap((c) => [...(c.triggers ?? []).map((x) => x.effects), ...(c.reactions ?? []).map((r) => (r.do.type === 'effects' ? r.do.effects : []))]),
  ]
  const returnsAnywhere = new Set<string>()
  for (const ch of globalChains) {
    const x = chainExits(ch)
    x.nodes.forEach((n) => globalTargets.add(n))
    const pools = new Set(x.pools)
    for (const e of x.entries) {
      const n = entryNode.get(e)
      if (n) (globalTargets.add(n), pools.add(entryPool.get(n)!))
    }
    for (const p of pools) (poolNodes.get(p) ?? []).forEach((n) => (globalTargets.add(n), returnsAnywhere.add(n)))
  }
  if (adv.settings.gameOverNodeId && adv.settings.healthEnabled) globalTargets.add(adv.settings.gameOverNodeId)
  return { edges, globalTargets, returnsAnywhere }
}

/** Tarjan's strongly connected components. */
function tarjan(nodes: string[], edges: Map<string, Set<string>>): string[][] {
  let index = 0
  const idx = new Map<string, number>()
  const low = new Map<string, number>()
  const onStack = new Set<string>()
  const stack: string[] = []
  const out: string[][] = []
  const strong = (v: string) => {
    idx.set(v, index)
    low.set(v, index)
    index++
    stack.push(v)
    onStack.add(v)
    for (const w of edges.get(v) ?? []) {
      if (!idx.has(w)) {
        strong(w)
        low.set(v, Math.min(low.get(v)!, low.get(w)!))
      } else if (onStack.has(w)) low.set(v, Math.min(low.get(v)!, idx.get(w)!))
    }
    if (low.get(v) === idx.get(v)) {
      const comp: string[] = []
      let w: string
      do {
        w = stack.pop()!
        onStack.delete(w)
        comp.push(w)
      } while (w !== v)
      out.push(comp)
    }
  }
  for (const n of nodes) if (!idx.has(n)) strong(n)
  return out
}

export function validateAdventure(adv: Adventure): Problem[] {
  const problems: Problem[] = []
  const push = (p: Problem) => problems.push(p)
  const all = allNodes(adv)
  const byId = new Map(all.map((x) => [x.node.id, x]))
  const title = (id: string) => byId.get(id)?.node.title ?? id
  const isEnding = (id: string) => byId.get(id)?.node.type === 'ending'

  // values the file format doesn't allow (they'd stop the adventure loading next time): name the scene/choice when possible
  const shape = AdventureSchema.safeParse(adv)
  if (!shape.success)
    for (const i of shape.error.issues.slice(0, 10)) {
      const [section, n, sub, c] = i.path
      const node = section === 'nodes' && typeof n === 'number' ? adv.nodes[n] : undefined
      const choice = node && sub === 'choices' && typeof c === 'number' ? node.choices[c] : undefined
      push({
        severity: 'error',
        code: 'badValue',
        message: `${choice ? `Choice "${choice.label}" in "${node!.title}"` : node ? `Scene "${node.title}"` : i.path.slice(0, 2).join(' ')}: a value isn't allowed (${i.path.slice(node ? (choice ? 4 : 2) : 2).join('.') || 'here'}: ${i.message}). Fix it or it will be removed the next time this adventure is opened.`,
        nodeId: node?.id,
        choiceId: choice?.id,
      })
    }

  // ---- ids
  const seen = new Map<string, string>()
  const idCheck = (kind: string, id: string) => {
    const k = `${kind}:${id}`
    if (seen.has(k)) push({ severity: 'error', code: 'duplicateId', message: `Two ${kind}s share the id "${id}".` })
    seen.set(k, id)
  }
  all.forEach((x) => idCheck('scene', x.node.id))
  all.forEach((x) => x.node.choices.forEach((c) => idCheck('choice', c.id)))
  adv.items.forEach((i) => idCheck('item', i.id))
  adv.tags.forEach((t) => idCheck('tag', t.id))
  adv.stats.forEach((s) => idCheck('stat', s.id))
  ;(adv.abilities ?? []).forEach((a) => idCheck('ability', a.id))
  adv.enemies.forEach((e) => idCheck('enemy', e.id))
  for (const e of adv.enemies) {
    let above = e.maxHp ?? adv.settings.defaultMaxHp ?? 10
    for (const [i, st] of (e.stages ?? []).entries()) {
      if (st.atHp >= above) push({ severity: 'warning', code: 'bossStages', message: `${e.name}: stage ${i + 2} starts at ${st.atHp} HP, which isn't below ${i === 0 ? 'its max HP' : `stage ${i + 1}`} (${above}), so it never plays the way you'd expect. Stages go in order of falling HP.` })
      above = st.atHp
    }
  }
  ;(adv.calcs ?? []).forEach((c) => idCheck('calculation', c.id))

  // ---- inline images (data URLs) make storage and share links heavy
  const imageBytes = (JSON.stringify(adv).match(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/g) ?? []).reduce((n, s) => n + s.length, 0)
  if (imageBytes > 400_000)
    push({
      severity: 'warning',
      code: 'heavyImages',
      message: `Pictures inside this adventure add up to about ${Math.round(imageBytes / 1024)} KB. Browser storage is limited and share links get very long; consider linking to online images instead.`,
    })

  // ---- dungeons
  for (const node of adv.nodes) {
    const dg = node.dungeon
    if (!dg) continue
    if (dg.roomsPerFloor.max < dg.roomsPerFloor.min) push({ severity: 'error', code: 'dungeonConfig', message: `"${node.title}" dungeon: most rooms is less than fewest rooms.`, nodeId: node.id })
    if (!dg.enemies.length && !dg.boss) push({ severity: 'warning', code: 'dungeonConfig', message: `"${node.title}" dungeon has no enemies, so it has no fights.`, nodeId: node.id })
    if (!adv.settings.healthEnabled && (dg.enemies.length || dg.boss))
      push({ severity: 'warning', code: 'combatNoHealth', message: `"${node.title}" dungeon has fights, but health is off in Settings.`, nodeId: node.id })
  }

  // ---- combat encounters
  for (const p of adv.pools)
    for (const e of p.entries) {
      if (e.resolution !== 'combat') continue
      const nodeId = e.node.id
      if (!e.combat) push({ severity: 'warning', code: 'combatNoSpec', message: `Encounter "${e.name}" is set to combat but has no fight outcomes; the DM picks the result from its choices.`, nodeId })
      else {
        if (!adv.settings.healthEnabled)
          push({ severity: 'warning', code: 'combatNoHealth', message: `Encounter "${e.name}" is a fight, but health is off in Settings, so nobody can be hurt.`, nodeId })
        if (!(e.enemies ?? []).length) push({ severity: 'warning', code: 'combatNoEnemies', message: `Encounter "${e.name}" is a fight with no enemies; it ends in victory at once.`, nodeId })
      }
    }

  // ---- start
  const starts = adv.nodes.filter((n) => n.type === 'start')
  if (starts.length === 0) push({ severity: 'error', code: 'noStart', message: 'There is no start scene.' })
  if (starts.length > 1) for (const s of starts.slice(1)) push({ severity: 'error', code: 'multipleStarts', message: `More than one start scene ("${s.title}").`, nodeId: s.id })

  // ---- graph
  const g = buildGraph(adv)
  const reach = new Set<string>()
  const queue = [...starts.map((s) => s.id), ...g.globalTargets]
  while (queue.length) {
    const n = queue.shift()!
    if (reach.has(n) || !byId.has(n)) continue
    reach.add(n)
    for (const m of g.edges.get(n) ?? []) queue.push(m)
  }
  if (starts.length) {
    for (const { node, entry } of all) {
      if (reach.has(node.id)) continue
      if (entry) continue // reported as unusedPool below
      push({ severity: 'warning', code: 'unreachable', message: `"${node.title}" can't be reached from the start.`, nodeId: node.id })
    }
  }
  for (const p of adv.pools) {
    const used = p.entries.some((e) => reach.has(e.node.id))
    if (!used && p.entries.length) push({ severity: 'warning', code: 'unusedPool', message: `Encounter pool "${p.name}" is never used.` })
  }
  // reverse reachability from endings
  const rev = new Map<string, Set<string>>()
  for (const [a, bs] of g.edges) for (const b of bs) (rev.get(b) ?? rev.set(b, new Set()).get(b)!).add(a)
  const canFinish = new Set<string>()
  // a dungeon without exitTo ends in its own generated victory ending
  const rq = all.filter((x) => x.node.type === 'ending' || (x.node.dungeon && !x.node.dungeon.exitTo)).map((x) => x.node.id)
  const spread = () => {
    while (rq.length) {
      const n = rq.shift()!
      if (canFinish.has(n)) continue
      canFinish.add(n)
      for (const m of rev.get(n) ?? []) rq.push(m)
    }
  }
  spread()
  // encounters a global rule drops in return to wherever the party was: fine as long as the rest of the map can finish
  if ([...canFinish].some((n) => !g.returnsAnywhere.has(n))) {
    rq.push(...g.returnsAnywhere)
    spread()
  }
  const hasEnding = all.some((x) => x.node.type === 'ending' || (x.node.dungeon && !x.node.dungeon.exitTo))
  if (!hasEnding && adv.nodes.length) push({ severity: 'warning', code: 'cannotFinish', message: 'The adventure has no ending scene.' })
  // dead ends
  const deadEnds = new Set<string>()
  for (const { node } of all) {
    if (node.type === 'ending') continue
    const exits = chainExits([...(node.onEnter ?? []), ...(node.beats ?? []).flatMap((b) => b.effects ?? [])])
    const beats = node.beats?.length ?? 0
    const usable = node.choices.filter((c) => (c.fromBeat ?? beats) <= beats)
    const isFight = adv.pools.some((p) => p.entries.some((e) => e.node.id === node.id && e.resolution === 'combat' && e.combat))
    if (usable.length === 0 && exits.nodes.length === 0 && !isFight && !node.dungeon) {
      deadEnds.add(node.id)
      push({ severity: 'error', code: 'deadEnd', message: `"${node.title}" has no way forward (no choices and it isn't an ending).`, nodeId: node.id })
    }
  }
  if (hasEnding) {
    for (const { node } of all) {
      if (node.type === 'ending' || canFinish.has(node.id) || deadEnds.has(node.id) || !reach.has(node.id)) continue
      push({ severity: 'warning', code: 'cannotFinish', message: `No path from "${node.title}" leads to an ending.`, nodeId: node.id })
    }
  }
  // trapped loops
  for (const comp of tarjan([...byId.keys()], g.edges)) {
    const set = new Set(comp)
    const selfLoop = comp.length === 1 && (g.edges.get(comp[0])?.has(comp[0]) ?? false)
    if (comp.length < 2 && !selfLoop) continue
    if (comp.some(isEnding)) continue
    const leaves = comp.some((n) => [...(g.edges.get(n) ?? [])].some((m) => !set.has(m)))
    if (!leaves && comp.some((n) => reach.has(n))) push({ severity: 'error', code: 'trappedLoop', message: `These scenes loop with no way out: ${comp.map(title).join(', ')}.`, nodeId: comp[0] })
  }

  // ---- references, formulas, logic quality
  const known = {
    node: new Set(all.map((x) => x.node.id)),
    item: new Set(adv.items.map((x) => x.id)),
    tag: new Set(adv.tags.map((x) => x.id)),
    stat: new Set(adv.stats.map((x) => x.id)),
    class: new Set(adv.classes.map((x) => x.id)),
    character: new Set(adv.characters.map((x) => x.id)),
    enemy: new Set(adv.enemies.map((x) => x.id)),
    pool: new Set(adv.pools.map((x) => x.id)),
    entry: new Set(adv.pools.flatMap((p) => p.entries.map((e) => e.id))),
    lore: new Set((adv.lore ?? []).map((x) => x.id)),
    currency: new Set((adv.currencies ?? []).map((x) => x.id)),
    shop: new Set((adv.shops ?? []).map((x) => x.id)),
    ability: new Set((adv.abilities ?? []).map((x) => x.id)),
  } satisfies Record<RefKind, Set<string>>
  const tagDefs = new Map(adv.tags.map((t) => [t.id, t]))
  const health = adv.settings.healthEnabled
  const loc = (c: WalkCtx) => ({ nodeId: c.nodeId, choiceId: c.choiceId, path: c.path })
  const formulaNames = (c: WalkCtx) => ({
    stats: [...known.stat],
    tags: [...known.tag],
    items: [...known.item],
    enemies: [...known.enemy],
    currencies: [...known.currency],
    nodes: [...known.node],
    calcs: (adv.calcs ?? []).map((c) => c.id),
    bindings: [...c.bindings],
  })

  walkAdventure(adv, {
    ref(kind, id, c) {
      if (!known[kind].has(id)) push({ severity: 'error', code: 'brokenRef', message: `${c.where}: unknown ${kind} "${id}".`, ...loc(c) })
    },
    nodeTarget(to, c) {
      if (to === '$return' && !c.inEncounterNode) push({ severity: 'error', code: 'returnOutsideEncounter', message: `${c.where}: "Return to the path" only works inside an encounter.`, ...loc(c) })
      else if (to !== '$return' && to !== '$stay' && !known.node.has(to)) push({ severity: 'error', code: 'brokenRef', message: `${c.where}: leads to a missing scene "${to}".`, ...loc(c) })
    },
    effect(e, c) {
      if ((INTERNAL_EFFECT_TYPES as readonly string[]).includes(e.type))
        push({ severity: 'error', code: 'internalEffect', message: `${c.where}: internal effect "${e.type}" can't be authored.`, ...loc(c) })
      if (e.type === 'if' && e.then.length === 0 && !e.else?.length) push({ severity: 'warning', code: 'emptyBranch', message: `${c.where}: an "if" block does nothing.`, ...loc(c) })
      if (e.type === 'random' && e.options.every((o) => o.weight <= 0 && !o.modifiers?.length))
        push({ severity: 'warning', code: 'zeroWeights', message: `${c.where}: every random option has zero weight.`, ...loc(c) })
      if (!health && (e.type === 'damage' || e.type === 'heal' || e.type === 'revive'))
        push({ severity: 'warning', code: 'healthDisabled', message: `${c.where}: ${e.type} does nothing while health is off.`, ...loc(c) })
      if ((e.type === 'addTag' || e.type === 'removeTag' || e.type === 'toggleTag' || e.type === 'modifyTag') && tagDefs.has(e.tagId)) {
        const t = e.target
        const scope =
          t === 'game'
            ? 'game'
            : t === 'currentNode' || (typeof t === 'object' && t.type === 'node')
              ? 'node'
              : typeof t === 'object' && (t.type === 'encounterEntry' || t.type === 'pool')
                ? 'encounter'
                : 'character'
        if (!tagDefs.get(e.tagId)!.scopes.includes(scope))
          push({ severity: 'warning', code: 'tagScope', message: `${c.where}: tag "${tagDefs.get(e.tagId)!.name}" isn't meant for ${scope}s.`, ...loc(c) })
      }
    },
    target(t, c, inCond) {
      if (typeof t === 'object' && t.type === 'choose' && inCond)
        push({ severity: 'error', code: 'chooseInCondition', message: `${c.where}: "let someone choose" can't be used inside a condition.`, ...loc(c) })
      if (typeof t === 'object' && t.type === 'ref' && !c.bindings.has(t.name))
        push({ severity: 'warning', code: 'unboundRef', message: `${c.where}: "${t.name}" isn't remembered earlier in this logic.`, ...loc(c) })
    },
    condition(cond, c) {
      if (cond.type === 'health' && !health) push({ severity: 'warning', code: 'healthDisabled', message: `${c.where}: health check while health is off.`, ...loc(c) })
    },
    amount(a, c) {
      if (!health && typeof a === 'object' && 'type' in a && a.type === 'percentOf')
        push({ severity: 'warning', code: 'healthDisabled', message: `${c.where}: % of HP while health is off.`, ...loc(c) })
    },
    chance(ch, c) {
      const min = ch.min ?? adv.settings.defaultChanceMin
      const max = ch.max ?? adv.settings.defaultChanceMax
      if (min > max) push({ severity: 'warning', code: 'badChanceRange', message: `${c.where}: odds minimum ${min}% is above maximum ${max}%.`, ...loc(c) })
    },
    formula(src, c) {
      for (const p of checkFormula(src, formulaNames(c))) push({ severity: 'error', code: 'badFormula', message: `${c.where}: formula "${src}": ${p.message} (at ${p.pos}).`, ...loc(c) })
    },
    text(src, c) {
      const opens = (src.match(/\{if\s+[^{}]+\}/g) ?? []).length
      const ends = (src.match(/\{end\}/g) ?? []).length
      if (opens !== ends) push({ severity: 'warning', code: 'badPlaceholder', message: `${c.where}: {if …} and {end} don't pair up (${opens} if, ${ends} end).`, ...loc(c) })
      for (const m of src.matchAll(/\{([^{}]+)\}/g)) {
        const body = m[1].trim()
        if (body === 'else' || body === 'end') continue
        if (body.startsWith('if ')) {
          for (const p of checkFormula(body.slice(3).trim(), formulaNames(c))) push({ severity: 'warning', code: 'badPlaceholder', message: `${c.where}: {${body}}: ${p.message}.`, ...loc(c) })
          continue
        }
        if (body.startsWith('=')) {
          for (const p of checkFormula(body.slice(1).trim(), formulaNames(c))) push({ severity: 'warning', code: 'badPlaceholder', message: `${c.where}: {${body}}: ${p.message}.`, ...loc(c) })
          continue
        }
        const [root, field] = body.split('.')
        if (root === 'enemies') {
          if (field && !known.enemy.has(field)) push({ severity: 'warning', code: 'badPlaceholder', message: `${c.where}: unknown enemy in {${body}}.`, ...loc(c) })
          continue
        }
        if (field === 'name' && (CHAR_ROOTS.has(root) || c.bindings.has(root))) continue
        push({ severity: 'warning', code: 'badPlaceholder', message: `${c.where}: {${body}} won't be filled in.`, ...loc(c) })
      }
    },
    reaction(r, c, owner) {
      if (r.on === 'targeted' && r.do.type !== 'block')
        push({ severity: 'warning', code: 'targetedReactionNotBlock', message: `${owner}: "${r.name}" on "targeted" only supports blocking.`, path: c.path })
    },
  })

  // ---- per-node quality
  for (const { node } of all) {
    const beats = node.beats?.length ?? 0
    for (const ch of node.choices) {
      if (ch.fromBeat !== undefined && ch.fromBeat > beats)
        push({ severity: 'warning', code: 'beatOutOfRange', message: `Choice "${ch.label}" waits for beat ${ch.fromBeat}, but "${node.title}" only has ${beats}.`, nodeId: node.id, choiceId: ch.id })
      if (ch.resolution.type === 'weighted' && ch.resolution.outcomes.every((o) => o.weight <= 0 && !o.modifiers?.length))
        push({ severity: 'warning', code: 'zeroWeights', message: `Choice "${ch.label}": every outcome has zero weight.`, nodeId: node.id, choiceId: ch.id })
      if (ch.resolution.type === 'branch') {
        const k = ch.resolution.routes.findIndex((r) => r.when.type === 'always')
        if (k >= 0)
          push({
            severity: 'warning',
            code: 'routeAlways',
            message: `Choice "${ch.label}": row ${k + 1} has no condition, so it always wins and nothing after it (including "Otherwise") can happen.`,
            nodeId: node.id,
            choiceId: ch.id,
          })
      }
    }
  }
  for (const s of adv.shops ?? []) {
    for (const l of s.stock) {
      if (!l.price && !adv.items.find((i) => i.id === l.itemId)?.value)
        push({ severity: 'warning', code: 'noPrice', message: `Shop "${s.name}": "${adv.items.find((i) => i.id === l.itemId)?.name ?? l.itemId}" has no price.` })
    }
  }

  const rank = (p: Problem) => (p.severity === 'error' ? 0 : 1)
  // ---- typed commands: a trigger phrase made only of ignored words ("the", "at"…) can never match
  for (const { node } of allNodes(adv))
    for (const c of node.choices)
      for (const k of c.keywords ?? [])
        if (!commandWords(k).length)
          push({
            severity: 'warning',
            code: 'deadTrigger',
            message: `Choice "${c.label}" in "${node.title}": trigger “${k}” has no words that count, so it never matches.`,
            nodeId: node.id,
            choiceId: c.id,
          })

  // ---- calculations: each formula checks out, and none uses itself (directly or through others)
  const calcs = adv.calcs ?? []
  for (const calc of calcs)
    for (const p of checkFormula(calc.formula, { ...formulaNames({ bindings: new Set(['self', 'target']) } as unknown as WalkCtx), bindings: ['self', 'target'] }))
      push({ severity: 'error', code: 'badFormula', message: `Calculation "${calc.name}": formula "${calc.formula}": ${p.message} (at ${p.pos}).` })
  const uses = new Map(calcs.map((c) => [c.id, [...c.formula.matchAll(/calc\.([A-Za-z0-9_-]+)/g)].map((m) => m[1])]))
  const reported = new Set<string>()
  const visit = (id: string, path: string[]): void => {
    if (path.includes(id)) {
      const loop = [...path.slice(path.indexOf(id)), id]
      const key = [...new Set(loop)].sort().join()
      if (!reported.has(key)) {
        reported.add(key)
        const names = loop.map((x) => calcs.find((c) => c.id === x)?.name ?? x)
        push({ severity: 'error', code: 'calcLoop', message: `Calculations use each other in a circle: ${names.join(' → ')}.` })
      }
      return
    }
    for (const next of uses.get(id) ?? []) if (uses.has(next)) visit(next, [...path, id])
  }
  calcs.forEach((c) => visit(c.id, []))

  return problems.sort((a, b) => rank(a) - rank(b) || (a.nodeId ? title(a.nodeId) : '').localeCompare(b.nodeId ? title(b.nodeId) : ''))
}
