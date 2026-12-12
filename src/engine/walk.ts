/**
 * Generic walker over every piece of logic in an adventure. Used by validation, and by the editor for
 * "find usages" and safe deletes.
 *
 * It visits each effect chain IN ORDER and tracks `as` bindings, so visitors can tell whether a
 * `{ type: 'ref' }` target or a `{name.x}` placeholder refers to something bound earlier in the chain.
 */
import { choiceOutcomes, type Adventure, type Amount, type Chance, type Condition, type Effect, type Modifier, type Reaction, type StoryNode, type Target, type Trigger } from '../schema'

export type RefKind = 'node' | 'item' | 'tag' | 'stat' | 'class' | 'character' | 'enemy' | 'pool' | 'entry' | 'lore' | 'currency' | 'shop' | 'ability'

export interface WalkCtx {
  path: string
  nodeId?: string
  choiceId?: string
  inEncounterNode: boolean
  bindings: Set<string>
  /** where the logic lives, for messages: "Choice 'Open door' in 'Hall'" */
  where: string
}

export interface Visitor {
  ref?(kind: RefKind, id: string, c: WalkCtx): void
  effect?(e: Effect, c: WalkCtx): void
  condition?(cond: Condition, c: WalkCtx, insideCondition: boolean): void
  target?(t: Target, c: WalkCtx, insideCondition: boolean): void
  amount?(a: Amount, c: WalkCtx): void
  chance?(ch: Chance, c: WalkCtx): void
  formula?(src: string, c: WalkCtx): void
  text?(src: string, c: WalkCtx): void
  nodeTarget?(to: string, c: WalkCtx): void
  reaction?(r: Reaction, c: WalkCtx, owner: string): void
}

const sub = (c: WalkCtx, seg: string, extra: Partial<WalkCtx> = {}): WalkCtx => ({ ...c, path: `${c.path}${seg}`, ...extra })

function walkTarget(t: Target, c: WalkCtx, v: Visitor, inCond: boolean) {
  v.target?.(t, c, inCond)
  if (typeof t === 'string') return
  switch (t.type) {
    case 'character':
      return v.ref?.('character', t.characterId, c)
    case 'node':
      return v.ref?.('node', t.nodeId, c)
    case 'encounterEntry':
      return v.ref?.('entry', t.entryId, c)
    case 'pool':
      return v.ref?.('pool', t.poolId, c)
    case 'select':
    case 'choose':
      if (t.filter) walkCondition(t.filter, sub(c, '.filter'), v, true)
      if (t.type === 'select' && t.by) {
        if (t.by.type === 'stat') v.ref?.('stat', t.by.statId, c)
        if (t.by.type === 'tagValue') v.ref?.('tag', t.by.tagId, c)
        if (t.by.type === 'itemQty') v.ref?.('item', t.by.itemId, c)
        if (t.by.type === 'formula') v.formula?.(t.by.formula, { ...c, bindings: new Set([...c.bindings, 'self']) })
      }
  }
}

export function walkCondition(cond: Condition, c: WalkCtx, v: Visitor, inCond = true) {
  v.condition?.(cond, c, inCond)
  switch (cond.type) {
    case 'all':
    case 'any':
      cond.conditions.forEach((x, i) => walkCondition(x, sub(c, `.conditions[${i}]`), v))
      return
    case 'not':
      return walkCondition(cond.condition, sub(c, '.condition'), v)
    case 'hasTag':
    case 'tagValue':
      v.ref?.('tag', cond.tagId, c)
      return walkTarget(cond.target, sub(c, '.target'), v, true)
    case 'stat':
      v.ref?.('stat', cond.statId, c)
      return walkTarget(cond.target, sub(c, '.target'), v, true)
    case 'hasItem':
      v.ref?.('item', cond.itemId, c)
      return walkTarget(cond.target, sub(c, '.target'), v, true)
    case 'isClass':
      v.ref?.('class', cond.classId, c)
      return walkTarget(cond.target, sub(c, '.target'), v, true)
    case 'health':
      return walkTarget(cond.target, sub(c, '.target'), v, true)
    case 'hasMoney':
      v.ref?.('currency', cond.currencyId, c)
      return walkTarget(cond.target, sub(c, '.target'), v, true)
    case 'itemTagCount':
      v.ref?.('tag', cond.tagId, c)
      return walkTarget(cond.target, sub(c, '.target'), v, true)
    case 'actorsInclude':
      if (cond.characterId) v.ref?.('character', cond.characterId, c)
      if (cond.classId) v.ref?.('class', cond.classId, c)
      if (cond.tagId) v.ref?.('tag', cond.tagId, c)
      return
    case 'formula':
      return v.formula?.(cond.formula, c)
    case 'knowsLore':
      return v.ref?.('lore', cond.loreId, c)
  }
}

