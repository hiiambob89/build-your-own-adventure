// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createEmptyAdventure, loadAdventure, type Adventure } from '../schema'
import { setStorage, type KV } from '../storage'
import showcaseJson from '../templates/samples/showcase.adventure.json'
import { ChoicePanel } from './panels/ChoicePanel'
import { LibraryPanel } from './panels/LibraryPanel'
import { NodePanel } from './panels/NodePanel'
import { SettingsPanel } from './panels/SettingsPanel'
import { findNodeAnywhere, useEditor } from './store'

function mem(): KV {
  const m = new Map<string, string>()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size } }
}
const showcase = (): Adventure => {
  const r = loadAdventure(showcaseJson)
  if (!r.ok) throw new Error('bad sample')
  return r.data
}
const adv = () => useEditor.getState().adventure!

beforeEach(() => setStorage(mem()))
afterEach(() => cleanup())

/** Re-render helper: panels read props, so re-render after store changes. */
function renderNode(id: string) {
  const r = render(<NodePanel adventure={adv()} node={findNodeAnywhere(adv(), id)!} onPlayFromHere={() => {}} />)
  return () => r.rerender(<NodePanel adventure={adv()} node={findNodeAnywhere(adv(), id)!} onPlayFromHere={() => {}} />)
}

describe('NodePanel', () => {
  it('edits title/text, adds beats and choices', () => {
    useEditor.getState().open(createEmptyAdventure('T'))
    const id = adv().nodes[0].id
    const rerender = renderNode(id)
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Gate' } })
    fireEvent.change(screen.getByLabelText(/Text \(first slide\)/), { target: { value: 'A big gate.' } })
    fireEvent.click(screen.getByRole('button', { name: '+ Beat' }))
    fireEvent.click(screen.getByRole('button', { name: '+ Choice' }))
    rerender()
    const n = adv().nodes[0]
    expect(n.title).toBe('Gate')
    expect(n.text).toBe('A big gate.')
    expect(n.beats).toHaveLength(1)
    expect(n.choices).toHaveLength(1)
  })

  it('visual logic: add a "Say something" block to On enter; JSON escape hatch validates', () => {
    useEditor.getState().open(createEmptyAdventure('T'))
    const id = adv().nodes[0].id
    const rerender = renderNode(id)
    fireEvent.click(screen.getByRole('button', { name: /On enter/ }))
    fireEvent.click(screen.getAllByRole('button', { name: '+ Add' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Say something (narration)' }))
    rerender()
    fireEvent.change(screen.getByPlaceholderText(/A stone clips/), { target: { value: 'A cold wind.' } })
    expect(adv().nodes[0].onEnter).toEqual([{ type: 'message', text: 'A cold wind.' }])
    rerender()
    // JSON escape hatch rejects nonsense
    fireEvent.click(screen.getAllByTitle('Edit as JSON')[0])
    const box = document.querySelector('textarea.code') as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: '[{"type":"explode"}]' } })
    fireEvent.blur(box)
    expect(document.querySelector('.field .err')?.textContent).toMatch(/type/)
    expect(adv().nodes[0].onEnter).toEqual([{ type: 'message', text: 'A cold wind.' }])
  })
})

describe('ChoicePanel', () => {
  it('switches result to a check and sets the base chance', () => {
    useEditor.getState().open(createEmptyAdventure('T'))
    const nid = adv().nodes[0].id
    const cid = useEditor.getState().addChoice(nid)
    const r = render(<ChoicePanel adventure={adv()} node={adv().nodes[0]} choice={adv().nodes[0].choices[0]} />)
    fireEvent.change(screen.getByLabelText('Result'), { target: { value: 'check' } })
    r.rerender(<ChoicePanel adventure={adv()} node={adv().nodes[0]} choice={adv().nodes[0].choices[0]} />)
    fireEvent.change(screen.getByLabelText('Base chance %'), { target: { value: '65' } })
    const c = adv().nodes[0].choices.find((x) => x.id === cid)!
    expect(c.resolution.type).toBe('check')
    if (c.resolution.type === 'check') expect(c.resolution.chance.base).toBe(65)
  })

  it('gate display options appear once there is a requirement', () => {
    useEditor.getState().open(showcase())
    const node = findNodeAnywhere(adv(), 'shrine-after')!
    render(<ChoicePanel adventure={adv()} node={node} choice={node.choices.find((c) => c.id === 'c-password')!} />)
    expect((screen.getByLabelText('When locked') as HTMLSelectElement).value).toBe('tryAndFail')
    expect(screen.getByText('When they try and fail')).toBeTruthy()
  })
})

describe('LibraryPanel', () => {
  it('creates a stat and refuses invalid edits', () => {
    useEditor.getState().open(createEmptyAdventure('T'))
    const r = render(<LibraryPanel adventure={adv()} tab="stats" />)
    fireEvent.click(screen.getByRole('button', { name: '+ New' }))
    expect(adv().stats).toHaveLength(1)
    const id = adv().stats[0].id
    r.rerender(<LibraryPanel adventure={adv()} tab="stats" selectedId={id} />)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Strength' } })
    r.rerender(<LibraryPanel adventure={adv()} tab="stats" selectedId={id} />)
    fireEvent.change(screen.getByLabelText('Default'), { target: { value: '4' } })
    expect(adv().stats[0]).toMatchObject({ id, name: 'Strength', default: 4 })
    // JSON escape hatch still validates
    r.rerender(<LibraryPanel adventure={adv()} tab="stats" selectedId={id} />)
    fireEvent.click(screen.getByTitle('Edit as JSON'))
    const box = document.querySelector('textarea.code') as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: JSON.stringify({ id, name: 'Strength', default: 'lots' }) } })
    fireEvent.blur(box)
    expect(adv().stats[0].default).toBe(4)
  })

  it('pools: add an encounter with a return-to-path scene', () => {
    useEditor.getState().open(createEmptyAdventure('T'))
    const r = render(<LibraryPanel adventure={adv()} tab="pools" />)
    fireEvent.click(screen.getByRole('button', { name: '+ New pool' }))
    const pid = adv().pools[0].id
    r.rerender(<LibraryPanel adventure={adv()} tab="pools" selectedId={pid} />)
    fireEvent.click(screen.getByRole('button', { name: '+ Encounter' }))
    const e = adv().pools[0].entries[0]
    expect(e.node.type).toBe('encounter')
    expect(e.node.choices[0].resolution).toEqual({ type: 'goto', to: '$return' })
  })
})

describe('SettingsPanel', () => {
  it('toggles health', () => {
    useEditor.getState().open(createEmptyAdventure('T'))
    render(<SettingsPanel adventure={adv()} />)
    const health = within(screen.getByText('Health on').closest('label')!).getByRole('checkbox')
    fireEvent.click(health)
    expect(adv().settings.healthEnabled).toBe(true)
  })
})
