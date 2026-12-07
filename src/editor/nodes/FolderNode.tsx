import { Handle, Position } from '@xyflow/react'
import type { Folder } from '../store'

export interface FolderData extends Record<string, unknown> {
  folder: Folder
  width: number
  height: number
  selected: boolean
  count: number
  onToggle: () => void
}

export function FolderNode({ data }: { data: FolderData }) {
  const f = data.folder
  const color = f.color ?? '#78716c'
  if (f.collapsed) {
    return (
      <div className={`folder collapsed${data.selected ? ' selected' : ''}`} style={{ borderColor: color, width: 220 }}>
        <Handle type="target" position={Position.Top} />
        <div className="folder-label" style={{ color }}>
          <button className="folder-toggle" onClick={(e) => (e.stopPropagation(), data.onToggle())} title="Expand">
            ▸
          </button>
          📁 {f.name}
        </div>
        <div className="folder-sub">{data.count} scenes</div>
        <Handle type="source" position={Position.Bottom} />
      </div>
    )
  }
  return (
    <div className={`folder${data.selected ? ' selected' : ''}`} style={{ borderColor: color, width: data.width, height: data.height, background: `color-mix(in srgb, ${color} 7%, transparent)` }}>
      <div className="folder-label" style={{ color }}>
        <button className="folder-toggle" onClick={(e) => (e.stopPropagation(), data.onToggle())} title="Collapse">
          ▾
        </button>
        📁 {f.name}
      </div>
    </div>
  )
}
