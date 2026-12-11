/**
 * Platformer physics (pure, no DOM): tiles are 1×1 units, y grows downward.
 * Tiles: '#' ground, '^' spikes (bottom half of the tile hurts), 'S' start, 'G' goal (the flag), anything else air.
 * Feel: coyote time and jump buffering, variable jump height (let go early → shorter jump).
 */

export const PLATFORM_TILES = { ground: '#', spikes: '^', start: 'S', goal: 'G', air: '.' } as const

/** A short obby used when an adventure doesn't draw its own. */
export const DEFAULT_LEVEL = [
  '........................................',
  '........................................',
  '........................................',
  '....................................G...',
  '.................................######.',
  '............................##...######.',
  '.S..........##.........##........######.',
  '###...###...##...###.............######.',
  '###...###...##^^^###.............######.',
  '###...###...########.............######.',
]

export interface Level {
  w: number
  h: number
  rows: string[]
  start: { x: number; y: number }
  goal: { x: number; y: number }
}

/** Normalise rows (pad to the widest), find S and G (defaults: left on top of the ground / far right). */
export function parseLevel(rows: string[] | undefined): Level {
  const src = rows?.length ? rows : DEFAULT_LEVEL
  const w = Math.max(4, ...src.map((r) => r.length))
  const padded = src.map((r) => r.padEnd(w, '.'))
  const h = padded.length
  let start: Level['start'] | undefined
  let goal: Level['goal'] | undefined
  padded.forEach((r, y) => {
    const s = r.indexOf('S')
    const g = r.indexOf('G')
    if (s >= 0 && !start) start = { x: s, y }
    if (g >= 0 && !goal) goal = { x: g, y }
  })
  const topOf = (x: number) => {
    for (let y = 0; y < h; y++) if (padded[y][x] === '#') return y - 1
    return h - 2
  }
  start ??= { x: 1, y: Math.max(0, topOf(1)) }
  goal ??= { x: w - 2, y: Math.max(0, topOf(w - 2)) }
  return { w, h, rows: padded, start, goal }
}

export const tileAt = (lv: Level, x: number, y: number): string => (y < 0 || x < 0 || x >= lv.w ? (x < 0 || x >= lv.w ? '#' : '.') : y >= lv.h ? '.' : lv.rows[y][x])
const solid = (lv: Level, x: number, y: number) => tileAt(lv, x, y) === '#'

export const PHYS = { gravity: 46, jump: 16.2, run: 7, accel: 60, friction: 50, maxFall: 22, coyote: 0.09, buffer: 0.12, w: 0.66, h: 0.86, cut: 0.45 }

export interface Player {
  x: number // left edge
  y: number // top edge
  vx: number
  vy: number
  ground: boolean
  coyote: number
  buffer: number
  jumpHeld: boolean
  facing: 1 | -1
}

export interface PlatformInput {
  left: boolean
  right: boolean
  jump: boolean // held
}

export const spawnPlayer = (lv: Level): Player => ({
  x: lv.start.x + (1 - PHYS.w) / 2,
  y: lv.start.y + 1 - PHYS.h - 0.001,
  vx: 0,
  vy: 0,
  ground: false,
  coyote: 0,
  buffer: 0,
  jumpHeld: false,
  facing: 1,
})

function collides(lv: Level, x: number, y: number): boolean {
  for (let ty = Math.floor(y); ty <= Math.floor(y + PHYS.h - 1e-6); ty++) for (let tx = Math.floor(x); tx <= Math.floor(x + PHYS.w - 1e-6); tx++) if (solid(lv, tx, ty)) return true
  return false
}

/** What happened this step. */
export type StepEvent = 'none' | 'died' | 'won'

