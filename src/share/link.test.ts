import { describe, expect, it } from 'vitest'
import showcaseJson from '../templates/samples/showcase.adventure.json'
import { loadAdventure, type Adventure } from '../schema'
import { dataFromLink, decodeAdventure, encodeAdventure } from './link'

const showcase = () => {
  const r = loadAdventure(showcaseJson)
  if (!r.ok) throw new Error()
  return r.data as Adventure
}

describe('share links', () => {
  it('round-trips an adventure and stays small', async () => {
    const a = showcase()
    a.editor = { ...a.editor, viewport: { x: 1, y: 2, zoom: 1 } }
    const data = await encodeAdventure(a)
    expect(data.startsWith('1.')).toBe(true)
    expect(data).toMatch(/^[A-Za-z0-9._-]+$/)
    expect(data.length).toBeLessThan(12_000)
    const back = await decodeAdventure(data)
    expect(back.ok).toBe(true)
    if (back.ok) {
      expect(back.data.nodes).toEqual(a.nodes)
      expect(back.data.editor?.viewport).toBeUndefined()
    }
  })
  it('rejects damaged, cut-off and future links with a readable reason', async () => {
    const data = await encodeAdventure(showcase())
    for (const bad of [data.slice(0, data.length / 2), '1.!!!notbase64', '9.abc', '']) {
      const r = await decodeAdventure(bad)
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.errors[0].message.length).toBeGreaterThan(10)
    }
  })
  it('finds the data in a pasted link', () => {
    expect(dataFromLink('https://x.github.io/app/#/s/1.abc_-9')).toBe('1.abc_-9')
    expect(dataFromLink('nope')).toBeUndefined()
  })
})
