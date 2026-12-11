/**
 * Home: pick an adventure (samples, saved, imported), start or continue a run as a player or DM.
 */
import { useRef, useState } from 'react'
import minimalJson from '../templates/samples/minimal.adventure.json'
import showcaseJson from '../templates/samples/showcase.adventure.json'
import funhouseJson from '../templates/samples/funhouse.adventure.json'
import vesperJson from '../templates/samples/vesper-house.adventure.json'
import { createEmptyAdventure, loadAdventure, type Adventure } from '../schema'
import { newDungeonRun, newFromStarter } from '../editor/panels/LibraryFiles'
import { useEditor } from '../editor/store'
import { usePlayer } from '../player/store'
import { lanInfo } from '../net/transport'
import {
  AUTOSAVE_SLOT,
  deleteAdventure,
  deleteSave,
  exportAdventure,
  exportRawAdventure,
  getAdventure,
  listAdventures,
  listSaves,
  parseFile,
  readSave,
  saveAdventure,
  setPrefs,
  storageUsed,
  STORAGE_WARN_BYTES,
} from '../storage'
import '../player/play.css'

const SAMPLES = [vesperJson, showcaseJson, funhouseJson, minimalJson]
  .map((j) => loadAdventure(j))
  .filter((r): r is { ok: true; data: Adventure } => r.ok)
  .map((r) => r.data)