function walkAmount(a: Amount, c: WalkCtx, v: Visitor) {
  v.amount?.(a, c)
  if (typeof a === 'number' || !('type' in a)) return
  if (a.type === 'stat') {
    v.ref?.('stat', a.statId, c)
    walkTarget(a.target, sub(c, '.target'), v, false)
  }
  if (a.type === 'formula') v.formula?.(a.formula, c)
}

export function walkModifiers(mods: Modifier[] | undefined, c: WalkCtx, v: Visitor) {
  ;(mods ?? []).forEach((m, i) => {
    const mc = sub(c, `.modifiers[${i}]`)
    if (m.type === 'perStatPoint') {
      v.ref?.('stat', m.statId, mc)
      walkTarget(m.target, sub(mc, '.target'), v, true)
    } else if (m.type === 'ifCondition') walkCondition(m.when, sub(mc, '.when'), v)
    else v.formula?.(m.formula, mc)
  })
}

export function walkChance(ch: Chance, c: WalkCtx, v: Visitor) {
  v.chance?.(ch, c)
  if (typeof ch.base !== 'number') v.formula?.(ch.base.formula, sub(c, '.base'))
  walkModifiers(ch.modifiers, c, v)
}

/** Walk a chain in order; `as` bindings accumulate in c.bindings (mutated) and flow into nested chains. */
export function walkEffects(effects: Effect[] | undefined, c: WalkCtx, v: Visitor) {
  ;(effects ?? []).forEach((e, i) => {
    const ec = sub(c, `[${i}]`)
    v.effect?.(e, ec)
    const tgt = (t: Target, seg = '.target') => walkTarget(t, sub(ec, seg), v, false)
    switch (e.type) {
      case 'addTag':
      case 'removeTag':
      case 'toggleTag':
        v.ref?.('tag', e.tagId, ec)
        tgt(e.target)
        break
      case 'modifyTag':
        v.ref?.('tag', e.tagId, ec)
        tgt(e.target)
        walkAmount(e.add, sub(ec, '.add'), v)
        break
      case 'modifyStat':
        v.ref?.('stat', e.statId, ec)
        tgt(e.target)
        walkAmount(e.add, sub(ec, '.add'), v)
        break
      case 'setStat':
        v.ref?.('stat', e.statId, ec)
        tgt(e.target)
        walkAmount(e.value, sub(ec, '.value'), v)
        break
      case 'damage':
      case 'heal':
        tgt(e.target)
        walkAmount(e.amount, sub(ec, '.amount'), v)
        break
      case 'revive':
        tgt(e.target)
        walkAmount(e.hp, sub(ec, '.hp'), v)
        break
      case 'giveItem':
      case 'removeItem':
        v.ref?.('item', e.itemId, ec)
        tgt(e.target)
        walkAmount(e.qty, sub(ec, '.qty'), v)
        break
      case 'transferItem':
        v.ref?.('item', e.itemId, ec)
        tgt(e.from, '.from')
        tgt(e.to, '.to')
        walkAmount(e.qty, sub(ec, '.qty'), v)
        break
      case 'removeTaggedItems':
        v.ref?.('tag', e.tagId, ec)
        tgt(e.target)
        walkAmount(e.qty, sub(ec, '.qty'), v)
        break
      case 'giveMoney':
      case 'takeMoney':
        v.ref?.('currency', e.currencyId, ec)
        tgt(e.target)
        walkAmount(e.amount, sub(ec, '.amount'), v)
        break
      case 'bind':
        tgt(e.target)
        break
      case 'teleport':
        v.ref?.('node', e.nodeId, ec)
        v.nodeTarget?.(e.nodeId, ec)
        tgt(e.target)
        break
      case 'placeThing':
        v.ref?.(e.kind === 'item' ? 'item' : 'lore', e.thingId, ec)
        if (e.nodeId) v.ref?.('node', e.nodeId, ec)
        for (const n of e.where?.nodeIds ?? []) v.ref?.('node', n, ec)
        if (e.where?.nodeTag) v.ref?.('tag', e.where.nodeTag, ec)
        if (e.from) tgt(e.from, '.from')
        break
      case 'message':
        v.text?.(e.text, ec)
        break
      case 'whisper': {
        tgt(e.target)
        const wc = { ...ec, bindings: new Set([...ec.bindings, 'whisper']) } // {whisper.name}: who it's whispered to
        v.text?.(e.text, wc)
        if (e.cover) v.text?.(e.cover, wc)
        break
      }
      case 'revealLore':
        v.ref?.('lore', e.loreId, ec)
        break
      case 'if':
        walkCondition(e.when, sub(ec, '.when'), v)
        walkEffects(e.then, sub(ec, '.then'), v)
        walkEffects(e.else, sub(ec, '.else'), v)
        break
      case 'random':
        e.options.forEach((o, k) => {
          walkModifiers(o.modifiers, sub(ec, `.options[${k}]`), v)
          walkEffects(o.effects, sub(ec, `.options[${k}].effects`), v)
        })
        break
      case 'minigame':
        if (e.player) walkTarget(e.player, sub(ec, '.player'), v, false)
        walkEffects(e.success, sub(ec, '.success'), v)
        walkEffects(e.failure, sub(ec, '.failure'), v)
        break
      case 'roll':
        walkChance(e.chance, sub(ec, '.chance'), v)
        walkEffects(e.success, sub(ec, '.success'), v)
        walkEffects(e.failure, sub(ec, '.failure'), v)
        break
      case 'gotoNode':
        v.ref?.('node', e.nodeId, ec)
        v.nodeTarget?.(e.nodeId, ec)
        break
      case 'triggerEncounter':
        if (e.poolId) v.ref?.('pool', e.poolId, ec)
        if (e.entryId) v.ref?.('entry', e.entryId, ec)
        break
      case 'endGame':
        if (e.endingNodeId) {
          v.ref?.('node', e.endingNodeId, ec)
          v.nodeTarget?.(e.endingNodeId, ec)
        }
        break
    }
    if (e.as) c.bindings.add(e.as)
  })
}

