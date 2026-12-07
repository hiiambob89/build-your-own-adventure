import { describe, expect, it } from 'vitest'
import { expandConditionals, renderText } from './text'
import { validateAdventure } from './validate'
import { ctxFor, Driver, showcase } from './testkit'

describe('conditional text', () => {
  const t = (f: string) => f === 'yes'
  it('picks a branch, supports else, nesting, and leaves unclosed blocks alone', () => {
    expect(expandConditionals('a{if yes}B{end}c', t)).toBe('aBc')
    expect(expandConditionals('a{if no}B{else}C{end}d', t)).toBe('aCd')
    expect(expandConditionals('{if yes}1{if no}2{else}3{end}4{else}5{end}', t)).toBe('134')
    expect(expandConditionals('{if yes}x{end} and {if no}y{else}z{end}', t)).toBe('x and z')
    expect(expandConditionals('{if yes}never closed', t)).toBe('{if yes}never closed')
  })
  it('evaluates formulas against the run, together with other placeholders', () => {
    const d = new Driver(showcase(), 1)
    const ctx = ctxFor(d.adv, d.state)
    expect(renderText(ctx, '{if party.max(STR) >= 6}Strong{else}Weak{end} party, {acting.name}.')).toBe(`Strong party, ${d.state.characters[d.state.currentActorIds[0]].name}.`)
    expect(renderText(ctx, '{if nonsense((}A{else}B{end}')).toBe('B')
  })
  it('validation checks the formula and the pairing', () => {
    const a = showcase()
    a.nodes[0].text = '{if game.nope_tag > 1}x{end} {if 1}unclosed'
    const msgs = validateAdventure(a).map((p) => p.message).join('\n')
    expect(msgs).toMatch(/don't pair up/)
  })
})
