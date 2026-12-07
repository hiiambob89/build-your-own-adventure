import { Handle, Position } from '@xyflow/react'
import type { StoryNode } from '../../schema'
import { choiceKindOf } from '../util'

export interface CardData extends Record<string, unknown> {
  node: StoryNode
  selected: boolean
  problem?: 'error' | 'warning'
  poolName?: string
  inFolder?: string
}

export function StoryNodeCard({ data }: { data: CardData }) {
  const n = data.node
  const badges: string[] = []
  if (n.onEnter?.length) badges.push('on-enter')
  if (n.beats?.length) badges.push(`${n.beats.length} beat${n.beats.length > 1 ? 's' : ''}`)
  if (n.triggers?.length) badges.push('triggers')
  if (n.shopId) badges.push('shop')
  if (n.tags.some((t) => t.tagId === 'allow-split')) badges.push('split')
  if (n.choices.some((c) => c.visibleIf || c.enabledIf)) badges.push('gates')
  if (n.choices.some((c) => c.encounterRoll)) badges.push('🎲 encounters')
  if (n.choices.some((c) => c.effects?.length)) badges.push('logic')
  const cls = ['snode', n.type, n.dungeon ? 'dungeon' : '', n.ending?.kind ?? '', data.selected ? 'selected' : '', data.problem ? `has-${data.problem}` : ''].join(' ')
  return (
    <div className={cls}>
      {n.type !== 'start' && <Handle type="target" position={Position.Top} />}
      <div className="snode-head">
        <span className="snode-type">
          {n.dungeon ? `🏰 dungeon · ${n.dungeon.floors} floor${n.dungeon.floors > 1 ? 's' : ''}${n.type === 'start' ? ' · start' : ''}` : n.type === 'encounter' ? `encounter${data.poolName ? ` · ${data.poolName}` : ''}` : n.type === 'ending' ? `ending · ${n.ending?.kind ?? 'neutral'}` : n.type}
        </span>
      </div>
      <div className="snode-title">{n.title || '(untitled)'}</div>
      <div className="snode-text">{n.text ? n.text.replace(/!\[[^\]]*\]\([^)]*\)/g, '🖼').replace(/[*_#>]/g, '') : <i>No text yet</i>}</div>
      {badges.length > 0 && (
        <div className="snode-badges">
          {badges.map((b) => (
            <span key={b} className="badge">
              {b}
            </span>
          ))}
        </div>
      )}
      {n.choices.length > 0 && (
        <div className="snode-choices">
          {n.choices.slice(0, 6).map((c) => (
            <div key={c.id}>
              {choiceKindOf(c) === 'explore' ? '🔍 ' : '› '}
              {c.label}
            </div>
          ))}
          {n.choices.length > 6 && <div>+{n.choices.length - 6} more</div>}
        </div>
      )}
      {n.type !== 'ending' && <Handle type="source" position={Position.Bottom} />}
    </div>
  )
}
