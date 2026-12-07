import { choiceKind } from '../engine'
import type { Adventure, Choice } from '../schema'

export const choiceKindOf = (c: Choice) => choiceKind(c)

/** All nodes for dropdowns: main nodes, then encounter nodes. */
export function nodeOptions(a: Adventure): { id: string; label: string }[] {
  return [
    ...a.nodes.map((n) => ({ id: n.id, label: `${n.title || '(untitled)'}${n.type === 'ending' ? ' (ending)' : ''}` })),
    ...a.pools.flatMap((p) => p.entries.map((e) => ({ id: e.node.id, label: `${p.name}: ${e.node.title}` }))),
  ]
}

/** Which pool an encounter node belongs to (if any). */
export function poolOfNode(a: Adventure, nodeId: string) {
  for (const p of a.pools) for (const e of p.entries) if (e.node.id === nodeId) return { pool: p, entry: e }
  return undefined
}