function walkTriggers(list: Trigger[] | undefined, c: WalkCtx, v: Visitor, selfAvailable: boolean) {
  ;(list ?? []).forEach((t, i) => {
    const tc = sub(c, `.triggers[${i}]`, { bindings: new Set(selfAvailable ? ['self'] : []), where: `${c.where} trigger "${t.name}"` })
    if (t.when) walkCondition(t.when, sub(tc, '.when'), v)
    if (t.chance) walkChance(t.chance, sub(tc, '.chance'), v)
    walkEffects(t.effects, sub(tc, '.effects'), v)
  })
}

function walkReactions(list: Reaction[] | undefined, c: WalkCtx, v: Visitor, owner: string) {
  ;(list ?? []).forEach((r, i) => {
    const rc = sub(c, `.reactions[${i}]`, { bindings: new Set(['self']), where: `${owner} reaction "${r.name}"` })
    v.reaction?.(r, rc, owner)
    if (r.when) walkCondition(r.when, sub(rc, '.when'), v)
    if (r.chance) walkChance(r.chance, sub(rc, '.chance'), v)
    if (r.do.type === 'redirect') walkTarget(r.do.target, sub(rc, '.do.target'), v, false)
    if (r.do.type === 'effects') walkEffects(r.do.effects, sub(rc, '.do.effects'), v)
    if (r.do.type === 'modifyAmount' && r.do.formula) v.formula?.(r.do.formula, { ...rc, bindings: new Set(['self', 'amount']) })
  })
}

