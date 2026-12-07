/**
 * Placeholders in node text and messages:
 *   {acting.name} {initiator.name} {self.name} {<binding>.name}   character names
 *   {enemies.<enemyId>} {enemies}                                 counts in the active encounter
 *   {= <formula>}                                                 any formula, e.g. {= game.alarm * 10}
 * Unknown placeholders are left as-is so authors can see typos.
 */
import type { Adventure, RunState } from '../schema'
import { indexAdventure, type EngineContext } from './context'
import { charRoot, evalFormula } from './formula/env'
import { createRng } from './rng'
import type { Scope } from './targets'

export function renderText(ctx: EngineContext, text: string, scope: Scope = { bindings: {} }): string {
  return text.replace(/\{([^{}]+)\}/g, (whole, inner: string) => {
    const body = inner.trim()
    if (body.startsWith('=')) return String(Math.trunc(evalFormula(ctx, body.slice(1).trim(), scope)))
    const parts = body.split('.')
    if (parts[0] === 'enemies') {
      const enemies = ctx.state.activeEncounter?.enemies ?? []
      if (parts[1]) return String(enemies.filter((e) => e.enemyId === parts[1]).reduce((a, e) => a + e.count, 0))
      return String(enemies.reduce((a, e) => a + e.count, 0))
    }
    if (parts.length === 2 && parts[1] === 'name') {
      const id = charRoot(ctx, scope, parts[0])
      if (id) return ctx.state.characters[id]?.name ?? whole
      if (id === undefined) return 'someone'
    }
    return whole
  })
}

/** Render a node's text for the UI without touching the given state. */
export function renderForView(adventure: Adventure, state: RunState, text: string): string {
  const scratch = structuredClone(state)
  return renderText({ idx: indexAdventure(adventure), state: scratch, rng: createRng(scratch.rng.state), actor: 'view', actionType: 'view' }, text)
}
