/**
 * Editor store: the adventure being edited, selection, and editor undo/redo (separate from DM undo).
 * Every edit is an immutable update through `update()`, so React Flow and validation re-render correctly.
 * Autosaves to localStorage (debounced) after each change.
 */
import { create } from 'zustand'
import { newId, newNode, type Adventure, type Choice, type StoryNode } from '../schema'
import { getPrefs, saveAdventure, setPrefs } from '../storage'

const UNDO_CAP = 100
const COALESCE_MS = 1000

export type Selection =
  | { kind: 'node'; id: string }
  | { kind: 'choice'; nodeId: string; id: string }
  | { kind: 'library'; tab: LibraryTab; id?: string }
  | { kind: 'settings' }
  | { kind: 'testlab'; id?: string }
  | undefined

export const LIBRARY_TABS = ['stats', 'tags', 'classes', 'characters', 'items', 'enemies', 'pools', 'lore', 'currencies', 'shops', 'scatter', 'triggers'] as const
export type LibraryTab = (typeof LIBRARY_TABS)[number]

export interface EditorState {
  adventure?: Adventure
  selection: Selection
  past: Adventure[]
  future: Adventure[]
  saveError?: string
  savedAt?: number
  /** last coalescing key + time, so typing in one field is one undo step */
  lastKey?: string
  lastAt?: number
  open(adv: Adventure): void
  close(): void
  select(sel: Selection): void
  /** Apply an immutable change. `key` coalesces rapid edits (e.g. typing) into one undo step. */
  update(fn: (a: Adventure) => Adventure, key?: string): void
  undo(): void
  redo(): void
  // ---- convenience mutators
  addNode(type: StoryNode['type'], position: { x: number; y: number }, title?: string): string
  updateNode(id: string, patch: Partial<StoryNode>, key?: string): void
  deleteNodes(ids: string[]): void
  moveNode(id: string, position: { x: number; y: number }): void
  addChoice(nodeId: string, to?: string): string
  updateChoice(nodeId: string, choiceId: string, patch: Partial<Choice>, key?: string): void
  deleteChoice(nodeId: string, choiceId: string): void
  moveChoice(nodeId: string, choiceId: string, dir: -1 | 1): void
}

/** Map over every node (main + encounter entry nodes). */
export function mapNodes(a: Adventure, fn: (n: StoryNode) => StoryNode): Adventure {
  return {
    ...a,
    nodes: a.nodes.map(fn),
    pools: a.pools.map((p) => ({ ...p, entries: p.entries.map((e) => ({ ...e, node: fn(e.node) })) })),
  }
}

export function findNodeAnywhere(a: Adventure, id: string): StoryNode | undefined {
  return a.nodes.find((n) => n.id === id) ?? a.pools.flatMap((p) => p.entries).find((e) => e.node.id === id)?.node
}

let saveTimer: ReturnType<typeof setTimeout> | undefined
function scheduleSave(get: () => EditorState, set: (p: Partial<EditorState>) => void) {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    const a = get().adventure
    if (!a) return
    const r = saveAdventure(a)
    set(r.ok ? { saveError: undefined, savedAt: Date.now() } : { saveError: r.error })
  }, 800)
}