export function walkNode(n: StoryNode, path: string, inEncounterNode: boolean, v: Visitor) {
  const base: WalkCtx = { path, nodeId: n.id, inEncounterNode, bindings: new Set(), where: `"${n.title}"` }
  v.text?.(n.text, sub(base, '.text'))
  for (const t of n.tags) v.ref?.('tag', t.tagId, sub(base, '.tags'))
  if (n.shopId) v.ref?.('shop', n.shopId, sub(base, '.shopId'))
  if (n.dungeon) {
    const dc = { ...sub(base, '.dungeon'), where: `${base.where} dungeon` }
    for (const e of n.dungeon.enemies) v.ref?.('enemy', e.enemyId, dc)
    if (n.dungeon.boss) {
      v.ref?.('enemy', n.dungeon.boss.enemyId, dc)
      for (const m of n.dungeon.boss.minions ?? []) v.ref?.('enemy', m.enemyId, dc)
    }
    for (const l of n.dungeon.loot ?? []) v.ref?.('item', l.itemId, dc)
    if (n.dungeon.gold) v.ref?.('currency', n.dungeon.gold.currencyId, dc)
    if (n.dungeon.trapAvoidStat) v.ref?.('stat', n.dungeon.trapAvoidStat, dc)
    if (n.dungeon.exitTo) v.nodeTarget?.(n.dungeon.exitTo, dc)
  }
  walkEffects(n.onEnter, { ...sub(base, '.onEnter'), bindings: new Set(), where: `${base.where} on-enter` }, v)
  ;(n.beats ?? []).forEach((b, i) => {
    const bc: WalkCtx = { ...sub(base, `.beats[${i}]`), bindings: new Set(), where: `${base.where} beat ${i + 1}` }
    v.text?.(b.text, bc)
    if (b.showIf) walkCondition(b.showIf, sub(bc, '.showIf'), v)
    walkEffects(b.effects, sub(bc, '.effects'), v)
  })
  walkTriggers(n.triggers, base, v, false)
  n.choices.forEach((ch, i) => {
    const cc: WalkCtx = { ...sub(base, `.choices[${i}]`), choiceId: ch.id, bindings: new Set(), where: `Choice "${ch.label}" in "${n.title}"` }
    if (ch.visibleIf) walkCondition(ch.visibleIf, sub(cc, '.visibleIf'), v)
    if (ch.enabledIf) walkCondition(ch.enabledIf, sub(cc, '.enabledIf'), v)
    if (ch.actorFilter) walkCondition(ch.actorFilter, { ...sub(cc, '.actorFilter'), bindings: new Set(['self']) }, v)
    walkEffects(ch.effects, sub(cc, '.effects'), v) // bindings accumulate into outcome effects (same chain)
    walkEffects(ch.afterEffects, sub(cc, '.afterEffects'), v)
    const r = ch.resolution
    const outcomes = choiceOutcomes(ch)
    ch.commands?.forEach((o, k) => o.when && walkCondition(o.when, sub(cc, `.commands[${k}].when`), v))
    ch.useItem?.routes.forEach((o, k) => {
      const rc = sub(cc, `.useItem.routes[${k}]`)
      o.itemIds?.forEach((id) => v.ref?.('item', id, rc))
      if (o.itemTag) v.ref?.('tag', o.itemTag, rc)
    })
    if (r.type === 'branch') r.routes.forEach((o, k) => walkCondition(o.when, sub(cc, `.resolution.routes[${k}].when`), v))
    if (r.type === 'check') walkChance(r.chance, sub(cc, '.resolution.chance'), v)
    if (r.type === 'weighted') r.outcomes.forEach((o, k) => walkModifiers(o.modifiers, sub(cc, `.resolution.outcomes[${k}]`), v))
    for (const o of outcomes) {
      const oc: WalkCtx = { ...sub(cc, o.seg), bindings: new Set(cc.bindings) }
      v.nodeTarget?.(o.to, oc)
      if ('text' in o && o.text) v.text?.(o.text, oc)
      if ('effects' in o) walkEffects(o.effects, sub(oc, '.effects'), v)
    }
    if (ch.gateFailOutcome) {
      const gc: WalkCtx = { ...sub(cc, '.gateFailOutcome'), bindings: new Set() }
      v.nodeTarget?.(ch.gateFailOutcome.to, gc)
      walkEffects(ch.gateFailOutcome.effects, sub(gc, '.effects'), v)
    }
    if (ch.encounterRoll) {
      v.ref?.('pool', ch.encounterRoll.poolId, sub(cc, '.encounterRoll'))
      walkChance(ch.encounterRoll.chance, sub(cc, '.encounterRoll.chance'), v)
    }
  })
}

