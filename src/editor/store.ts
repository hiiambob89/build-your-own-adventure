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
  | { kind: 'folder'; id: string }
  | undefined

export const LIBRARY_TABS = ['stats', 'tags', 'classes', 'characters', 'abilities', 'items', 'enemies', 'pools', 'lore', 'currencies', 'calcs', 'shops', 'scatter', 'triggers'] as const
export type LibraryTab = (typeof LIBRARY_TABS)[number]

export type Folder = NonNullable<NonNullable<Adventure['editor']>['folders']>[number]

export interface EditorState {
  adventure?: Adventure
  selection: Selection
  past: Adventure[]
  future: Adventure[]
  saveError?: string
  savedAt?: number
  /** canvas multi-selection (node ids), for "Folder from selection" */
  multi: string[]
  setMulti(ids: string[]): void
  createFolder(name: string, nodeIds: string[]): string
  updateFolder(id: string, patch: Partial<Folder>): void
  deleteFolder(id: string): void
  setNodeFolder(nodeId: string, folderId: string | undefined): void
  moveNodesBy(ids: string[], dx: number, dy: number): void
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
  /** Copy a main-graph scene (new ids for it and everything inside it), offset on the canvas. Returns the new id. */
  duplicateNode(id: string): string | undefined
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
  multi: [],
  setMulti(ids) {
    const cur = get().multi
    if (cur.length === ids.length && cur.every((x, i) => x === ids[i])) return
    set({ multi: ids })
  },
  createFolder(name, nodeIds) {
    const id = newId()
    get().update((a) => {
      const before = a.editor?.folders ?? []
      // all picked scenes already share one folder → the new folder goes inside it
      const homes = new Set(nodeIds.map((n) => before.find((f) => f.nodeIds.includes(n))?.id))
      const parentId = homes.size === 1 ? [...homes][0] : undefined
      const folders = before.map((f) => ({ ...f, nodeIds: f.nodeIds.filter((n) => !nodeIds.includes(n)) }))
      const colors = ['#c2410c', '#15803d', '#1d4ed8', '#7e22ce', '#b91c1c', '#0f766e', '#a16207']
      return { ...a, editor: { ...a.editor, folders: [...folders, { id, name, nodeIds, color: colors[folders.length % colors.length], ...(parentId ? { parentId } : {}) }] } }
    })
    set({ selection: { kind: 'folder', id } })
    return id
  },
  updateFolder(id, patch) {
    get().update((a) => ({ ...a, editor: { ...a.editor, folders: (a.editor?.folders ?? []).map((f) => (f.id === id ? { ...f, ...patch } : f)) } }), `folder:${id}:${Object.keys(patch)}`)
  },
  deleteFolder(id) {
    // sub-folders move up to the deleted folder's parent
    get().update((a) => {
      const all = a.editor?.folders ?? []
      const parent = all.find((f) => f.id === id)?.parentId
      return { ...a, editor: { ...a.editor, folders: all.filter((f) => f.id !== id).map((f) => (f.parentId === id ? { ...f, parentId: parent } : f)) } }
    })
    set({ selection: undefined })
  },
  setNodeFolder(nodeId, folderId) {
    get().update((a) => ({
      ...a,
      editor: {
        ...a.editor,
        folders: (a.editor?.folders ?? []).map((f) => ({
          ...f,
          nodeIds: f.id === folderId ? [...f.nodeIds.filter((n) => n !== nodeId), nodeId] : f.nodeIds.filter((n) => n !== nodeId),
        })),
      },
    }))
  },
  moveNodesBy(ids, dx, dy) {
    get().update((a) => mapNodes(a, (n) => (ids.includes(n.id) ? { ...n, position: { x: Math.round(n.position.x + dx), y: Math.round(n.position.y + dy) } } : n)))
  },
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
  duplicateNode(id) {
    const a = get().adventure
    const src = a?.nodes.find((n) => n.id === id)
    if (!a || !src) return undefined
    const copy = remapIds(structuredClone(src)) as StoryNode
    copy.position = { x: src.position.x + 40, y: src.position.y + 40 }
    copy.title = `${src.title || 'Scene'} (copy)`
    if (copy.type === 'start') copy.type = 'story'
    get().update((x) => {
      const folder = x.editor?.folders?.find((f) => f.nodeIds.includes(id))
      return {
        ...x,
        nodes: [...x.nodes, copy],
        editor: folder ? { ...x.editor, folders: x.editor!.folders!.map((f) => (f.id === folder.id ? { ...f, nodeIds: [...f.nodeIds, copy.id] } : f)) } : x.editor,
      }
    })
    set({ selection: { kind: 'node', id: copy.id } })
    return copy.id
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

/** Give every `id` inside a value a fresh id and rewrite internal references to those ids. */
export function remapIds<T>(value: T): T {
  const map = new Map<string, string>()
  const collect = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(collect)
    else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        if (k === 'id' && typeof x === 'string' && !map.has(x)) map.set(x, newId())
        collect(x)
      }
    }
  }
  collect(value)
  const PROSE = new Set(['label', 'text', 'title', 'description', 'prompt', 'name', 'message', 'formula', 'note'])
  const rewrite = (v: unknown): unknown => {
    if (typeof v === 'string') return map.get(v) ?? v
    if (Array.isArray(v)) return v.map(rewrite)
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, PROSE.has(k) ? x : rewrite(x)]))
    return v
  }
  return rewrite(value) as T
}

/** Folder helpers for nesting (`parentId`). */
export function folderDescendants(folders: Folder[], id: string): Set<string> {
  const out = new Set<string>()
  const walk = (pid: string) => {
    for (const f of folders) if (f.parentId === pid && !out.has(f.id)) (out.add(f.id), walk(f.id))
  }
  walk(id)
  return out
}
/** Own scenes plus every sub-folder's scenes. */
export function folderNodeIdsDeep(folders: Folder[], id: string): string[] {
  const ids = [id, ...folderDescendants(folders, id)]
  return folders.filter((f) => ids.includes(f.id)).flatMap((f) => f.nodeIds)
}
/** Ancestors from nearest to the root (cycle-safe). */
export function folderAncestors(folders: Folder[], id: string): Folder[] {
  const out: Folder[] = []
  let cur = folders.find((f) => f.id === id)?.parentId
  while (cur && !out.some((f) => f.id === cur)) {
    const f = folders.find((x) => x.id === cur)
    if (!f) break
    out.push(f)
    cur = f.parentId
  }
  return out
}
