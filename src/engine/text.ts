/**
 * Placeholders in node text and messages:
 *   {acting.name} {initiator.name} {self.name} {<binding>.name}   character names
 *   {enemies.<enemyId>} {enemies}                                 counts in the active encounter
 *   {= <formula>}                                                 any formula, e.g. {= game.alarm * 10}
 *   {if <formula>}shown when non-zero{else}otherwise{end}         conditional text (nests; {else} optional)
 * Unknown placeholders are left as-is so authors can see typos.
 */
import type { Adventure, RunState } from '../schema'
import { indexAdventure, type EngineContext } from './context'
import { charRoot, evalFormula } from './formula/env'
import { createRng } from './rng'
import type { Scope } from './targets'

/**
 * Expand {if f}…{else}…{end} blocks (innermost first is not needed: we scan for the outermost and recurse).
 * Unclosed blocks are left as typed so the author can spot them.
 */
export function expandConditionals(text: string, test: (formula: string) => boolean): string {
  const open = /\{if\s+([^{}]+)\}/g
  const m = open.exec(text)
  if (!m) return text
  const tags = /\{(if\s+[^{}]+|else|end)\}/g
  tags.lastIndex = m.index + m[0].length
  let depth = 0
  let elseAt: { start: number; end: number } | undefined
  for (let t = tags.exec(text); t; t = tags.exec(text)) {
    if (t[1].startsWith('if')) depth++
    else if (t[1] === 'else' && depth === 0 && !elseAt) elseAt = { start: t.index, end: t.index + t[0].length }
    else if (t[1] === 'end') {
      if (depth > 0) {
        depth--
        continue
      }
      const thenPart = text.slice(m.index + m[0].length, elseAt ? elseAt.start : t.index)
      const elsePart = elseAt ? text.slice(elseAt.end, t.index) : ''
      const chosen = test(m[1].trim()) ? thenPart : elsePart
      return text.slice(0, m.index) + expandConditionals(chosen, test) + expandConditionals(text.slice(t.index + t[0].length), test)
    }
  }
  return text // unclosed
}

export function renderText(ctx: EngineContext, text: string, scope: Scope = { bindings: {} }): string {
  const truthy = (f: string) => {
    try {
      return evalFormula(ctx, f, scope) !== 0
    } catch {
      return false
    }
  }
  return expandConditionals(text, truthy).replace(/\{([^{}]+)\}/g, (whole, inner: string) => {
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
