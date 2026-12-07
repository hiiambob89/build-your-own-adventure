/**
 * The node graph. Main nodes + encounter-entry nodes (dashed) + folders (boxes behind their scenes).
 * Collapsed folders hide their scenes and edges are re-routed to the folder box.
 */
import { Background, Controls, MarkerType, MiniMap, ReactFlow, useNodesState, type Connection, type Edge, type Node } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useEffect, useMemo, useRef } from 'react'
import type { Problem } from '../engine'
import type { StoryNode } from '../schema'
import { FolderNode, type FolderData } from './nodes/FolderNode'
import { StoryNodeCard, type CardData } from './nodes/StoryNodeCard'
import { choiceTargets, useEditor } from './store'

const nodeTypes = { story: StoryNodeCard, folder: FolderNode }
const CARD_W = 220
const cardH = (n: StoryNode) => 92 + (n.choices.length ? 10 + 16 * Math.min(n.choices.length, 7) : 0) + (n.text ? 16 : 0)
const PAD = 28
const LABEL = 30

export function Canvas({ problems }: { problems: Problem[] }) {
  const { adventure, selection, select, moveNode, addChoice, deleteNodes, update, setMulti, updateFolder, moveNodesBy } = useEditor()
  const problemByNode = useMemo(() => {
    const m = new Map<string, 'error' | 'warning'>()
    for (const p of problems) if (p.nodeId && m.get(p.nodeId) !== 'error') m.set(p.nodeId, p.severity)
    return m
  }, [problems])

  const allStory = useMemo(() => (adventure ? [...adventure.nodes.map((n) => ({ n, poolName: undefined as string | undefined })), ...adventure.pools.flatMap((p) => p.entries.map((e) => ({ n: e.node, poolName: p.name })))] : []), [adventure])
  const folders = useMemo(() => adventure?.editor?.folders ?? [], [adventure])
  const folderOf = useMemo(() => {
    const m = new Map<string, string>()
    for (const f of folders) for (const id of f.nodeIds) m.set(id, f.id)
    return m
  }, [folders])
  const collapsed = useMemo(() => new Set(folders.filter((f) => f.collapsed).map((f) => f.id)), [folders])

  const selectedNodeId = selection?.kind === 'node' ? selection.id : selection?.kind === 'choice' ? selection.nodeId : undefined
  /** folder boxes: bounding box of members; remember positions to compute drag deltas */
  const folderBoxes = useRef(new Map<string, { x: number; y: number }>())
  const flowNodes = useMemo<Node<CardData | FolderData>[]>(() => {
    const byId = new Map(allStory.map((x) => [x.n.id, x.n]))
    const out: Node<CardData | FolderData>[] = []
    folderBoxes.current.clear()
    for (const f of folders) {
      const members = f.nodeIds.map((id) => byId.get(id)).filter((n): n is StoryNode => !!n)
      if (!members.length) continue
      const minX = Math.min(...members.map((n) => n.position.x)) - PAD
      const minY = Math.min(...members.map((n) => n.position.y)) - PAD - LABEL
      const maxX = Math.max(...members.map((n) => n.position.x + CARD_W)) + PAD
      const maxY = Math.max(...members.map((n) => n.position.y + cardH(n))) + PAD
      folderBoxes.current.set(f.id, { x: minX, y: minY })
      out.push({
        id: `folder:${f.id}`,
        type: 'folder',
        position: { x: minX, y: minY },
        zIndex: f.collapsed ? 1 : -1,
        selectable: true,
        data: {
          folder: f,
          width: maxX - minX,
          height: maxY - minY,
          count: members.length,
          selected: selection?.kind === 'folder' && selection.id === f.id,
          onToggle: () => updateFolder(f.id, { collapsed: !f.collapsed }),
        },
      })
    }
    for (const { n, poolName } of allStory) {
      const fid = folderOf.get(n.id)
      if (fid && collapsed.has(fid)) continue
      out.push({
        id: n.id,
        type: 'story',
        position: n.position,
        zIndex: 1,
        data: { node: n, selected: n.id === selectedNodeId, problem: problemByNode.get(n.id), poolName },
      })
    }
    return out
  }, [allStory, folders, folderOf, collapsed, selectedNodeId, problemByNode, selection, updateFolder])

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<CardData | FolderData>>(flowNodes)
  // keep React Flow's own (multi-)selection across re-syncs
  useEffect(() => setNodes((prev) => flowNodes.map((n) => ({ ...n, selected: prev.find((p) => p.id === n.id)?.selected ?? false }))), [flowNodes, setNodes])

  const edges = useMemo<Edge[]>(() => {
    const ids = new Set(allStory.map((x) => x.n.id))
    const vis = (id: string) => {
      const f = folderOf.get(id)
      return f && collapsed.has(f) ? `folder:${f}` : id
    }
    const out: Edge[] = []
    const seen = new Set<string>()
    for (const { n } of allStory) {
      for (const c of n.choices) {
        choiceTargets(c).forEach((t, i) => {
          if (!ids.has(t.to)) return
          const source = vis(n.id)
          const target = vis(t.to)
          if (source === target && source.startsWith('folder:')) return
          const sel = selection?.kind === 'choice' && selection.id === c.id
          const folded = source.startsWith('folder:') || target.startsWith('folder:')
          const key = folded ? `${source}->${target}` : `${c.id}:${i}`
          if (seen.has(key)) return
          seen.add(key)
          out.push({
            id: key,
            source,
            target,
            label: folded ? undefined : `${c.label}${t.label ? ` ${t.label}` : ''}`,
            markerEnd: { type: MarkerType.ArrowClosed },
            style: { strokeWidth: sel ? 3 : 1.5, stroke: t.kind === 'failure' ? 'var(--danger)' : t.kind === 'success' ? 'var(--ok)' : sel ? 'var(--accent)' : undefined, strokeDasharray: folded ? '5 4' : undefined },
            data: { nodeId: n.id, choiceId: c.id },
          })
        })
      }
    }
    return out
  }, [allStory, folderOf, collapsed, selection])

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
          const f = folders.find((x) => x.id === fid)
          if (prev && f) moveNodesBy(f.nodeIds, node.position.x - prev.x, node.position.y - prev.y)
          return
        }
        moveNode(node.id, { x: Math.round(node.position.x), y: Math.round(node.position.y) })
      }}
      onNodeClick={(_, node) => (node.type === 'folder' ? select({ kind: 'folder', id: node.id.slice('folder:'.length) }) : select({ kind: 'node', id: node.id }))}
      onEdgeClick={(_, edge) => {
        const d = edge.data as { nodeId: string; choiceId: string }
        select({ kind: 'choice', nodeId: d.nodeId, id: d.choiceId })
      }}
      onPaneClick={() => select(undefined)}
      onConnect={(c: Connection) => c.source && c.target && !c.source.startsWith('folder:') && !c.target.startsWith('folder:') && addChoice(c.source, c.target)}
      onNodesDelete={(ns) => deleteNodes(ns.filter((n) => n.type === 'story').map((n) => n.id))}
      onEdgesDelete={(es) => {
        for (const e of es) {
          if (e.id.includes('->')) continue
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
      <MiniMap position="top-right" pannable zoomable style={{ marginTop: 56 }} />
    </ReactFlow>
  )
}
