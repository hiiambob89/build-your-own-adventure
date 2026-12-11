/** Paint a platformer level: pick a tile, click or drag on the grid. "Try it" plays it; the check says if it can be beaten. */
import { useMemo, useState } from 'react'
import { Platform } from '../../minigames/Platform'
import { DEFAULT_LEVEL, parseLevel, solveLevel } from '../../minigames/platform'

const TOOLS = [
  { ch: '#', label: 'Ground' },
  { ch: '^', label: 'Spikes' },
  { ch: 'S', label: 'Start' },
  { ch: 'G', label: 'Flag' },
  { ch: '.', label: 'Erase' },
] as const

const MAX_W = 80
const MAX_H = 16

export function LevelBuilder({ value, onChange }: { value: string[] | undefined; onChange: (rows: string[] | undefined) => void }) {
  const lv = useMemo(() => parseLevel(value), [value])
  const rows = lv.rows
  const [tool, setTool] = useState<string>('#')
  const [painting, setPainting] = useState(false)
  const [trying, setTrying] = useState(false)
  const [result, setResult] = useState<string>()
  const beatable = useMemo(() => !!solveLevel(lv), [lv])

  const put = (x: number, y: number) => {
    if (rows[y][x] === tool) return
    let next = rows.map((r) => r.split(''))
    // only one start and one flag
    if (tool === 'S' || tool === 'G') next = next.map((r) => r.map((c) => (c === tool ? '.' : c)))
    next[y][x] = tool
    onChange(next.map((r) => r.join('')))
  }
  const resize = (dw: number, dh: number) => {
    const w = Math.max(8, Math.min(MAX_W, lv.w + dw))
    const h = Math.max(4, Math.min(MAX_H, lv.h + dh))
    let next = rows.map((r) => (r + '.'.repeat(MAX_W)).slice(0, w))
    // rows are added/removed at the top so the ground stays put
    if (h > lv.h) next = [...Array.from({ length: h - lv.h }, () => '.'.repeat(w)), ...next]
    else if (h < lv.h) next = next.slice(lv.h - h)
    onChange(next)
  }

  return (
    <div className="level-builder" aria-label="Level builder">
      <div className="inline" style={{ flexWrap: 'wrap' }}>
        <div className="segmented small" role="radiogroup" aria-label="Tile">
          {TOOLS.map((t) => (
            <button key={t.ch} role="radio" aria-checked={tool === t.ch} className={tool === t.ch ? 'on' : ''} onClick={() => setTool(t.ch)}>
              <span className={`lb-swatch lb-${t.ch === '#' ? 'ground' : t.ch === '^' ? 'spikes' : t.ch === 'S' ? 'start' : t.ch === 'G' ? 'goal' : 'air'}`} /> {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="lb-scroll">
        <div
          className="lb-grid"
          style={{ gridTemplateColumns: `repeat(${lv.w}, 14px)` }}
          onPointerLeave={() => setPainting(false)}
          onPointerUp={() => setPainting(false)}
          role="grid"
          aria-label={`Level, ${lv.w} by ${lv.h}`}
        >
          {rows.map((r, y) =>
            r.split('').map((c, x) => (
              <div
                key={`${x},${y}`}
                className={`lb-cell lb-${c === '#' ? 'ground' : c === '^' ? 'spikes' : c === 'S' ? 'start' : c === 'G' ? 'goal' : 'air'}`}
                data-x={x}
                data-y={y}
                onPointerDown={(e) => {
                  e.preventDefault()
                  setPainting(true)
                  put(x, y)
                }}
                onPointerEnter={() => painting && tool !== 'S' && tool !== 'G' && put(x, y)}
              />
            )),
          )}
        </div>
      </div>
      <div className="inline" style={{ flexWrap: 'wrap' }}>
        <span>
          Size {lv.w}×{lv.h}
        </span>
        <button className="btn small ghost" onClick={() => resize(-4, 0)} aria-label="Narrower">
          − width
        </button>
        <button className="btn small ghost" onClick={() => resize(4, 0)} aria-label="Wider">
          + width
        </button>
        <button className="btn small ghost" onClick={() => resize(0, -1)} aria-label="Shorter">
          − height
        </button>
        <button className="btn small ghost" onClick={() => resize(0, 1)} aria-label="Taller">
          + height
        </button>
        <button className="btn small ghost" onClick={() => onChange(undefined)} title="Back to the built-in level">
          Reset
        </button>
      </div>
      <div className={beatable ? 'lb-ok' : 'lb-bad'} role="status">
        {beatable ? '✓ Can be beaten' : '⚠ No way through found. A jump reaches about 2 tiles up and 4 across.'}
      </div>
      <div>
        <button
          className="btn small"
          onClick={() => {
            setResult(undefined)
            setTrying(true)
          }}
        >
          ▶ Try it
        </button>
      </div>
      {trying && (
        <div className="mg-overlay" onClick={(e) => e.target === e.currentTarget && setTrying(false)}>
          <div className="card minigame" role="dialog" aria-label="Try the level">
            <div className="mg-head">
              <h3>🎮 Try the level</h3>
              <button className="btn small ghost" onClick={() => setTrying(false)}>
                Close
              </button>
            </div>
            {result ? (
              <div className={`mg-result ${result.startsWith('Made') ? 'ok' : 'bad'}`}>{result}</div>
            ) : (
              <Platform level={value ?? DEFAULT_LEVEL} lives={3} onDone={(ok, falls) => setResult(ok ? `Made it${falls ? ` (${falls} fall${falls === 1 ? '' : 's'})` : ''}!` : 'Out of lives')} />
            )}
          </div>
        </div>
      )}
    </div>
  )
}
