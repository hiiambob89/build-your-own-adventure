// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { testEffects } from '../../engine/sandbox'
import { loadAdventure, type Adventure, type Condition, type Effect } from '../../schema'
import showcaseJson from '../../templates/samples/showcase.adventure.json'
import { LogicContext } from './common'
import { ConditionEditor } from './ConditionEditor'
import { EffectListEditor } from './EffectListEditor'

const showcase = (): Adventure => {
  const r = loadAdventure(showcaseJson)
  if (!r.ok) throw new Error('bad sample')
  return r.data
}
afterEach(() => cleanup())

let latest: Effect[] | undefined
function Effects({ initial }: { initial?: Effect[] }) {
  const [v, setV] = useState<Effect[] | undefined>(initial)
  latest = v
  return (
    <LogicContext.Provider value={{ adventure: showcase(), bindings: [] }}>
      <EffectListEditor value={v} onChange={setV} />
    </LogicContext.Provider>
  )
}

let latestCond: Condition | undefined
function Cond({ initial }: { initial: Condition }) {
  const [v, setV] = useState<Condition>(initial)
  latestCond = v
  return (
    <LogicContext.Provider value={{ adventure: showcase(), bindings: [] }}>
      <ConditionEditor value={v} onChange={setV} />
    </LogicContext.Provider>
  )
}

describe('effect wizard', () => {
  it('adds a give-item block and edits it', () => {
    render(<Effects />)
    fireEvent.click(screen.getByRole('button', { name: '+ Add' }))
    fireEvent.click(screen.getByRole('button', { name: 'Give an item' }))
    fireEvent.change(screen.getByLabelText('Item'), { target: { value: 'torch' } })
    expect(latest).toEqual([{ type: 'giveItem', target: 'actingCharacter', itemId: 'torch', qty: 1 }])
    expect(screen.getByText(/give 1× Torch to the acting character/)).toBeTruthy()
  })

  it('inserts a recipe (trap) with nested success/failure and a remembered victim', () => {
    render(<Effects />)
    fireEvent.click(screen.getByRole('button', { name: '+ Add' }))
    fireEvent.click(screen.getByRole('button', { name: /Trap/ }))
    const roll = latest![0]
    expect(roll.type).toBe('roll')
    if (roll.type === 'roll') {
      expect(roll.failure?.[0]).toMatchObject({ type: 'damage', as: 'victim' })
      expect(roll.chance.modifiers?.[0]).toMatchObject({ type: 'perStatPoint', statId: 'DEX' })
    }
  })

  it('reorders, duplicates and deletes blocks', () => {
    render(
      <Effects
        initial={[
          { type: 'message', text: 'one' },
          { type: 'message', text: 'two' },
        ]}
      />,
    )
    fireEvent.click(screen.getAllByTitle('Move down')[0])
    expect(latest!.map((e) => (e as { text: string }).text)).toEqual(['two', 'one'])
    fireEvent.click(screen.getAllByTitle('Duplicate')[0])
    expect(latest).toHaveLength(3)
    fireEvent.click(screen.getAllByTitle('Delete')[0])
    expect(latest).toHaveLength(2)
  })

  it('target picker: switch to "pick automatically" lowest HP', () => {
    render(<Effects initial={[{ type: 'damage', target: 'actingCharacter', amount: 2 }]} />)
    fireEvent.click(screen.getByText(/takes 2 damage/))
    fireEvent.change(screen.getByLabelText('Who'), { target: { value: 'select' } })
    expect(latest![0]).toMatchObject({ target: { type: 'select', pick: 'random', from: 'group' } })
  })
})

describe('condition editor', () => {
  it('switches type and builds an ALL group', () => {
    render(<Cond initial={{ type: 'always' }} />)
    fireEvent.change(screen.getByLabelText('Check'), { target: { value: 'all' } })
    fireEvent.click(screen.getByRole('button', { name: '+ check' }))
    expect(latestCond).toMatchObject({ type: 'all', conditions: [{ type: 'hasItem' }] })
  })
  it('wraps a single check with + and… / + or… / NOT, and nests a group', () => {
    const { unmount } = render(<Cond initial={{ type: 'formula', formula: 'turns > 3' }} />)
    fireEvent.click(screen.getByRole('button', { name: '+ or…' }))
    expect(latestCond).toMatchObject({ type: 'any', conditions: [{ type: 'formula' }, { type: 'hasItem' }] })
    fireEvent.click(screen.getByRole('button', { name: /\+ group/ }))
    expect(latestCond).toMatchObject({ type: 'any', conditions: [{}, {}, { type: 'all', conditions: [{ type: 'hasItem' }] }] })
    unmount()
    render(<Cond initial={{ type: 'formula', formula: 'turns > 3' }} />)
    fireEvent.click(screen.getByRole('button', { name: 'NOT' }))
    expect(latestCond).toMatchObject({ type: 'not', condition: { type: 'formula' } })
  })
})

describe('sandbox (Test this)', () => {
  it('runs a block against a throwaway run and reports the log', () => {
    const r = testEffects(showcase(), [{ type: 'damage', target: 'actingCharacter', amount: 3 }, { type: 'message', text: 'ouch' }], { seed: 1 })
    expect(r.log.map((l) => l.message)).toEqual(expect.arrayContaining(['Brann takes 2 damage (14 → 12).', 'ouch']))
    expect(r.after.characters.brann.hp!.current).toBe(12)
    expect(r.before.characters.brann.hp!.current).toBe(14)
  })
  it('auto-answers player choices', () => {
    const r = testEffects(showcase(), [{ type: 'bind', target: { type: 'choose', by: 'actingPlayer', from: 'group', prompt: 'Who?' }, as: 'x' }, { type: 'message', text: 'chose {x.name}' }])
    expect(r.log.some((l) => l.message === 'chose Brann')).toBe(true)
  })
})