export const useEditor = create<EditorState>((set, get) => ({
  selection: undefined,
  past: [],
  future: [],
  open(adv) {
    set({ adventure: adv, selection: undefined, past: [], future: [], lastKey: undefined })
    setPrefs({ ...getPrefs(), lastAdventureId: adv.id })
    const r = saveAdventure(adv)
    if (!r.ok) set({ saveError: r.error })
  },
  close() {
    set({ adventure: undefined, selection: undefined, past: [], future: [] })
  },
  select(selection) {
    set({ selection })
  },
  update(fn, key) {
    const { adventure, past, lastKey, lastAt } = get()
    if (!adventure) return
    const next = { ...fn(adventure), updatedAt: new Date().toISOString() }
    const now = Date.now()
    const coalesce = key !== undefined && key === lastKey && lastAt !== undefined && now - lastAt < COALESCE_MS
    set({
      adventure: next,
      past: coalesce ? past : [...past.slice(-(UNDO_CAP - 1)), adventure],
      future: [],
      lastKey: key,
      lastAt: now,
    })
    scheduleSave(get, set)
  },
  undo() {
    const { past, adventure, future } = get()
    if (!past.length || !adventure) return
    set({ adventure: past[past.length - 1], past: past.slice(0, -1), future: [adventure, ...future], lastKey: undefined })
    scheduleSave(get, set)
  },
  redo() {
    const { past, adventure, future } = get()
    if (!future.length || !adventure) return
    set({ adventure: future[0], past: [...past, adventure], future: future.slice(1), lastKey: undefined })
    scheduleSave(get, set)
  },

  addNode(type, position, title) {
    const n = newNode(type, position, title)
    get().update((a) => {
      // only one start node: demote the old one
      const nodes = type === 'start' ? a.nodes.map((x) => (x.type === 'start' ? { ...x, type: 'story' as const } : x)) : a.nodes
      return { ...a, nodes: [...nodes, n] }
    })
    set({ selection: { kind: 'node', id: n.id } })
    return n.id
  },
  updateNode(id, patch, key) {
    get().update((a) => {
      let next = mapNodes(a, (n) => (n.id === id ? { ...n, ...patch } : n))
      if (patch.type === 'start') next = { ...next, nodes: next.nodes.map((n) => (n.id !== id && n.type === 'start' ? { ...n, type: 'story' } : n)) }
      return next
    }, key ?? `node:${id}:${Object.keys(patch).join(',')}`)
  },
  deleteNodes(ids) {
    // dangling references are left for the problems panel to report (so nothing disappears silently)
    get().update((a) => ({
      ...a,
      nodes: a.nodes.filter((n) => !ids.includes(n.id)),
      editor: a.editor?.folders ? { ...a.editor, folders: a.editor.folders.map((f) => ({ ...f, nodeIds: f.nodeIds.filter((x) => !ids.includes(x)) })) } : a.editor,
    }))
    set({ selection: undefined })
  },
  moveNode(id, position) {
    get().update((a) => mapNodes(a, (n) => (n.id === id ? { ...n, position } : n)), `move:${id}`)
  },
  addChoice(nodeId, to) {
    const c: Choice = { id: newId(), label: 'New choice', resolution: { type: 'goto', to: to ?? '$stay' } }
    get().update((a) => mapNodes(a, (n) => (n.id === nodeId ? { ...n, choices: [...n.choices, c] } : n)))
    set({ selection: { kind: 'choice', nodeId, id: c.id } })
    return c.id
  },
  updateChoice(nodeId, choiceId, patch, key) {
    get().update(
      (a) => mapNodes(a, (n) => (n.id === nodeId ? { ...n, choices: n.choices.map((c) => (c.id === choiceId ? { ...c, ...patch } : c)) } : n)),
      key ?? `choice:${choiceId}:${Object.keys(patch).join(',')}`,
    )
  },
  deleteChoice(nodeId, choiceId) {
    get().update((a) => mapNodes(a, (n) => (n.id === nodeId ? { ...n, choices: n.choices.filter((c) => c.id !== choiceId) } : n)))
    set({ selection: { kind: 'node', id: nodeId } })
  },
  moveChoice(nodeId, choiceId, dir) {
    get().update((a) =>
      mapNodes(a, (n) => {
        if (n.id !== nodeId) return n
        const i = n.choices.findIndex((c) => c.id === choiceId)
        const j = i + dir
        if (i < 0 || j < 0 || j >= n.choices.length) return n
        const choices = [...n.choices]
        ;[choices[i], choices[j]] = [choices[j], choices[i]]
        return { ...n, choices }
      }),
    )
  },
}))

/** Targets of a choice (for edges). */
export function choiceTargets(c: Choice): { to: string; label?: string; kind: 'goto' | 'success' | 'failure' | 'weighted' }[] {
  const r = c.resolution
  if (r.type === 'goto') return [{ to: r.to, kind: 'goto' }]
  if (r.type === 'check')
    return [
      { to: r.success.to, kind: 'success', label: '✓' },
      { to: r.failure.to, kind: 'failure', label: '✗' },
    ]
  return r.outcomes.map((o) => ({ to: o.to, kind: 'weighted' as const, label: `${o.label ? o.label + ' ' : ''}${o.weight}` }))
}
