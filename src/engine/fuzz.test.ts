/**
 * Fuzz / invariant test: play the showcase many times with random legal-ish actions and check that the
 * engine never throws and the state never breaks. If this fails, it prints the seed and action list so
 * the failure can be replayed exactly.
 */
import { describe, expect, it } from 'vitest'
import { RunState as RunStateSchema, type Action, type Adventure, type RunState } from '../schema'
import { applyAction } from './applyAction'
import { getChoiceViews } from './choices'
import { createRun } from './createRun'
import { placementsHere } from './lore'
import { createRng } from './rng'
import { shopHere } from './shop'
import { deepFreeze, minimal, showcase } from './testkit'

function invariants(adv: Adventure, s: RunState): string[] {
  const bad: string[] = []
  const parsed = RunStateSchema.safeParse(JSON.parse(JSON.stringify(s)))
  if (!parsed.success) bad.push('state fails schema: ' + parsed.error.issues.slice(0, 3).map((i) => i.path.join('.') + ' ' + i.message).join('; '))
  const nodeIds = new Set([...adv.nodes.map((n) => n.id), ...adv.pools.flatMap((p) => p.entries.map((e) => e.node.id))])
  for (const g of s.groups) if (!nodeIds.has(g.nodeId)) bad.push(`group ${g.id} at unknown node ${g.nodeId}`)
  if (!s.groups.some((g) => g.id === s.activeGroupId)) bad.push('active group missing')
  const members = s.groups.flatMap((g) => g.characterIds)
  if (new Set(members).size !== members.length) bad.push('a character is in two groups')
  for (const id of Object.keys(s.characters)) if (!members.includes(id)) bad.push(`character ${id} in no group`)
  for (const c of Object.values(s.characters)) {
    if (c.hp && (c.hp.current < 0 || c.hp.current > c.hp.max)) bad.push(`${c.id} hp out of range ${c.hp.current}/${c.hp.max}`)
    for (const [k, q] of Object.entries(c.items)) if (q <= 0) bad.push(`${c.id} has ${q}× ${k}`)
    for (const [k, q] of Object.entries(c.money ?? {})) if (q < 0) bad.push(`${c.id} has ${q} ${k}`)
    const dead = c.tags.some((t) => t.tagId === 'dead')
    if (dead !== (c.deathSeq !== undefined)) bad.push(`${c.id} dead tag / deathSeq mismatch`)
  }
  if (s.status === 'awaitingInput' && !s.pendingInput) bad.push('awaiting input without a prompt')
  if (s.status !== 'awaitingInput' && s.pendingInput) bad.push('prompt without awaiting status')
  if (s.status === 'playing' && s.execStack.length) bad.push('leftover exec stack while playing')
  return bad
}

