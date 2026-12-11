/**
 * The node graph. Main nodes + encounter-entry nodes (dashed) + folders (boxes behind their scenes).
 * Collapsed folders hide their scenes and edges are re-routed to the folder box.
 */
import { Background, Controls, MarkerType, MiniMap, ReactFlow, useNodesState, useReactFlow, type Connection, type Edge, type Node } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useEffect, useMemo, useRef } from 'react'
import type { Problem } from '../engine'
import type { StoryNode } from '../schema'
import { choiceBranches, type Branch, type BranchKind } from './branches'
import { namesFor } from './logic/common'
import { FolderNode, type FolderData } from './nodes/FolderNode'
import { ForkNode, type ForkData } from './nodes/ForkNode'
import { StoryNodeCard, type CardData } from './nodes/StoryNodeCard'
import { folderAncestors, folderNodeIdsDeep, useEditor } from './store'

const nodeTypes = { story: StoryNodeCard, folder: FolderNode, fork: ForkNode }
const CARD_W = 220
const cardH = (n: StoryNode) => 92 + (n.choices.length ? 10 + 16 * Math.min(n.choices.length, 7) : 0) + (n.text ? 16 : 0)
const PAD = 28
const LABEL = 30
const FORK = 28
const KIND_STROKE: Partial<Record<BranchKind, string>> = { success: 'var(--ok)', failure: 'var(--danger)', chance: 'var(--accent)', encounter: 'var(--encounter)' }

type ChoiceRoute = { nodeId: string; choiceId: string; label: string; source: string; branches: Branch[]; fork?: { id: string; x: number; y: number; icon: string } }

/** When something outside the canvas selects a scene (search, problems list, panel links), pan to it if it's off screen. */
function FollowSelection() {
  const rf = useReactFlow()
  const sel = useEditor((s) => s.selection)
  const last = useRef<string | undefined>(undefined)
  useEffect(() => {
    const id = sel?.kind === 'node' ? sel.id : sel?.kind === 'choice' ? sel.nodeId : undefined
    if (!id || id === last.current) return
    last.current = id
    const n = rf.getInternalNode(id)
    const el = document.querySelector('.editor-canvas')?.getBoundingClientRect()
    if (!n || !el) return
    const { x, y, zoom } = rf.getViewport()
    const p = n.internals.positionAbsolute
    const w = n.measured.width ?? CARD_W
    const h = n.measured.height ?? 120
    const sx = p.x * zoom + x
    const sy = p.y * zoom + y
    const inView = sx > 0 && sy > 0 && sx + w * zoom < el.width && sy + h * zoom < el.height
    if (!inView) rf.setCenter(p.x + w / 2, p.y + h / 2, { zoom: Math.max(zoom, 0.7), duration: 350 })
  }, [sel, rf])
  return null
}

