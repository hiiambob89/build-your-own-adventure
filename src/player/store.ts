/**
 * Player store: the adventure being played, the run, and DM undo/redo.
 * The UI never edits `run` directly; everything goes through dispatch → applyAction.
 */
import { withDungeons } from '../engine'
import { create } from 'zustand'
import { applyAction, createRun } from '../engine'
import type { Action, Adventure, CreateRunOptions, RunState } from '../schema'
import { AUTOSAVE_SLOT, writeSave } from '../storage'

const UNDO_CAP = 200

export interface PlayerState {
  adventure?: Adventure // playable copy (dungeons generated for this run)
  source?: Adventure // the adventure as authored (for restarts)
  run?: RunState
  past: RunState[]
  future: RunState[]
  /** set when saving to storage fails (quota etc.) */
  storageError?: string
  /** set for test-lab runs: the starting state (for "what changed") and how to restart */
  test?: { name: string; baseline: RunState; restart: () => RunState }
  startTestRun(adventure: Adventure, name: string, make: () => RunState): void
  start(adventure: Adventure, opts?: CreateRunOptions): void
  resume(adventure: Adventure, run: RunState): void
  dispatch(action: Action, actor?: 'player' | 'dm'): void
  undo(): void
  redo(): void
  close(): void
}

function nodeTitle(adv: Adventure, run: RunState): string {
  const g = run.groups.find((x) => x.id === run.activeGroupId)
  const id = g?.nodeId
  return adv.nodes.find((n) => n.id === id)?.title ?? adv.pools.flatMap((p) => p.entries).find((e) => e.node.id === id)?.node.title ?? ''
}

function autosave(adv: Adventure, run: RunState): string | undefined {
  const r = writeSave(adv.id, AUTOSAVE_SLOT, 'Autosave', run, nodeTitle(adv, run))
  return r.ok ? undefined : r.error
}

export const usePlayer = create<PlayerState>((set, get) => ({
  past: [],
  future: [],
  start(raw, opts) {
    const run = createRun(raw, opts)
    const adventure = withDungeons(raw, run.rng.seed)
    set({ adventure, source: raw, run, past: [], future: [], test: undefined, storageError: autosave(adventure, run) })
  },
  resume(raw, run) {
    set({ adventure: withDungeons(raw, run.rng.seed), source: raw, run, past: [], future: [], test: undefined })
  },
  startTestRun(raw, name, make) {
    const run = make()
    set({ adventure: withDungeons(raw, run.rng.seed), source: raw, run, past: [], future: [], test: { name, baseline: run, restart: make } })
  },
  dispatch(action, actor = 'player') {
    const { adventure, run, past } = get()
    if (!adventure || !run) return
    const next = applyAction(adventure, run, action, actor)
    set({ run: next, past: [...past.slice(-(UNDO_CAP - 1)), run], future: [], storageError: get().test ? undefined : autosave(adventure, next) })
  },
  undo() {
    const { past, run, future, adventure } = get()
    if (!past.length || !run || !adventure) return
    const prev = past[past.length - 1]
    set({ run: prev, past: past.slice(0, -1), future: [run, ...future], storageError: get().test ? undefined : autosave(adventure, prev) })
  },
  redo() {
    const { past, run, future, adventure } = get()
    if (!future.length || !run || !adventure) return
    const next = future[0]
    set({ run: next, past: [...past, run], future: future.slice(1), storageError: get().test ? undefined : autosave(adventure, next) })
  },
  close() {
    set({ adventure: undefined, source: undefined, run: undefined, past: [], future: [], test: undefined })
  },
}))

export { nodeTitle }
