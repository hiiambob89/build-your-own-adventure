/** Test helpers for engine tests. */
import minimalJson from '../templates/samples/minimal.adventure.json'
import showcaseJson from '../templates/samples/showcase.adventure.json'
import { createEmptyAdventure, loadAdventure, type Action, type Adventure, type RunState } from '../schema'
import { applyAction } from './applyAction'
import { getChoiceViews } from './choices'
import { indexAdventure, type EngineContext } from './context'
import { createRun } from './createRun'
import { createRng } from './rng'

export function load(json: unknown): Adventure {
  const r = loadAdventure(json)
  if (!r.ok) throw new Error(JSON.stringify(r.errors, null, 2))
  return r.data
}

export const minimal = () => load(minimalJson)
export const showcase = () => load(showcaseJson)

/** Build an adventure from the empty template + overrides. */
export function adventure(patch: Partial<Adventure> = {}): Adventure {
  const a = createEmptyAdventure('Test')
  return load({ ...a, ...patch })
}

export function ctxFor(adv: Adventure, state: RunState): EngineContext {
  return { idx: indexAdventure(adv), state, rng: createRng(state.rng.state), actor: 'player', actionType: 'test' }
}

/** Deep-freeze to prove the reducer never mutates its input. */
export function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object') {
    Object.freeze(o)
    for (const v of Object.values(o)) deepFreeze(v)
  }
  return o
}

/** Small driver: keeps adventure + state, dispatches actions, finds choices by label. */
export class Driver {
  adv: Adventure
  state: RunState
  constructor(adv: Adventure, seed = 1, mode: 'normal' | 'dm' = 'normal') {
    this.adv = adv
    this.state = createRun(adv, { seed, mode })
  }
  act(action: Action, actor: 'player' | 'dm' = 'player') {
    this.state = applyAction(this.adv, this.state, action, actor)
    return this
  }
  dm(action: Action) {
    return this.act(action, 'dm')
  }
  views() {
    return getChoiceViews(this.adv, this.state)
  }
  choiceId(label: string | RegExp) {
    const all = this.adv.nodes.flatMap((n) => n.choices).concat(this.adv.pools.flatMap((p) => p.entries.flatMap((e) => e.node.choices)))
    const c = all.find((x) => (typeof label === 'string' ? x.label === label : label.test(x.label)))
    if (!c) throw new Error(`No choice "${label}"`)
    return c.id
  }
  choose(label: string | RegExp, actorIds?: string[], actor: 'player' | 'dm' = 'player') {
    return this.act({ type: 'takeChoice', choiceId: this.choiceId(label), actorIds }, actor)
  }
  get node() {
    return this.state.groups.find((g) => g.id === this.state.activeGroupId)!.nodeId
  }
  char(id: string) {
    return this.state.characters[id]
  }
  logText() {
    return this.state.log.map((l) => l.message)
  }
  lastLogs(n = 10) {
    return this.logText().slice(-n)
  }
}