function randomAction(adv: Adventure, s: RunState, rng: ReturnType<typeof createRng>, dm: boolean): Action | undefined {
  if (s.status === 'awaitingInput' && s.pendingInput) {
    const p = s.pendingInput
    const n = typeof p.count === 'number' ? p.count : rng.int(p.count.min, p.count.max)
    return { type: 'provideInput', resumeToken: p.resumeToken, characterIds: rng.shuffle(p.candidates).slice(0, Math.max(1, n)) }
  }
  const opts: (() => Action | undefined)[] = []
  const views = getChoiceViews(adv, s).filter((v) => v.enabled)
  const group = s.groups.find((g) => g.id === s.activeGroupId)!
  const chars = group.characterIds
  for (const v of views)
    opts.push(() => {
      const n = rng.int(v.minActors, Math.max(v.minActors, v.maxActors))
      const actorIds = v.allowedActorIds.length ? rng.shuffle(v.allowedActorIds).slice(0, n) : undefined
      return { type: 'takeChoice', choiceId: v.choice.id, actorIds }
    })
  opts.push(() => ({ type: 'advanceBeat' }))
  for (const p of placementsHere(adv, s)) opts.push(() => ({ type: 'takePlacement', placementId: p.placementId }))
  if (chars.length) {
    opts.push(() => ({ type: 'setActingCharacter', characterId: rng.pick(chars) }))
    opts.push(() => {
      const c = rng.pick(chars)
      const items = Object.keys(s.characters[c]?.items ?? {})
      return items.length ? { type: 'useItem', characterId: c, itemId: rng.pick(items) } : undefined
    })
    opts.push(() => {
      const c = rng.pick(chars)
      const items = Object.keys(s.characters[c]?.items ?? {})
      return items.length ? { type: 'readItem', characterId: c, itemId: rng.pick(items) } : undefined
    })
    if (chars.length > 1) opts.push(() => ({ type: 'splitParty', characterIds: [rng.pick(chars)] }))
    opts.push(() => {
      const a = rng.pick(chars)
      const b = rng.pick(chars)
      const items = Object.keys(s.characters[a]?.items ?? {})
      return items.length ? { type: 'transferItem', fromCharacterId: a, toCharacterId: b, itemId: rng.pick(items), qty: 1 } : undefined
    })
  }
  if (s.groups.length > 1) opts.push(() => ({ type: 'switchGroup', groupId: rng.pick(s.groups).id }))
  const shop = shopHere(adv, s)
  if (shop?.buyerId) {
    for (const it of shop.items) opts.push(() => ({ type: 'buyItem', shopId: shop.shop.id, itemId: it.itemId, characterId: shop.buyerId!, qty: 1 }))
    for (const itemId of Object.keys(shop.sellPrices)) opts.push(() => ({ type: 'sellItem', shopId: shop.shop.id, itemId, characterId: shop.buyerId!, qty: 1 }))
  }
  if (dm) {
    opts.push(() => ({ type: 'dmForceRoll', override: rng.pick([{ type: 'success' }, { type: 'failure' }, { type: 'rollValue', value: rng.int(1, 100) }, { type: 'noEncounter' }] as const) }))
    opts.push(() => ({ type: 'dmJump', groupId: group.id, nodeId: rng.pick(adv.nodes).id, runOnEnter: rng.int(0, 1) === 1 }))
    if (chars.length) opts.push(() => ({ type: 'dmEditState', patch: { characters: { [rng.pick(chars)]: { hp: { current: rng.int(0, 15) } } } } }))
  }
  // DM mode: also try choices that aren't enabled (bypass paths)
  if (dm) for (const v of getChoiceViews(adv, s)) opts.push(() => ({ type: 'takeChoice', choiceId: v.choice.id }))
  return rng.pick(opts)()
}

function play(adv: Adventure, seed: number, steps: number, dm: boolean) {
  const rng = createRng(seed * 7919)
  let s = createRun(adv, { seed, mode: dm ? 'dm' : 'normal' })
  const actions: Action[] = []
  for (let i = 0; i < steps && s.status !== 'ended' && s.status !== 'gameOver'; i++) {
    const a = randomAction(adv, s, rng, dm)
    if (!a) continue
    actions.push(a)
    const frozen = deepFreeze(structuredClone(s))
    let next: RunState
    try {
      next = applyAction(adv, frozen, a, dm ? 'dm' : 'player')
    } catch (e) {
      throw new Error(`seed ${seed} step ${i} threw on ${JSON.stringify(a)}: ${(e as Error).stack}\nactions: ${JSON.stringify(actions)}`)
    }
    const bad = invariants(adv, next)
    if (bad.length) throw new Error(`seed ${seed} step ${i} after ${JSON.stringify(a)}:\n${bad.join('\n')}\nactions: ${JSON.stringify(actions)}`)
    s = next
  }
  return { state: s, actions }
}

describe('fuzz: random play never breaks the state', () => {
  it('showcase, normal mode, 150 runs', () => {
    for (let seed = 1; seed <= 150; seed++) play(showcase(), seed, 80, false)
  })
  it('showcase, DM mode with overrides and jumps, 150 runs', () => {
    for (let seed = 1; seed <= 150; seed++) play(showcase(), seed, 80, true)
  })
  it('minimal, 50 runs', () => {
    for (let seed = 1; seed <= 50; seed++) play(minimal(), seed, 30, false)
  })
  it('replay is deterministic: same seed + same actions = same state', () => {
    const adv = showcase()
    for (const seed of [3, 17, 42]) {
      const { state, actions } = play(adv, seed, 60, true)
      let s = createRun(adv, { seed, mode: 'dm' })
      for (const a of actions) s = applyAction(adv, s, a, 'dm')
      expect(s).toEqual(state)
    }
  })
})
