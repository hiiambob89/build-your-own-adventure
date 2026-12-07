import { beforeEach, describe, expect, it } from 'vitest'
import { createEmptyAdventure } from '../schema'
import { setStorage, type KV } from '../storage'
import { useEditor } from './store'

function mem(): KV {
  const m = new Map<string, string>()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size } }
}

beforeEach(() => {
  setStorage(mem())
  useEditor.getState().open(createEmptyAdventure('T'))
})

describe('editor store', () => {
  it('adds nodes and choices, keeps one start node', () => {
    const s = useEditor.getState()
    const a = s.addNode('story', { x: 100, y: 0 })
    const c = useEditor.getState().addChoice(useEditor.getState().adventure!.nodes[0].id, a)
    expect(useEditor.getState().adventure!.nodes).toHaveLength(2)
    expect(useEditor.getState().adventure!.nodes[0].choices[0].id).toBe(c)
    useEditor.getState().addNode('start', { x: 0, y: 200 })
    expect(useEditor.getState().adventure!.nodes.filter((n) => n.type === 'start')).toHaveLength(1)
  })

  it('undo/redo, and typing coalesces into one step', () => {
    const id = useEditor.getState().adventure!.nodes[0].id
    useEditor.getState().updateNode(id, { text: 'H' })
    useEditor.getState().updateNode(id, { text: 'He' })
    useEditor.getState().updateNode(id, { text: 'Hel' })
    expect(useEditor.getState().past).toHaveLength(1)
    useEditor.getState().undo()
    expect(useEditor.getState().adventure!.nodes[0].text).toBe('')
    useEditor.getState().redo()
    expect(useEditor.getState().adventure!.nodes[0].text).toBe('Hel')
  })

  it('reorders and deletes choices; deleting a node leaves refs for the problems panel', () => {
    const start = useEditor.getState().adventure!.nodes[0].id
    const b = useEditor.getState().addNode('ending', { x: 0, y: 0 })
    const c1 = useEditor.getState().addChoice(start, b)
    const c2 = useEditor.getState().addChoice(start, b)
    useEditor.getState().moveChoice(start, c2, -1)
    expect(useEditor.getState().adventure!.nodes[0].choices.map((c) => c.id)).toEqual([c2, c1])
    useEditor.getState().deleteChoice(start, c2)
    useEditor.getState().deleteNodes([b])
    const ch = useEditor.getState().adventure!.nodes[0].choices[0]
    expect(ch.resolution).toEqual({ type: 'goto', to: b })
  })
})

describe('folders', () => {
  it('create, move a scene between folders, move folder contents, delete keeps scenes', () => {
    const s = () => useEditor.getState()
    const start = s().adventure!.nodes[0].id
    const b = s().addNode('story', { x: 300, y: 0 })
    const f1 = s().createFolder('Village', [start, b])
    expect(s().adventure!.editor!.folders![0]).toMatchObject({ name: 'Village', nodeIds: [start, b] })
    const f2 = s().createFolder('Forest', [b]) // b moves out of Village
    expect(s().adventure!.editor!.folders!.find((f) => f.id === f1)!.nodeIds).toEqual([start])
    s().setNodeFolder(b, f1)
    expect(s().adventure!.editor!.folders!.find((f) => f.id === f2)!.nodeIds).toEqual([])
    s().moveNodesBy([start, b], 10, 20)
    expect(s().adventure!.nodes.find((n) => n.id === b)!.position).toEqual({ x: 310, y: 20 })
    s().updateFolder(f1, { collapsed: true })
    expect(s().adventure!.editor!.folders!.find((f) => f.id === f1)!.collapsed).toBe(true)
    s().deleteFolder(f1)
    expect(s().adventure!.nodes).toHaveLength(2)
  })
})

describe('duplicateNode / remapIds', () => {
  it('copies a scene with fresh ids, keeps outside targets, rewrites internal refs', () => {
    const s = () => useEditor.getState()
    const a = s().adventure!.nodes[0].id
    const b = s().addNode('story', { x: 300, y: 0 }, 'B')
    s().addChoice(a, b)
    s().updateNode(a, { beats: [{ id: 'beat1', text: 'beat1' }] } as never)
    const c = s().adventure!.nodes.find((n) => n.id === a)!.choices[0]
    s().updateNode(a, { choices: [{ ...c, fromBeat: 'beat1' }] } as never)
    const copyId = s().duplicateNode(a)!
    const copy = s().adventure!.nodes.find((n) => n.id === copyId)!
    expect(copy.type).toBe('story')
    expect(copy.choices[0].id).not.toBe(c.id)
    expect(copy.choices[0].resolution).toMatchObject({ to: b })
    expect(copy.beats![0].id).not.toBe('beat1')
    expect(copy.beats![0].text).toBe('beat1') // prose untouched
    expect(copy.choices[0].fromBeat).toBe(copy.beats![0].id)
  })
})

describe('nested folders', () => {
  it('auto-nests, collects deep scenes, delete lifts sub-folders, cycles are safe', async () => {
    const { folderNodeIdsDeep, folderAncestors, folderDescendants } = await import('./store')
    const s = () => useEditor.getState()
    const a = s().adventure!.nodes[0].id
    const b = s().addNode('story', { x: 300, y: 0 })
    const c = s().addNode('story', { x: 600, y: 0 })
    const outer = s().createFolder('Dungeon', [a, b, c])
    const inner = s().createFolder('Crypt', [b, c])
    const fs = () => s().adventure!.editor!.folders!
    expect(fs().find((f) => f.id === inner)!.parentId).toBe(outer)
    expect(folderNodeIdsDeep(fs(), outer).sort()).toEqual([a, b, c].sort())
    expect(folderAncestors(fs(), inner).map((f) => f.id)).toEqual([outer])
    expect([...folderDescendants(fs(), outer)]).toEqual([inner])
    // a cycle in hand-edited JSON must not hang
    s().updateFolder(outer, { parentId: inner })
    expect(folderAncestors(fs(), inner).length).toBeLessThanOrEqual(2)
    s().updateFolder(outer, { parentId: undefined })
    s().deleteFolder(outer)
    expect(fs().find((f) => f.id === inner)!.parentId).toBeUndefined()
  })
})
