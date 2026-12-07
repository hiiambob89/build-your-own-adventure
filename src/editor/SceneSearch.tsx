/** Ctrl+K: find a scene by title or text and jump to it on the canvas. */
import { useReactFlow } from '@xyflow/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Adventure } from '../schema'
import { useEditor } from './store'

export function SceneSearch({ adventure, onClose }: { adventure: Adventure; onClose: () => void }) {
  const { select } = useEditor()
  const flow = useReactFlow()
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.focus(), [])
  const all = useMemo(
    () => [
      ...adventure.nodes.map((n) => ({ n, where: n.type })),
      ...adventure.pools.flatMap((p) => p.entries.map((e) => ({ n: e.node, where: `encounter · ${p.name}` }))),
    ],
    [adventure],
  )
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!t) return all.slice(0, 30)
    return all
      .map((x) => ({ ...x, score: x.n.title.toLowerCase().includes(t) ? 2 : (x.n.text ?? '').toLowerCase().includes(t) || x.n.choices.some((c) => c.label.toLowerCase().includes(t)) ? 1 : 0 }))
      .filter((x) => x.score)
      .sort((a, b) => b.score - a.score)
      .slice(0, 30)
  }, [q, all])
  const go = (k: number) => {
    const h = hits[k]
    if (!h) return
    select({ kind: 'node', id: h.n.id })
    flow.setCenter(h.n.position.x + 110, h.n.position.y + 60, { zoom: Math.max(flow.getZoom(), 0.9), duration: 300 })
    onClose()
  }
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal search-modal" role="dialog" aria-label="Find scene" onClick={(e) => e.stopPropagation()}>
        <input
          ref={input}
          className="title-input"
          placeholder="Find a scene…"
          aria-label="Find a scene"
          value={q}
          onChange={(e) => (setQ(e.target.value), setI(0))}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose()
            if (e.key === 'ArrowDown') (e.preventDefault(), setI(Math.min(i + 1, hits.length - 1)))
            if (e.key === 'ArrowUp') (e.preventDefault(), setI(Math.max(i - 1, 0)))
            if (e.key === 'Enter') go(i)
          }}
        />
        <div className="row-list" style={{ maxHeight: 360, overflow: 'auto', marginTop: 8 }}>
          {hits.length === 0 && <div className="hint">No scenes match.</div>}
          {hits.map((h, k) => (
            <div key={h.n.id} className={`row-item${k === i ? ' active' : ''}`} onMouseEnter={() => setI(k)} onClick={() => go(k)}>
              <span className="grow">{h.n.title || '(untitled)'}</span>
              <span className="hint">{h.where}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