export function Canvas({ problems }: { problems: Problem[] }) {
  const { adventure, selection, select, moveNode, addChoice, addNode, deleteNodes, update, setMulti, updateFolder, moveNodesBy } = useEditor()
  const rf = useReactFlow()
  /** Make a new scene at a screen point; optionally linked from an existing scene by a new choice. */
  const newSceneAt = (clientX: number, clientY: number, from?: string) => {
    const p = rf.screenToFlowPosition({ x: clientX, y: clientY })
    const id = addNode('story', { x: Math.round(p.x - CARD_W / 2), y: Math.round(p.y - 20) })
    if (from) addChoice(from, id)
    select({ kind: 'node', id })
  }
  const problemByNode = useMemo(() => {
    const m = new Map<string, 'error' | 'warning'>()
    for (const p of problems) if (p.nodeId && m.get(p.nodeId) !== 'error') m.set(p.nodeId, p.severity)
    return m
  }, [problems])

  const allStory = useMemo(
    () =>
      adventure ? [...adventure.nodes.map((n) => ({ n, poolName: undefined as string | undefined })), ...adventure.pools.flatMap((p) => p.entries.map((e) => ({ n: e.node, poolName: p.name })))] : [],
    [adventure],
  )
  const folders = useMemo(() => adventure?.editor?.folders ?? [], [adventure])
  const folderOf = useMemo(() => {
    const m = new Map<string, string>()
    for (const f of folders) for (const id of f.nodeIds) m.set(id, f.id)
    return m
  }, [folders])
  /** For a folder: the outermost collapsed folder among itself and its ancestors (what stands in for it on the canvas). */
  const proxyOf = useMemo(() => {
    const m = new Map<string, string>()
    for (const f of folders) {
      const chain = [f, ...folderAncestors(folders, f.id)]
      const top = chain.filter((x) => x.collapsed).pop()
      if (top) m.set(f.id, top.id)
    }
    return m
  }, [folders])

  /** folder boxes: bounding box of members; remember positions to compute drag deltas */
  const folderBoxes = useRef(new Map<string, { x: number; y: number }>())
  /** Every choice: where it can go (folded scenes mapped to their folder box) and, when it can go to more than one place, where its fork sits. */
  const routes = useMemo<ChoiceRoute[]>(() => {
    if (!adventure) return []
    const names = namesFor(adventure)
    const byId = new Map(allStory.map((x) => [x.n.id, x.n]))
    const vis = (id: string) => {
      const f = folderOf.get(id)
      const p = f && proxyOf.get(f)
      return p ? `folder:${p}` : id
    }
    const out: ChoiceRoute[] = []
    for (const { n } of allStory) {
      const source = vis(n.id)
      const forking: ChoiceRoute[] = []
      for (const c of n.choices) {
        const merged = new Map<string, Branch>()
        for (const b of choiceBranches(c, names, adventure.pools)) {
          if (!byId.has(b.to)) continue
          const to = vis(b.to)
          if (to === source && source.startsWith('folder:')) continue
          const had = merged.get(to)
          if (!had) merged.set(to, { ...b, to })
          else if (b.label && !had.label.includes(b.label)) merged.set(to, { ...had, label: had.label ? `${had.label} / ${b.label}` : b.label, kind: had.kind === b.kind ? had.kind : 'logic' })
        }
        const branches = [...merged.values()]
        const r: ChoiceRoute = { nodeId: n.id, choiceId: c.id, label: c.label, source, branches }
        out.push(r)
        if (branches.length > 1 && !source.startsWith('folder:')) forking.push(r)
      }
      // place forks between the scene and its destinations, spread out when a scene has several
      forking.forEach((r, k) => {
        const sx = n.position.x + CARD_W / 2
        const sy = n.position.y + cardH(n)
        const ts = r.branches.map((b) => byId.get(b.to)?.position ?? folderBoxes.current.get(b.to.slice(7)) ?? n.position)
        const cx = ts.reduce((a, t) => a + t.x + CARD_W / 2, 0) / ts.length
        const cy = ts.reduce((a, t) => a + t.y, 0) / ts.length
        const spread = (k - (forking.length - 1) / 2) * 150
        const x = sx + Math.max(-120, Math.min(120, (cx - sx) * 0.2)) + spread
        const y = sy + 56 + (cy > sy + 200 ? 20 : 0) + (k % 2) * 26
        const random = r.branches.some((b) => b.kind === 'chance' || b.kind === 'success' || b.kind === 'failure')
        const logic = r.branches.some((b) => b.kind === 'logic')
        r.fork = { id: `fork:${r.choiceId}`, x: Math.round(x - FORK / 2), y: Math.round(y - FORK / 2), icon: logic ? '?' : random ? '🎲' : '⑂' }
      })
    }
    return out
  }, [adventure, allStory, folderOf, proxyOf])

  const selectedNodeId = selection?.kind === 'node' ? selection.id : selection?.kind === 'choice' ? selection.nodeId : undefined
  const flowNodes = useMemo<Node<CardData | FolderData | ForkData>[]>(() => {
    const byId = new Map(allStory.map((x) => [x.n.id, x.n]))
    const out: Node<CardData | FolderData | ForkData>[] = []
    folderBoxes.current.clear()
    type Box = { minX: number; minY: number; maxX: number; maxY: number }
    const boxes = new Map<string, Box | null>()
    const boxOf = (id: string, guard = new Set<string>()): Box | null => {
      if (boxes.has(id)) return boxes.get(id)!
      if (guard.has(id)) return null
      guard.add(id)
      const f = folders.find((x) => x.id === id)!
      const rects: Box[] = f.nodeIds
        .map((nid) => byId.get(nid))
        .filter((n): n is StoryNode => !!n)
        .map((n) => ({ minX: n.position.x, minY: n.position.y, maxX: n.position.x + CARD_W, maxY: n.position.y + cardH(n) }))
      for (const c of folders)
        if (c.parentId === id) {
          const b = boxOf(c.id, guard)
          if (b) rects.push(b)
        }
      const box = rects.length
        ? {
            minX: Math.min(...rects.map((r) => r.minX)) - PAD,
            minY: Math.min(...rects.map((r) => r.minY)) - PAD - LABEL,
            maxX: Math.max(...rects.map((r) => r.maxX)) + PAD,
            maxY: Math.max(...rects.map((r) => r.maxY)) + PAD,
          }
        : null
      boxes.set(id, box)
      return box
    }
    for (const f of folders) {
      const box = boxOf(f.id)
      if (!box) continue
      const proxy = proxyOf.get(f.id)
      if (proxy && proxy !== f.id) continue // hidden inside a collapsed ancestor
      folderBoxes.current.set(f.id, { x: box.minX, y: box.minY })
      const depth = folderAncestors(folders, f.id).length
      out.push({
        id: `folder:${f.id}`,
        type: 'folder',
        position: { x: box.minX, y: box.minY },
        zIndex: f.collapsed ? 1 : -10 + depth,
        selectable: true,
        data: {
          folder: f,
          width: box.maxX - box.minX,
          height: box.maxY - box.minY,
          count: folderNodeIdsDeep(folders, f.id).length,
          selected: selection?.kind === 'folder' && selection.id === f.id,
          onToggle: () => updateFolder(f.id, { collapsed: !f.collapsed }),
        },
      })
    }
    for (const { n, poolName } of allStory) {
      const fid = folderOf.get(n.id)
      if (fid && proxyOf.has(fid)) continue
      out.push({ id: n.id, type: 'story', position: n.position, zIndex: 1, data: { node: n, selected: n.id === selectedNodeId, problem: problemByNode.get(n.id), poolName } })
    }
    for (const r of routes)
      if (r.fork)
        out.push({
          id: r.fork.id,
          type: 'fork',
          position: { x: r.fork.x, y: r.fork.y },
          zIndex: 2,
          draggable: false,
          selectable: false,
          deletable: false,
          connectable: false,
          data: { label: r.label, icon: r.fork.icon, selected: selection?.kind === 'choice' && selection.id === r.choiceId, nodeId: r.nodeId, choiceId: r.choiceId } satisfies ForkData,
        })
    return out
  }, [allStory, folders, folderOf, proxyOf, selectedNodeId, problemByNode, selection, updateFolder, routes])

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<CardData | FolderData | ForkData>>(flowNodes)
  // keep React Flow's own (multi-)selection across re-syncs
  useEffect(() => setNodes((prev) => flowNodes.map((n) => ({ ...n, selected: prev.find((p) => p.id === n.id)?.selected ?? false }))), [flowNodes, setNodes])

  const edges = useMemo<Edge[]>(() => {
    const out: Edge[] = []
    const seen = new Set<string>()
    for (const r of routes) {
      const sel = selection?.kind === 'choice' && selection.id === r.choiceId
      const data = { nodeId: r.nodeId, choiceId: r.choiceId }
      const stroke = (k: BranchKind) => (sel ? 'var(--accent)' : KIND_STROKE[k])
      if (r.fork) {
        out.push({ id: `${r.choiceId}:stem`, source: r.source, target: r.fork.id, style: { strokeWidth: sel ? 3 : 1.5, stroke: sel ? 'var(--accent)' : undefined }, data })
        r.branches.forEach((b, i) =>
          out.push({
            id: `${r.choiceId}:b:${i}`,
            source: r.fork!.id,
            target: b.to,
            label: b.label || undefined,
            deletable: false,
            markerEnd: { type: MarkerType.ArrowClosed },
            style: { strokeWidth: sel ? 2.5 : 1.5, stroke: stroke(b.kind), strokeDasharray: b.kind === 'encounter' ? '5 4' : undefined },
            labelStyle: { fill: stroke(b.kind) },
            data,
          }),
        )
        continue
      }
      for (const b of r.branches) {
        const folded = r.source.startsWith('folder:') || b.to.startsWith('folder:')
        const key = folded ? `${r.source}->${b.to}` : `${r.choiceId}:0`
        if (seen.has(key)) continue
        seen.add(key)
        out.push({
          id: key,
          source: r.source,
          target: b.to,
          label: folded ? undefined : r.label,
          markerEnd: { type: MarkerType.ArrowClosed },
          style: { strokeWidth: sel ? 3 : 1.5, stroke: stroke(b.kind === 'goto' || b.kind === 'logic' ? 'goto' : b.kind), strokeDasharray: folded ? '5 4' : undefined },
          data,
        })
      }
    }
    return out
  }, [routes, selection])

  if (!adventure) return null
  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onNodesChange={onNodesChange}
      onSelectionChange={({ nodes: sel }) => setMulti(sel.filter((n) => n.type === 'story').map((n) => n.id))}
      onNodeDragStop={(_, node) => {
        if (node.type === 'folder') {
          const fid = node.id.slice('folder:'.length)
          const prev = folderBoxes.current.get(fid)
          if (prev) moveNodesBy(folderNodeIdsDeep(folders, fid), node.position.x - prev.x, node.position.y - prev.y)
          return
        }
        moveNode(node.id, { x: Math.round(node.position.x), y: Math.round(node.position.y) })
      }}
      onNodeClick={(_, node) => {
        if (node.type === 'folder') select({ kind: 'folder', id: node.id.slice('folder:'.length) })
        else if (node.type === 'fork') select({ kind: 'choice', nodeId: (node.data as ForkData).nodeId as string, id: (node.data as ForkData).choiceId as string })
        else select({ kind: 'node', id: node.id })
      }}
      onEdgeClick={(_, edge) => {
        const d = edge.data as { nodeId: string; choiceId: string }
        select({ kind: 'choice', nodeId: d.nodeId, id: d.choiceId })
      }}
      onPaneClick={(e) => (e.detail === 2 ? newSceneAt(e.clientX, e.clientY) : select(undefined))}
      zoomOnDoubleClick={false}
      onConnectEnd={(e, st) => {
        if (st.isValid || st.toNode || !st.fromNode || st.fromNode.id.startsWith('folder:')) return
        const pt = 'changedTouches' in e ? e.changedTouches[0] : e
        if ((e.target as Element | null)?.closest?.('.react-flow__pane')) newSceneAt(pt.clientX, pt.clientY, st.fromNode.id)
      }}
      onConnect={(c: Connection) => c.source && c.target && !c.source.startsWith('folder:') && !c.target.startsWith('folder:') && addChoice(c.source, c.target)}
      onNodesDelete={(ns) => deleteNodes(ns.filter((n) => n.type === 'story').map((n) => n.id))}
      onEdgesDelete={(es) => {
        for (const e of es) {
          if (e.id.includes('->') || e.id.includes(':b:')) continue
          const d = e.data as { nodeId: string; choiceId: string }
          useEditor.getState().deleteChoice(d.nodeId, d.choiceId)
        }
      }}
      deleteKeyCode={['Delete', 'Backspace']}
      multiSelectionKeyCode={['Shift', 'Meta', 'Control']}
      defaultViewport={adventure.editor?.viewport ?? { x: 40, y: 80, zoom: 0.8 }}
      onMoveEnd={(_, vp) => update((a) => ({ ...a, editor: { ...a.editor, viewport: { x: Math.round(vp.x), y: Math.round(vp.y), zoom: Math.round(vp.zoom * 100) / 100 } } }), 'viewport')}
      minZoom={0.15}
      fitView={!adventure.editor?.viewport}
      fitViewOptions={{ maxZoom: 1, padding: 0.2 }}
      proOptions={{ hideAttribution: true }}
    >
      <Background gap={24} />
      <Controls position="bottom-right" />
      <MiniMap position="bottom-left" pannable zoomable style={{ width: 150, height: 100 }} />
      <FollowSelection />
    </ReactFlow>
  )
}