/** Walk the whole adventure. */
export function walkAdventure(adv: Adventure, v: Visitor) {
  const root = (path: string, where: string): WalkCtx => ({ path, inEncounterNode: false, bindings: new Set(), where })
  adv.nodes.forEach((n, i) => walkNode(n, `nodes[${i}]`, false, v))
  adv.pools.forEach((p, i) =>
    p.entries.forEach((e, k) => {
      const ec = root(`pools[${i}].entries[${k}]`, `Encounter "${e.name}"`)
      if (e.eligibleIf) walkCondition(e.eligibleIf, { ...ec, path: ec.path + '.eligibleIf' }, v)
      walkModifiers(e.modifiers, ec, v)
      for (const g of e.enemies ?? []) {
        v.ref?.('enemy', g.enemyId, ec)
        for (const m of g.countModifiers ?? []) walkCondition(m.when, ec, v)
      }
      walkTriggers(e.triggers, ec, v, false)
      if (e.combat) {
        const out = (o: { to: string; effects?: Effect[] } | undefined, key: string) => {
          if (!o) return
          const oc = { ...ec, path: `${ec.path}.combat.${key}`, inEncounterNode: true }
          v.nodeTarget?.(o.to, oc)
          walkEffects(o.effects, oc, v)
        }
        out(e.combat.victory, 'victory')
        out(e.combat.defeat, 'defeat')
        if (e.combat.pacifist) out(e.combat.pacifist, 'pacifist')
        if (e.combat.flee) {
          out(e.combat.flee.outcome, 'flee.outcome')
          walkChance(e.combat.flee.chance, { ...ec, path: `${ec.path}.combat.flee.chance` }, v)
          if (e.combat.flee.fledTag) v.ref?.('tag', e.combat.flee.fledTag, ec)
        }
      }
      walkNode(e.node, `${ec.path}.node`, true, v)
    }),
  )
  walkTriggers(adv.triggers, root('', 'Global rule'), v, false)
  ;(adv.abilities ?? []).forEach((a, i) => {
    const ac = root(`abilities[${i}]`, `Ability "${a.name}"`)
    if (a.stat) v.ref?.('stat', a.stat, ac)
    if (a.chance) walkChance(a.chance, { ...ac, path: ac.path + '.chance' }, v)
    if (a.damage !== undefined) walkAmount(a.damage, ac, v)
    walkEffects(a.effects, { ...ac, path: ac.path + '.effects', bindings: new Set(['self', 'target']) }, v)
    walkEffects(a.missEffects, { ...ac, path: ac.path + '.missEffects', bindings: new Set(['self', 'target']) }, v)
  })
  adv.enemies.forEach((en, i) => {
    const ec = root(`enemies[${i}]`, `Enemy "${en.name}"`)
    for (const k of Object.keys(en.stats)) v.ref?.('stat', k, ec)
    for (const t of en.tags) v.ref?.('tag', t.tagId, ec)
    for (const a of en.abilities ?? []) v.ref?.('ability', a, ec)
    if (en.attackStat) v.ref?.('stat', en.attackStat, ec)
    walkTriggers(en.triggers, ec, v, true)
    walkReactions(en.reactions, ec, v, `Enemy "${en.name}"`)
    ;(en.acts ?? []).forEach((act, k) => {
      const ac: WalkCtx = { ...sub(ec, `.acts[${k}]`), where: `${ec.where} ACT "${act.name}"`, bindings: new Set(['self', 'target']) }
      if (act.when) walkCondition(act.when, sub(ac, '.when'), v)
      if (act.effects) walkEffects(act.effects, sub(ac, '.effects'), v)
    })
  })
  adv.tags.forEach((t, i) => {
    for (const a of t.abilities ?? []) v.ref?.('ability', a, root(`tags[${i}]`, `Tag "${t.name}"`))
    walkTriggers(t.triggers, root(`tags[${i}]`, `Tag "${t.name}"`), v, true)
    walkReactions(t.reactions, root(`tags[${i}]`, `Tag "${t.name}"`), v, `Tag "${t.name}"`)
  })
  adv.items.forEach((it, i) => {
    const ic = root(`items[${i}]`, `Item "${it.name}"`)
    for (const t of it.tags) v.ref?.('tag', t.tagId, ic)
    for (const m of it.passiveModifiers ?? []) v.ref?.('stat', m.statId, ic)
    walkEffects(it.onUse, { ...ic, path: ic.path + '.onUse', bindings: new Set(['self']) }, v)
    if (it.readable?.loreId) v.ref?.('lore', it.readable.loreId, ic)
    if (it.value) v.ref?.('currency', it.value.currencyId, ic)
    for (const a of it.abilities ?? []) v.ref?.('ability', a, ic)
    if (it.attackStat) v.ref?.('stat', it.attackStat, ic)
    walkTriggers(it.triggers, ic, v, true)
    walkReactions(it.reactions, ic, v, `Item "${it.name}"`)
  })
  adv.classes.forEach((cl, i) => {
    const cc = root(`classes[${i}]`, `Class "${cl.name}"`)
    for (const k of Object.keys(cl.baseStats)) v.ref?.('stat', k, cc)
    for (const t of cl.startingTags) v.ref?.('tag', t.tagId, cc)
    for (const s of cl.startingItems) v.ref?.('item', s.itemId, cc)
    for (const k of Object.keys(cl.startingMoney ?? {})) v.ref?.('currency', k, cc)
    for (const a of cl.abilities ?? []) v.ref?.('ability', a, cc)
    walkTriggers(cl.triggers, cc, v, true)
    walkReactions(cl.reactions, cc, v, `Class "${cl.name}"`)
  })
  adv.characters.forEach((ch, i) => {
    const cc = root(`characters[${i}]`, `Character "${ch.name}"`)
    if (ch.classId) v.ref?.('class', ch.classId, cc)
    for (const k of Object.keys(ch.stats)) v.ref?.('stat', k, cc)
    for (const t of ch.tags) v.ref?.('tag', t.tagId, cc)
    for (const s of ch.items) v.ref?.('item', s.itemId, cc)
    for (const k of Object.keys(ch.money ?? {})) v.ref?.('currency', k, cc)
  })
  ;(adv.shops ?? []).forEach((s, i) => {
    const sc = root(`shops[${i}]`, `Shop "${s.name}"`)
    for (const l of s.stock) {
      v.ref?.('item', l.itemId, sc)
      if (l.price) v.ref?.('currency', l.price.currencyId, sc)
      if (l.visibleIf) walkCondition(l.visibleIf, sc, v)
    }
    walkModifiers(s.priceModifiers, sc, v)
  })
  ;(adv.scatter ?? []).forEach((r, i) => {
    const sc = root(`scatter[${i}]`, `Scatter rule "${r.name}"`)
    for (const t of r.things) v.ref?.(t.kind === 'item' ? 'item' : 'lore', t.id, sc)
    for (const n of r.where.nodeIds ?? []) v.ref?.('node', n, sc)
    if (r.where.nodeTag) v.ref?.('tag', r.where.nodeTag, sc)
  })
  if (adv.settings.gameOverNodeId) v.ref?.('node', adv.settings.gameOverNodeId, root('settings.gameOverNodeId', 'Settings'))
}

/** Find every place an id is used (editor: "find usages", safe delete). */
export function findUsages(adv: Adventure, kind: RefKind, id: string): { path: string; where: string }[] {
  const out: { path: string; where: string }[] = []
  walkAdventure(adv, {
    ref: (k, x, c) => {
      if (k === kind && x === id) out.push({ path: c.path, where: c.where })
    },
  })
  return out
}
