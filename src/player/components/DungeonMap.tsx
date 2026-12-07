/** Map of the current dungeon floor. Players and the TV see explored rooms (and doorways out of them); the DM sees everything dimly. */
import type { DungeonMapView } from '../../engine'

const ICON: Record<DungeonMapView['rooms'][number]['kind'], string> = { entrance: '⌂', empty: '', monster: '⚔', treasure: '◆', trap: '⚠', shrine: '✚', stairs: '▼', boss: '☠' }

export function DungeonMap({ map, reveal = false, size = 34, className = '' }: { map: DungeonMapView; reveal?: boolean; size?: number; className?: string }) {
  const known = new Set(map.rooms.filter((r) => r.seen).map((r) => r.id))
  const glimpsed = new Set(map.rooms.filter((r) => r.seen).flatMap((r) => r.links))
  const shown = map.rooms.filter((r) => reveal || known.has(r.id) || glimpsed.has(r.id))
  if (!shown.length) return null
  const xs = shown.map((r) => r.x)
  const ys = shown.map((r) => r.y)
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  const w = (Math.max(...xs) - minX + 1) * size
  const h = (Math.max(...ys) - minY + 1) * size
  const pos = (r: { x: number; y: number }) => ({ cx: (r.x - minX) * size + size / 2, cy: (r.y - minY) * size + size / 2 })
  const byId = new Map(map.rooms.map((r) => [r.id, r]))
  const drawn = new Set<string>()
  return (
    <figure className={`dmap ${className}`} aria-label={`Map of ${map.name}, floor ${map.floor} of ${map.floors}`}>
      <figcaption>
        {map.name} · floor {map.floor}/{map.floors}
      </figcaption>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        {shown.flatMap((r) =>
          r.links
            .filter((l) => {
              const o = byId.get(l)
              const key = [r.id, l].sort().join('|')
              if (!o || drawn.has(key) || !(reveal || known.has(r.id) || known.has(l))) return false
              drawn.add(key)
              return true
            })
            .map((l) => {
              const a = pos(r)
              const b = pos(byId.get(l)!)
              return <line key={`${r.id}-${l}`} x1={a.cx} y1={a.cy} x2={b.cx} y2={b.cy} className="dmap-link" />
            }),
        )}
        {shown.map((r) => {
          const p = pos(r)
          const s = size * 0.62
          const seen = known.has(r.id)
          return (
            <g key={r.id} className={`dmap-room${seen ? ' seen' : reveal ? ' hidden' : ' fog'}${r.here ? ' here' : ''}${r.cleared ? ' cleared' : ''}`}>
              <rect x={p.cx - s / 2} y={p.cy - s / 2} width={s} height={s} rx={3} />
              <text x={p.cx} y={p.cy + 4} textAnchor="middle">
                {seen || reveal ? (r.kind === 'monster' && r.cleared ? '✓' : ICON[r.kind]) : '?'}
              </text>
            </g>
          )
        })}
      </svg>
    </figure>
  )
}