/** Advance by dt seconds (call with small steps, ≤ 1/60). Mutates p. */
export function stepPlatform(lv: Level, p: Player, input: PlatformInput, dt: number): StepEvent {
  // horizontal
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0)
  if (dir) {
    p.vx += dir * PHYS.accel * dt
    p.facing = dir as 1 | -1
  } else {
    const f = PHYS.friction * dt
    p.vx = Math.abs(p.vx) <= f ? 0 : p.vx - Math.sign(p.vx) * f
  }
  p.vx = Math.max(-PHYS.run, Math.min(PHYS.run, p.vx))
  // jump: buffer the press, allow a moment after leaving a ledge
  if (input.jump && !p.jumpHeld) p.buffer = PHYS.buffer
  else p.buffer = Math.max(0, p.buffer - dt)
  p.coyote = p.ground ? PHYS.coyote : Math.max(0, p.coyote - dt)
  if (p.buffer > 0 && p.coyote > 0) {
    p.vy = -PHYS.jump
    p.buffer = 0
    p.coyote = 0
    p.ground = false
  }
  if (!input.jump && p.jumpHeld && p.vy < 0) p.vy *= PHYS.cut // short hop
  p.jumpHeld = input.jump
  p.vy = Math.min(PHYS.maxFall, p.vy + PHYS.gravity * dt)

  // move x, then y, resolving against solid tiles
  const nx = p.x + p.vx * dt
  if (!collides(lv, nx, p.y)) p.x = nx
  else {
    p.x = p.vx > 0 ? Math.floor(nx + PHYS.w) - PHYS.w - 1e-4 : Math.floor(nx) + 1 + 1e-4
    p.vx = 0
  }
  const ny = p.y + p.vy * dt
  p.ground = false
  if (!collides(lv, p.x, ny)) p.y = ny
  else {
    if (p.vy > 0) {
      p.y = Math.floor(ny + PHYS.h) - PHYS.h - 1e-4
      p.ground = true
    } else p.y = Math.floor(ny) + 1 + 1e-4
    p.vy = 0
  }
  if (!p.ground && p.vy >= 0 && collides(lv, p.x, p.y + 0.02)) p.ground = true

  // hazards and goal
  if (p.y > lv.h + 1) return 'died'
  for (let ty = Math.floor(p.y); ty <= Math.floor(p.y + PHYS.h); ty++)
    for (let tx = Math.floor(p.x); tx <= Math.floor(p.x + PHYS.w); tx++) {
      const t = tileAt(lv, tx, ty)
      // spikes: the lower half of the tile
      if (t === '^' && p.y + PHYS.h > ty + 0.5 && p.x + PHYS.w > tx + 0.12 && p.x < tx + 0.88) return 'died'
      if (t === 'G') return 'won'
    }
  return 'none'
}

/** Run scripted inputs (for tests and level checks): each entry holds an input for `t` seconds. */
export function simulate(lv: Level, script: { t: number; input: Partial<PlatformInput> }[], dt = 1 / 120): { event: StepEvent; p: Player; time: number } {
  const p = spawnPlayer(lv)
  let time = 0
  for (const s of script) {
    const input = { left: false, right: false, jump: false, ...s.input }
    for (let k = 0; k < Math.round(s.t / dt); k++) {
      time += dt
      const ev = stepPlatform(lv, p, input, dt)
      if (ev !== 'none') return { event: ev, p, time }
    }
  }
  return { event: 'none', p, time }
}

/**
 * Can this level be beaten? Searches short bursts of input (0.1 s each) from the start, merging near-identical states.
 * Used by the editor ("beatable") and tests. Returns the input script when it finds a way.
 */
export function solveLevel(lv: Level, limit = 150000, beam = 300): { t: number; input: Partial<PlatformInput> }[] | undefined {
  const CH = 0.1
  const dt = 1 / 120
  const steps = Math.round(CH / dt)
  const moves: Partial<PlatformInput>[] = [{ right: true }, { right: true, jump: true }, { left: true }, { left: true, jump: true }, { jump: true }, {}]
  type N = { p: Player; path: number[] }
  const key = (p: Player) => `${Math.round(p.x * 5)},${Math.round(p.y * 5)},${Math.round(p.vx)},${Math.round(p.vy / 2)},${p.ground ? 1 : 0},${p.jumpHeld ? 1 : 0}`
  const seen = new Set<string>()
  let frontier: N[] = [{ p: spawnPlayer(lv), path: [] }]
  let count = 0
  while (frontier.length && count < limit) {
    // best-first-ish: favour states closer to the goal
    frontier.sort((a, b) => Math.abs(a.p.x - lv.goal.x) + Math.abs(a.p.y - lv.goal.y) - (Math.abs(b.p.x - lv.goal.x) + Math.abs(b.p.y - lv.goal.y)))
    const next: N[] = []
    for (const n of frontier.slice(0, beam)) {
      for (let m = 0; m < moves.length; m++) {
        count++
        const p = { ...n.p }
        const input = { left: false, right: false, jump: false, ...moves[m] }
        let ev: StepEvent = 'none'
        for (let k = 0; k < steps && ev === 'none'; k++) ev = stepPlatform(lv, p, input, dt)
        if (ev === 'won') return [...n.path, m].map((i) => ({ t: CH, input: moves[i] }))
        if (ev === 'died') continue
        const kk = key(p)
        if (seen.has(kk)) continue
        seen.add(kk)
        next.push({ p, path: [...n.path, m] })
      }
    }
    frontier = next
  }
  return undefined
}
