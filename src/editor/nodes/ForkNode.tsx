import { Handle, Position } from '@xyflow/react'

export interface ForkData extends Record<string, unknown> {
  label: string
  icon: string
  selected: boolean
  nodeId: string
  choiceId: string
}

/** Where a choice splits into several destinations (logic or chance). Click it to edit the choice. */
export function ForkNode({ data }: { data: ForkData }) {
  return (
    <div className={`fork-node${data.selected ? ' selected' : ''}`} title={`${data.label}: splits here`} aria-label={`${data.label} splits`}>
      <Handle type="target" position={Position.Top} isConnectable={false} />
      <span className="fork-diamond">
        <i>{data.icon}</i>
      </span>
      <span className="fork-caption">{data.label}</span>
      <Handle type="source" position={Position.Bottom} isConnectable={false} />
    </div>
  )
}