export function Home() {
  const { start, resume } = usePlayer()
  const openEditor = useEditor((s) => s.open)
  const edit = (adv: Adventure) => {
    // samples are copied so the originals stay pristine
    const a = getAdventure(adv.id).ok ? adv : { ...structuredClone(adv) }
    openEditor(a)
    location.hash = '#/editor'
  }
  const [, refresh] = useState(0)
  const [error, setError] = useState<string>()
  const fileRef = useRef<HTMLInputElement>(null)
  const saved = listAdventures()

  const ensureSaved = (adv: Adventure) => {
    if (!getAdventure(adv.id).ok) {
      const r = saveAdventure(adv)
      if (!r.ok) setError(r.error)
    }
    setPrefs({ lastAdventureId: adv.id })
  }
  const [welcomed, setWelcomed] = useState(() => {
    try {
      return localStorage.getItem('cyoa:welcomed') === '1'
    } catch {
      return true
    }
  })
  const play = (adv: Adventure, dm: boolean) => {
    ensureSaved(adv)
    start(adv, { mode: dm ? 'dm' : 'normal' })
    location.hash = dm ? '#/dm' : '#/play'
  }
  const cont = (adventureId: string, slotId: string, dm: boolean) => {
    const a = getAdventure(adventureId)
    const s = readSave(adventureId, slotId)
    if (!a.ok || !s.ok) return setError('That save could not be loaded: ' + (!a.ok ? a.errors : !s.ok ? s.errors : []).map((e) => e.message).join('; '))
    setPrefs({ lastAdventureId: adventureId })
    resume(a.data, s.data)
    location.hash = dm ? '#/dm' : '#/play'
  }
  const onFile = async (f: File) => {
    setError(undefined)
    const parsed = await parseFile(f)
    if (!parsed.result.ok)
      return setError(
        `Couldn't import ${f.name}:\n` +
          parsed.result.errors
            .slice(0, 8)
            .map((e) => `${e.path || '(file)'}: ${e.message}`)
            .join('\n'),
      )
    if (parsed.kind === 'adventure') {
      const r = saveAdventure(parsed.result.data as Adventure)
      if (!r.ok) setError(r.error)
    } else {
      const run = parsed.result.data as import('../schema').RunState
      const a = getAdventure(run.adventureId)
      if (!a.ok) return setError('Import the adventure for this save first.')
      resume(a.data, run)
      location.hash = '#/dm'
    }
    refresh((n) => n + 1)
  }
  const used = storageUsed()

  const AdvRow = ({ adv, sample }: { adv: { id: string; title: string; updatedAt?: string }; sample?: Adventure }) => {
    const saves = listSaves(adv.id)
    const auto = saves.find((s) => s.slotId === AUTOSAVE_SLOT)
    const loaded = sample ? undefined : getAdventure(adv.id)
    const full = sample ?? (loaded?.ok ? loaded.data : undefined)
    const problem = loaded && !loaded.ok ? loaded.errors[0] : undefined
    const repaired = loaded?.ok ? loaded.repaired : undefined
    return (
      <div className="adv-row">
        <div className="title">
          <b>{adv.title}</b>
          <small>
            {sample ? 'Sample' : `Saved ${adv.updatedAt ? new Date(adv.updatedAt).toLocaleString() : ''}`}
            {auto ? ` · last at "${auto.nodeTitle}"` : ''}
          </small>
          {problem && (
            <small className="load-problem" role="alert">
              Can't open this adventure: {problem.path ? `${problem.path}: ` : ''}
              {problem.message}
            </small>
          )}
          {repaired && (
            <small className="load-fixed" title={repaired.map((r) => `${r.path}: ${r.message}`).join('\n')}>
              Fixed when loading: removed {repaired.length === 1 ? `one bad value (${repaired[0].path})` : `${repaired.length} bad values`}. Open it and check that part.
            </small>
          )}
          {saves.filter((s) => s.slotId !== AUTOSAVE_SLOT).length > 0 && (
            <small>
              {saves
                .filter((s) => s.slotId !== AUTOSAVE_SLOT)
                .map((s) => (
                  <span key={s.slotId} style={{ marginRight: 8 }}>
                    <a href="#/dm" onClick={(e) => (e.preventDefault(), cont(adv.id, s.slotId, true))}>
                      {s.name}
                    </a>{' '}
                    <a href="#/" onClick={(e) => (e.preventDefault(), deleteSave(adv.id, s.slotId), refresh((n) => n + 1))} title="Delete save">
                      ×
                    </a>
                  </span>
                ))}
            </small>
          )}
        </div>
        {auto && (
          <button className="btn small" onClick={() => cont(adv.id, AUTOSAVE_SLOT, true)}>
            Continue
          </button>
        )}
        <button className="btn small" disabled={!full} onClick={() => full && play(full, false)}>
          Play
        </button>
        <button className="btn small primary" disabled={!full} onClick={() => full && play(full, true)}>
          Run as DM
        </button>
        <button className="btn small" disabled={!full} onClick={() => full && edit(full)}>
          Edit
        </button>
        {!sample && (
          <>
            <button className="btn small ghost" onClick={() => (full ? exportAdventure(full) : exportRawAdventure(adv.id, adv.title))} title={full ? undefined : 'Download it exactly as saved'}>
              Export
            </button>
            <button
              className="btn small ghost danger"
              onClick={() => {
                if (confirm(`Delete "${adv.title}" and its saves from this browser?`)) {
                  deleteAdventure(adv.id)
                  refresh((n) => n + 1)
                }
              }}
            >
              Delete
            </button>
          </>
        )}
      </div>
    )
  }

  return (
    <div className="home">
      <h1>Adventure Builder</h1>
      {saved.length === 0 && !welcomed && (
        <section className="card welcome" aria-label="Start here">
          <div className="welcome-head">
            <h3>Start here</h3>
            <button className="btn small ghost" onClick={() => (localStorage.setItem('cyoa:welcomed', '1'), setWelcomed(true))}>
              Got it
            </button>
          </div>
          <ol className="welcome-steps">
            <li>
              <b>Try one as the DM.</b> You read the scenes, the players decide, you can force rolls and undo.
              <button
                className="btn small primary"
                onClick={() =>
                  play(
                    SAMPLES.find((x) => x.id === 'sample-funhouse')!,
                    true,
                  )
                }
              >
                Run The Funhouse
              </button>
            </li>
            <li>
              <b>Build your own.</b> Scenes are cards on a map; choices are arrows. Double-click to add a scene.
              <button className="btn small" onClick={() => edit(newFromStarter())}>
                Start from the starter pack
              </button>
            </li>
            <li>
              <b>Bring phones in.</b> On the DM screen press <i>Let players join</i>; everyone scans the QR code and plays their own character.
            </li>
          </ol>
        </section>
      )}
      <section className="card">
        <h3>Your adventures</h3>
        {saved.length === 0 && <p className="member-sub">Nothing saved yet. Import an adventure file or start a sample below.</p>}
        {saved.map((m) => (
          <AdvRow key={m.id} adv={m} />
        ))}
        <div className="dm-row" style={{ marginTop: 10 }}>
          <button className="btn primary" onClick={() => edit(createEmptyAdventure('Untitled adventure'))}>
            New adventure
          </button>
          <button className="btn" onClick={() => edit(newFromStarter())}>
            New from starter pack
          </button>
          <button
            className="btn"
            onClick={() => {
              const a = newDungeonRun()
              edit(a)
              useEditor.getState().select({ kind: 'node', id: a.nodes.find((n) => n.type === 'start')!.id })
            }}
            title="A generated dungeon with the starter pack: tweak the settings, then Play"
          >
            🏰 New dungeon run
          </button>
          <a className="btn" href={`${location.search}#/join`}>
            📱 Join a game
          </a>
          <button className="btn" onClick={() => fileRef.current?.click()}>
            Import adventure or save (.json)
          </button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} aria-label="Import file" />
        </div>
        {error && <p className="error">{error}</p>}
        {used > STORAGE_WARN_BYTES && <p className="error">Browser storage is almost full ({(used / 1048576).toFixed(1)} MB). Export and delete what you don’t need.</p>}
      </section>
      <section className="card">
        <h3>Samples</h3>
        {SAMPLES.filter((s) => !saved.some((m) => m.id === s.id)).map((s) => (
          <AdvRow key={s.id} adv={s} sample={s} />
        ))}
      </section>
      {lanInfo() ? (
        <section className="card lan-note">
          <h3>📶 Running on your Wi-Fi</h3>
          <p className="member-sub">
            Phones join this computer directly, no internet needed. Adventures you saved on the website live there, not here (browsers keep each address separate). To bring one over, use 🔗 Share in
            the editor and open the link here, or Export there and Import here.
          </p>
        </section>
      ) : (
        <details className="card lan-note">
          <summary>
            <b>📶 Play on your Wi-Fi without internet or relays</b>
          </summary>
          <p className="member-sub">
            Run the little host program on the DM computer (needs Node.js 18+, which most Linux setups have or can get with <code>sudo apt install nodejs</code>):
          </p>
          <ol className="member-sub">
            <li>
              <a href="./adventure-host.mjs" download>
                Download adventure-host.mjs
              </a>
            </li>
            <li>
              In a terminal: <code>node ~/Downloads/adventure-host.mjs</code>
            </li>
            <li>Open the address it prints, Run as DM, Let players join. Phones scan the QR and connect straight to your computer.</li>
          </ol>
          <p className="member-sub">
            Keep the terminal open while you play. If phones can’t load the page, your firewall may be blocking port 8080: <code>sudo ufw allow 8080</code>.
          </p>
        </details>
      )}
      <p className="member-sub">
        Tip: run as DM on your laptop, then click <b>Open TV display</b> and drag that window to the TV (or screen-share just that window).
      </p>
    </div>
  )
}
