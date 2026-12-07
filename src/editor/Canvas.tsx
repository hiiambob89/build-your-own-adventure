/**
 * The node graph. Main nodes + encounter-entry nodes (dashed). Edges come from choice targets.
 */
import { Background, Controls, MarkerType, MiniMap, ReactFlow, useNodesState, type Connection, type Edge, type Node } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useEffect, useMemo } from 'react'
import type { Problem } from '../engine'
import { StoryNodeCard, type CardData } from './nodes/StoryNodeCard'
import { choiceTargets, useEditor } from './store'

const nodeTypes = { story: StoryNodeCard }

export function Canvas({ problems }: { problems: Problem[] }) {
  const { adventure, selection, select, moveNode, addChoice, deleteNodes, update } = useEditor()
  const problemByNode = useMemo(() => {
    const m = new Map<string, 'error' | 'warning'>()
    for (const p of problems) if (p.nodeId && m.get(p.nodeId) !== 'error') m.set(p.nodeId, p.severity)
    return m
  }, [problems])

  const selectedNodeId = selection?.kind === 'node' ? selection.id : selection?.kind === 'choice' ? selection.nodeId : undefined
  const flowNodes = useMemo<Node<CardData>[]>(() => {
    if (!adventure) return []
    const main = adventure.nodes.map((n) => ({ n, poolName: undefined as string | undefined }))
    const enc = adventure.pools.flatMap((p) => p.entries.map((e) => ({ n: e.node, poolName: p.name })))
    return [...main, ...enc].map(({ n, poolName }) => ({
      id: n.id,
      type: 'story',
      position: n.position,
      data: { node: n, selected: n.id === selectedNodeId, problem: problemByNode.get(n.id), poolName },
      selected: n.id === selectedNodeId,
    }))
  }, [adventure, selectedNodeId, problemByNode])

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<CardData>>(flowNodes)
  useEffect(() => setNodes(flowNodes), [flowNodes, setNodes])

  const edges = useMemo<Edge[]>(() => {
    if (!adventure) return []
    const all = [...adventure.nodes, ...adventure.pools.flatMap((p) => p.entries.map((e) => e.node))]
    const ids = new Set(all.map((n) => n.id))
    const out: Edge[] = []
    for (const n of all) {
      for (const c of n.choices) {
        choiceTargets(c).forEach((t, i) => {
          if (!ids.has(t.to)) return
          const sel = selection?.kind === 'choice' && selection.id === c.id
          out.push({
            id: `${c.id}:${i}`,
            source: n.id,
            target: t.to,
            label: `${c.label}${t.label ? ` ${t.label}` : ''}`,
            markerEnd: { type: MarkerType.ArrowClosed },
            style: { strokeWidth: sel ? 3 : 1.5, stroke: t.kind === 'failure' ? 'var(--danger)' : t.kind === 'success' ? 'var(--ok)' : sel ? 'var(--accent)' : undefined },
            data: { nodeId: n.id, choiceId: c.id },
          })
        })
      }
    }
    return out
  }, [adventure, selection])

  if (!adventure) return null
  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onNodesChange={onNodesChange}
      onNodeDragStop={(_, node) => moveNode(node.id, { x: Math.round(node.position.x), y: Math.round(node.position.y) })}
      onNodeClick={(_, node) => select({ kind: 'node', id: node.id })}
      onEdgeClick={(_, edge) => {
        const d = edge.data as { nodeId: string; choiceId: string }
        select({ kind: 'choice', nodeId: d.nodeId, id: d.choiceId })
      }}
      onPaneClick={() => select(undefined)}
      onConnect={(c: Connection) => c.source && c.target && addChoice(c.source, c.target)}
      onNodesDelete={(ns) => deleteNodes(ns.map((n) => n.id))}
      onEdgesDelete={(es) => {
        for (const e of es) {
          const d = e.data as { nodeId: string; choiceId: string }
          useEditor.getState().deleteChoice(d.nodeId, d.choiceId)
        }
      }}
      deleteKeyCode={['Delete', 'Backspace']}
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
