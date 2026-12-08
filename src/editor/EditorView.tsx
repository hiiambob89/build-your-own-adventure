/**
 * The editor: library tabs (left), canvas (center), selection panel (right), toolbar, problems.
 */
import { ShareButton } from '../share/ShareButton'
import { defaultDungeonConfig } from '../engine'
import { ReactFlowProvider, useReactFlow } from '@xyflow/react'
import { useEffect, useMemo, useState } from 'react'
import { validateAdventure } from '../engine'
import { createEmptyAdventure } from '../schema'
import { usePlayer } from '../player/store'
import { exportAdventure, getAdventure, getPrefs, listAdventures, STORAGE_WARN_BYTES, storageUsed } from '../storage'
import { Canvas } from './Canvas'
import { ChoicePanel } from './panels/ChoicePanel'
import { LibraryPanel, TABS } from './panels/LibraryPanel'
import { NodePanel } from './panels/NodePanel'
import { SettingsPanel } from './panels/SettingsPanel'
import { TestLab } from './panels/TestLab'
import { FolderPanel } from './panels/FolderPanel'
import { SceneSearch } from './SceneSearch'
import { findNodeAnywhere, LIBRARY_TABS, useEditor } from './store'
import './editor.css'
import '../player/play.css'

export function EditorView() {
  return (
    <ReactFlowProvider>
      <EditorInner />
    </ReactFlowProvider>
  )
}

/** Add-scene buttons that place the new node in the middle of what you're looking at. */
function AddButtons() {
  const { addNode, multi, createFolder } = useEditor()
  const rf = useReactFlow()
  const here = () => {
    const el = document.querySelector('.editor-center')?.getBoundingClientRect()
    const p = el ? rf.screenToFlowPosition({ x: el.left + el.width / 2 - 110, y: el.top + el.height / 2 - 60 }) : { x: 0, y: 0 }
    // step aside until the spot is free (cards are ~220×150)
    const a = useEditor.getState().adventure
    const all = a ? [...a.nodes, ...a.pools.flatMap((x) => x.entries.map((e) => e.node))] : []
    const busy = (x: number, y: number) => all.some((n) => Math.abs(n.position.x - x) < 240 && Math.abs(n.position.y - y) < 180)
    let x = Math.round(p.x)
    let y = Math.round(p.y)
    for (let i = 0; i < 40 && busy(x, y); i++) {
      if (i % 2 === 0) y += 200
      else x += 260
    }
    return { x, y }
  }
  return (
    <>
      <button className="btn small" onClick={() => addNode('story', here())}>
        + Scene
      </button>
      <button className="btn small" onClick={() => addNode('ending', here(), 'The End')}>
        + Ending
      </button>
      <button
        className="btn small"
        title="A scene that leads into generated dungeon floors"
        onClick={() => {
          const id = addNode('story', here(), 'Dungeon entrance')
          const ed = useEditor.getState()
          ed.updateNode(id, { text: 'A dark stair leads down.', dungeon: defaultDungeonConfig(ed.adventure!) })
        }}
      >
        + Dungeon
      </button>
      <button
        className="btn small"
        disabled={!multi.length}
        title="Shift-click or drag a box around scenes first"
        onClick={() => {
          const name = prompt('Folder name?', 'New folder')
          if (name) createFolder(name, multi)
        }}
      >
        📁 Folder{multi.length ? ` (${multi.length})` : ''}
      </button>
    </>
  )
}

