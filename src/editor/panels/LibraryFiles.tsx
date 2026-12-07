/** Library files: add the starter pack, import a library file, export chosen sections. */
import { useRef, useState } from 'react'
import starter from '../../templates/starter.library.json'
import { createEmptyAdventure, describeMerge, extractLibrary, LIBRARY_SECTIONS, loadLibrary, loadLibraryJson, mergeLibrary, type Adventure, type Library, type LibrarySection, type MergeMode } from '../../schema'
import { downloadJson, slugify } from '../../storage'
import { useEditor } from '../store'
import { defaultDungeonConfig } from '../../engine'

export const STARTER_PACK: Library = (() => {
  const r = loadLibrary(starter)
  if (!r.ok) throw new Error('starter pack is invalid: ' + JSON.stringify(r.errors))
  return r.data
})()

export function LibraryFiles({ adventure }: { adventure: Adventure }) {
  const { update } = useEditor()
  const [mode, setMode] = useState<MergeMode>('skip')
  const [picked, setPicked] = useState<LibrarySection[]>([...LIBRARY_SECTIONS])
  const [msg, setMsg] = useState<string>()
  const fileRef = useRef<HTMLInputElement>(null)
  const merge = (lib: Library) => {
    const { adventure: next, report } = mergeLibrary(adventure, lib, mode)
    update(() => next)
    setMsg(`${lib.name}: ${describeMerge(report)}`)
  }
  return (
    <div>
      <h3>Library files</h3>
      <p className="hint">Reuse stats, tags, classes, characters, items, enemies and more between adventures. Nothing in your scenes changes.</p>
      <div className="dm-row">
        <button className="btn small" onClick={() => merge(STARTER_PACK)}>
          Add starter pack
        </button>
        <button className="btn small" onClick={() => fileRef.current?.click()}>
          Import library…
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label="Import library file"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            if (!f) return
            const r = loadLibraryJson(await f.text())
            if (r.ok) merge(r.data)
            else setMsg(`Couldn’t import: ${r.errors.map((x) => `${x.path || 'file'}: ${x.message}`).join('; ')}`)
            e.target.value = ''
          }}
        />
        <label className="inline">
          If the id exists
          <select value={mode} onChange={(e) => setMode(e.target.value as MergeMode)} aria-label="On id clash">
            <option value="skip">keep mine</option>
            <option value="replace">replace mine</option>
          </select>
        </label>
      </div>
      <div className="inline" style={{ flexWrap: 'wrap', marginTop: 8 }}>
        {LIBRARY_SECTIONS.map((s) => (
          <label key={s} className="inline">
            <input type="checkbox" checked={picked.includes(s)} onChange={(e) => setPicked(e.target.checked ? [...picked, s] : picked.filter((x) => x !== s))} />
            {s}
          </label>
        ))}
      </div>
      <button className="btn small" disabled={!picked.length} onClick={() => downloadJson(`${slugify(adventure.title)}.library.json`, extractLibrary(adventure, picked))}>
        Export library
      </button>
      {msg && <p className="hint">{msg}</p>}
    </div>
  )
}

/** A fresh adventure with the starter pack merged in and health turned on (starter classes have HP). */
export function newFromStarter(title = 'Untitled adventure'): Adventure {
  const a = mergeLibrary(createEmptyAdventure(title), STARTER_PACK).adventure
  return { ...a, settings: { ...a.settings, healthEnabled: true } }
}

/** Standalone roguelike: the starter pack, with the start scene as a dungeon (3 floors, a boss, loot). */
export function newDungeonRun(title = 'Dungeon run'): Adventure {
  const a = newFromStarter(title)
  const start = a.nodes.find((n) => n.type === 'start')!
  const cfg = defaultDungeonConfig(a)
  const boss = a.enemies.find((e) => e.id === 'bandit') ?? a.enemies[0]
  const nodes = a.nodes.map((n) =>
    n.id === start.id
      ? {
          ...n,
          title: 'The Old Keep',
          text: 'Rumors say the old keep goes deeper than anyone has dared. Your party stands at the broken gate.',
          choices: [],
          dungeon: { ...cfg, name: 'the Old Keep', boss: boss ? { enemyId: boss.id, minions: a.enemies.some((e) => e.id === 'goblin') ? [{ enemyId: 'goblin', count: 2 }] : undefined } : undefined },
        }
      : n,
  )
  return { ...a, nodes }
}
