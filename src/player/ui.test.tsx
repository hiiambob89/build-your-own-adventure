// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Home } from '../app/Home'
import { createRun } from '../engine'
import { loadAdventure, type Adventure } from '../schema'
import { setStorage, type KV } from '../storage'
import showcaseJson from '../templates/samples/showcase.adventure.json'
import { DisplayView } from './display/DisplayView'
import { PlayScreen } from './PlayScreen'
import { usePlayer } from './store'

function memoryStorage(): KV {
  const m = new Map<string, string>()
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size
    },
  }
}

const showcase = (): Adventure => {
  const r = loadAdventure(showcaseJson)
  if (!r.ok) throw new Error('bad sample')
  return r.data
}

beforeEach(() => {
  setStorage(memoryStorage())
  usePlayer.getState().close()
  location.hash = ''
})
afterEach(() => cleanup())

describe('Home', () => {
  it('lists samples and starts a DM run', () => {
    render(<Home />)
    expect(screen.getByText('The Sunken Shrine (feature showcase)')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Run as DM' })[0])
    expect(usePlayer.getState().run?.mode).toBe('dm')
    expect(location.hash).toBe('#/dm')
  })
})

describe('PlayScreen (player)', () => {
  it('takes choices, shows narration, picks up and continues beats', () => {
    act(() => usePlayer.getState().start(showcase(), { seed: 1 }))
    render(<PlayScreen dm={false} />)
    expect(screen.getByRole('heading', { name: 'Village of Fenmoor' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Take the river road/ }))
    expect(screen.getByRole('heading', { name: 'River road' })).toBeTruthy()
    expect(within(screen.getByLabelText('What happened')).getByText(/Take the river road/)).toBeTruthy()
  })

  it('beats: Continue reveals the next slide and then the choices', () => {
    act(() => usePlayer.getState().start(showcase(), { seed: 1, startNodeId: 'shrine' }))
    render(<PlayScreen dm={false} />)
    expect(screen.queryByRole('button', { name: /Use the altar/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByText(/floor tiles shift/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Use the altar/ })).toBeTruthy()
    // explore section
    expect(within(screen.getByLabelText('Look around')).getByRole('button', { name: /Examine the carvings/ })).toBeTruthy()
  })

  it('chalice prompt: a player picks who drinks', () => {
    act(() => usePlayer.getState().start(showcase(), { seed: 1, startNodeId: 'shrine' }))
    render(<PlayScreen dm={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(screen.getByRole('button', { name: /Drink from the chalice/ }))
    const dialog = screen.getByRole('dialog', { name: /Who drinks/ })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mira' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Below the altar' })).toBeTruthy()
  })

  it('party: clicking a character makes them act; using a potion consumes it', () => {
    act(() => usePlayer.getState().start(showcase(), { seed: 1 }))
    render(<PlayScreen dm={false} />)
    fireEvent.click(screen.getByText('Osric'))
    expect(usePlayer.getState().run!.currentActorIds).toEqual(['osric'])
    fireEvent.click(screen.getByRole('button', { name: 'Use' }))
    expect(usePlayer.getState().run!.characters.osric.items['healing-potion']).toBe(1)
  })

  it('shop: buy a torch', () => {
    act(() => usePlayer.getState().start(showcase(), { seed: 1 }))
    render(<PlayScreen dm={false} />)
    const shop = screen.getByLabelText('Shop')
    const torchRow = within(shop).getByText('Torch').closest('li')!
    fireEvent.click(within(torchRow as HTMLElement).getByRole('button', { name: 'Buy' }))
    expect(usePlayer.getState().run!.characters.brann.items.torch).toBe(2)
    expect(usePlayer.getState().run!.characters.brann.money?.gold).toBe(3)
  })
})

describe('PlayScreen (DM)', () => {
  it('force a failure, enter a dice roll, edit HP, undo', () => {
    act(() => usePlayer.getState().start(showcase(), { seed: 1, mode: 'dm', startNodeId: 'goblin-camp' }))
    render(<PlayScreen dm={true} />)
    const dmPanel = screen.getByLabelText('DM controls')
    fireEvent.change(within(dmPanel).getByLabelText('Dice roll 1-100'), { target: { value: '99' } })
    fireEvent.click(within(dmPanel).getByRole('button', { name: 'Use my roll' }))
    expect(within(dmPanel).getByText(/Armed: Next roll: 99/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Intimidate him/ }))
    expect(usePlayer.getState().run!.log.some((l) => /DM rolled 99 — failure/.test(l.message))).toBe(true)
    const hp = usePlayer.getState().run!.characters.brann.hp!.current
    fireEvent.click(within(dmPanel).getByRole('button', { name: '−1 HP' }))
    expect(usePlayer.getState().run!.characters.brann.hp!.current).toBe(hp - 1)
    fireEvent.click(within(dmPanel).getByRole('button', { name: /Undo/ }))
    expect(usePlayer.getState().run!.characters.brann.hp!.current).toBe(hp)
  })
})

describe('DisplayView', () => {
  it('renders the synced state and hides DM-only info', async () => {
    const adv = showcase()
    const run = createRun(adv, { seed: 1, mode: 'dm' })
    render(<DisplayView />)
    expect(screen.getByText(/Waiting for the game/)).toBeTruthy()
    const bc = new BroadcastChannel('cyoa-run')
    await act(async () => {
      bc.postMessage({ type: 'state', adventure: adv, run, showOdds: false, playersClick: false })
      await new Promise((r) => setTimeout(r, 30))
    })
    expect(screen.getByRole('heading', { name: 'Village of Fenmoor' })).toBeTruthy()
    expect(screen.getByText('Take the forest road')).toBeTruthy()
    expect(screen.queryByText(/DM controls/)).toBeNull()
    bc.close()
  })
})