function EditorInner() {
  const ed = useEditor()
  const { adventure, selection, select, undo, redo, past, future, saveError, savedAt } = ed
  const [showProblems, setShowProblems] = useState(false)
  const startPlayer = usePlayer((s) => s.start)

  // open the last adventure if nothing is open
  useEffect(() => {
    if (adventure) return
    const id = getPrefs().lastAdventureId ?? listAdventures()[0]?.id
    const a = id ? getAdventure(id) : undefined
    if (a?.ok) ed.open(a.data)
  }, [adventure, ed])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName
      if (!(e.ctrlKey || e.metaKey) || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 'z' && !e.shiftKey) (e.preventDefault(), undo())
      if (e.key === 'y' || (e.key === 'z' && e.shiftKey)) (e.preventDefault(), redo())
      if (e.key === 's') (e.preventDefault(), adventure && exportAdventure(adventure))
      if (e.key === 'k') (e.preventDefault(), setSearching(true))
      if (e.key === 'd') {
        const sel = useEditor.getState().selection
        if (sel?.kind === 'node') (e.preventDefault(), useEditor.getState().duplicateNode(sel.id))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo, adventure])
  const [searching, setSearching] = useState(false)
  const nearlyFull = useMemo(() => storageUsed() > STORAGE_WARN_BYTES, [savedAt])

  const problems = useMemo(() => (adventure ? validateAdventure(adventure) : []), [adventure])
  const errors = problems.filter((p) => p.severity === 'error').length

  if (!adventure) {
    return (
      <div className="home">
        <h1>Editor</h1>
        <p>No adventure open.</p>
        <button className="btn primary" onClick={() => ed.open(createEmptyAdventure('Untitled adventure'))}>
          New adventure
        </button>{' '}
        <a className="btn" href="#/">
          Open one from Home
        </a>
      </div>
    )
  }

  const play = (dm: boolean, startNodeId?: string) => {
    startPlayer(adventure, { mode: dm ? 'dm' : 'normal', startNodeId })
    location.hash = dm ? '#/dm' : '#/play'
  }

  let panel: React.ReactNode = <SettingsPanel adventure={adventure} />
  if (selection?.kind === 'node') {
    const n = findNodeAnywhere(adventure, selection.id)
    if (n) panel = <NodePanel adventure={adventure} node={n} onPlayFromHere={(id) => play(true, id)} />
  } else if (selection?.kind === 'choice') {
    const n = findNodeAnywhere(adventure, selection.nodeId)
    const c = n?.choices.find((x) => x.id === selection.id)
    if (n && c) panel = <ChoicePanel adventure={adventure} node={n} choice={c} />
  } else if (selection?.kind === 'folder') {
    const f = adventure.editor?.folders?.find((x) => x.id === selection.id)
    if (f) panel = <FolderPanel adventure={adventure} folder={f} />
  } else if (selection?.kind === 'testlab') {
    panel = <TestLab adventure={adventure} selectedId={selection.id} />
  } else if (selection?.kind === 'library') {
    panel = <LibraryPanel adventure={adventure} tab={selection.tab} selectedId={selection.id} />
  }

  const count = (tab: (typeof LIBRARY_TABS)[number]) => (tab === 'pools' ? adventure.pools.length : ((adventure[TABS[tab].key] ?? []) as unknown[]).length)

  return (
    <div className="editor">
      <nav className="editor-left" aria-label="Library">
        <h3>Adventure</h3>
        <button className={!selection || selection.kind === 'settings' ? 'active' : ''} onClick={() => select({ kind: 'settings' })}>
          Settings
        </button>
        <button className={selection?.kind === 'testlab' ? 'active' : ''} onClick={() => select({ kind: 'testlab' })}>
          <span>🧪 Test lab</span>
          <span className="count">{adventure.editor?.testParties?.length ?? 0}</span>
        </button>
        <h3>Library</h3>
        {LIBRARY_TABS.map((t) => (
          <button key={t} className={selection?.kind === 'library' && selection.tab === t ? 'active' : ''} onClick={() => select({ kind: 'library', tab: t })}>
            <span>{t === 'pools' ? 'Encounter pools' : TABS[t].label}</span>
            <span className="count">{count(t)}</span>
          </button>
        ))}
      </nav>
      <main className="editor-center">
        <div className="editor-toolbar">
          <input className="title-input" aria-label="Adventure title" value={adventure.title} onChange={(e) => ed.update((a) => ({ ...a, title: e.target.value }), 'title')} />
          <AddButtons />
          <button className="btn small" onClick={undo} disabled={!past.length} title="Ctrl+Z">
            ↶
          </button>
          <button className="btn small" onClick={redo} disabled={!future.length} title="Ctrl+Y">
            ↷
          </button>
          <button className={`btn small${errors ? ' danger' : ''}`} onClick={() => setShowProblems(!showProblems)}>
            {errors ? `⚠ ${errors} error${errors > 1 ? 's' : ''}` : '✓'} {problems.length - errors ? `· ${problems.length - errors} warnings` : 'No problems'}
          </button>
          <ShareButton adventure={adventure} />
          <button className="btn small ghost" onClick={() => setSearching(true)} title="Ctrl+K">
            🔍
          </button>
          <span className="grow" />
          <span className="saved">{saveError ? `⚠ ${saveError}` : savedAt ? 'Saved' : ''}</span>
          <button className="btn small" onClick={() => play(false)}>
            ▶ Play
          </button>
          <button className="btn small primary" onClick={() => play(true)}>
            Run as DM
          </button>
          <button className="btn small ghost" onClick={() => exportAdventure(adventure)} title="Ctrl+S">
            Export
          </button>
        </div>
        {nearlyFull && <div className="banner warn">Browser storage is almost full. Export your adventures (Ctrl+S) and delete ones you don’t need from Home.</div>}
        <div className="editor-canvas">
          <Canvas problems={problems} />
          {!adventure.nodes.length && <div className="canvas-hint">Double-click anywhere to add a scene. Drag from a scene’s bottom dot to empty space to make the next one.</div>}
        </div>
        {searching && <SceneSearch adventure={adventure} onClose={() => setSearching(false)} />}
        {showProblems && (
          <div className="problems" aria-label="Problems">
            {problems.length === 0 && <div>No problems found. (Checks are structural: locked paths count as paths.)</div>}
            {problems.map((p, i) => (
              <div
                key={i}
                className={`p ${p.severity}`}
                onClick={() => {
                  if (p.choiceId && p.nodeId) select({ kind: 'choice', nodeId: p.nodeId, id: p.choiceId })
                  else if (p.nodeId) select({ kind: 'node', id: p.nodeId })
                }}
              >
                {p.severity === 'error' ? '⛔' : '⚠'} {p.message}
              </div>
            ))}
          </div>
        )}
      </main>
      <aside className="editor-right" aria-label="Properties">
        {panel}
      </aside>
    </div>
  )
}
