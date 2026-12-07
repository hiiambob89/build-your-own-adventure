import type { Adventure } from '../../schema'
import { CheckField, TextField } from '../fields'
import { findNodeAnywhere, useEditor, type Folder } from '../store'

const COLORS = ['#c2410c', '#15803d', '#1d4ed8', '#7e22ce', '#b91c1c', '#0f766e', '#a16207', '#57534e']

export function FolderPanel({ adventure, folder }: { adventure: Adventure; folder: Folder }) {
  const { updateFolder, deleteFolder, setNodeFolder, select } = useEditor()
  return (
    <div>
      <h2>Folder</h2>
      <TextField label="Name" value={folder.name} onChange={(name) => updateFolder(folder.id, { name })} />
      <div className="inline">
        <span>Color</span>
        {COLORS.map((c) => (
          <button key={c} aria-label={`Color ${c}`} onClick={() => updateFolder(folder.id, { color: c })} style={{ width: 22, height: 22, borderRadius: 11, background: c, border: folder.color === c ? '3px solid var(--fg)' : '1px solid var(--border)', cursor: 'pointer' }} />
        ))}
      </div>
      <CheckField label="Collapsed (show as one box)" value={folder.collapsed} onChange={(collapsed) => updateFolder(folder.id, { collapsed: collapsed || undefined })} />
      <h3>Scenes ({folder.nodeIds.length})</h3>
      <div className="row-list">
        {folder.nodeIds.map((id) => (
          <div key={id} className="row-item" onClick={() => select({ kind: 'node', id })}>
            <span className="grow">{findNodeAnywhere(adventure, id)?.title ?? id}</span>
            <button className="btn small ghost" onClick={(e) => (e.stopPropagation(), setNodeFolder(id, undefined))}>
              Remove
            </button>
          </div>
        ))}
      </div>
      <p className="hint">Folders are only for organizing the canvas. They don’t change the game.</p>
      <button className="btn small danger" onClick={() => deleteFolder(folder.id)}>
        Delete folder (keeps the scenes)
      </button>
    </div>
  )
}
