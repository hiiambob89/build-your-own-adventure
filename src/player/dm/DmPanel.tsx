/**
 * DM controls: force/enter rolls, jump, live HP/tag/item/money edits, undo/redo, log, display window.
 */
import { HostPanel } from '../../net/HostPanel'
import { useEffect, useState } from 'react'
import { exportSave, listSaves, writeSave } from '../../storage'
import { diffRuns } from '../../engine/sandbox'
import { nodeTitle, usePlayer } from '../store'
import type { PlayView } from '../viewModel'

export function DmPanel({ view }: { view: PlayView }) {
  const { adventure, run, dispatch: raw, undo, redo, past, future, test, startTestRun } = usePlayer()
  const dispatch: typeof raw = (a) => raw(a, 'dm')
  const [dice, setDice] = useState('')
  const [jump, setJump] = useState('')
  const [who, setWho] = useState('')
  const [tag, setTag] = useState('')
  const [item, setItem] = useState('')
  const [slotName, setSlotName] = useState('')
  const [logFilter, setLogFilter] = useState<'all' | 'roll' | 'effect' | 'override' | 'reaction'>('all')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).tagName === 'INPUT') return
      if (e.key === 'z' && !e.shiftKey) (e.preventDefault(), undo())
      if (e.key === 'y' || (e.key === 'z' && e.shiftKey)) (e.preventDefault(), redo())
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo])

  if (!adventure || !run) return null
  const group = run.groups.find((g) => g.id === run.activeGroupId)!
  const target = who || view.party.find((c) => c.acting)?.id || view.party[0]?.id
  const ch = target ? run.characters[target] : undefined
  const allNodes = [...adventure.nodes].sort((a, b) => a.title.localeCompare(b.title))
  const pool = adventure.pools.flatMap((p) => p.entries.map((e) => ({ id: e.id, name: `${p.name}: ${e.name}` })))
  const log = [...run.log].filter((l) => logFilter === 'all' || l.kind === logFilter).slice(-200)

  const editChar = (patch: Record<string, unknown>) => target && dispatch({ type: 'dmEditState', patch: { characters: { [target]: patch } } })

  const diff = test ? diffRuns(adventure, test.baseline, run) : undefined
  return (
    <section className="card dm-tools" aria-label="DM controls">
      {test && diff && (
        <div className="test-banner" aria-label="Test run">
          <b>🧪 Test run:</b> {test.name}
          <div className="dm-row" style={{ margin: '6px 0' }}>
            <button className="btn small" onClick={() => startTestRun(usePlayer.getState().source ?? adventure, test.name, test.restart)}>
              ↺ Restart test
            </button>
            <a className="btn small ghost" href="#/editor">
              ← Back to editor
            </a>
          </div>
          <h3>What changed</h3>
          {diff.characters.length === 0 && diff.world.length === 0 && <div className="member-sub">Nothing yet.</div>}
          {diff.characters.map((c) => (
            <div key={c.name} className="member-sub">
              <b>{c.name}:</b> {c.changes.join(' · ')}
            </div>
          ))}
          {diff.world.length > 0 && (
            <div className="member-sub">
              <b>World:</b> {diff.world.join(' · ')}
            </div>
          )}
        </div>
      )}
      <h3>DM controls</h3>
      <div className="dm-row">
        <button className="btn small" onClick={undo} disabled={!past.length}>
          ↶ Undo
        </button>
        <button className="btn small" onClick={redo} disabled={!future.length}>
          Redo ↷
        </button>
        <button className="btn small" onClick={() => window.open(`${location.pathname}#/display`, 'cyoa-display', 'popup,width=1280,height=720')}>
          Open TV display
        </button>
      </div>
      {!test && <HostPanel run={run} />}
      <label className="actor-picker" title="Random, best, first-died… picks pause so you can confirm or change them">
        <input type="checkbox" checked={!!run.dmConfirmTargets} onChange={(e) => dispatch({ type: 'dmSetConfirmTargets', on: e.target.checked })} />
        Confirm automatic target picks
      </label>

      <DmSection title="Next roll" id="next-roll" defaultOpen={true}>
        <div className="dm-row">
          <button className="btn small" onClick={() => dispatch({ type: 'dmForceRoll', override: { type: 'success' } })}>
            Succeed
          </button>
          <button className="btn small" onClick={() => dispatch({ type: 'dmForceRoll', override: { type: 'failure' } })}>
            Fail
          </button>
          <input aria-label="Dice roll 1-100" type="number" min={1} max={100} placeholder="d100" value={dice} onChange={(e) => setDice(e.target.value)} />
          <button
            className="btn small"
            disabled={!(Number(dice) >= 1 && Number(dice) <= 100)}
            onClick={() => {
              dispatch({ type: 'dmForceRoll', override: { type: 'rollValue', value: Math.trunc(Number(dice)) } })
              setDice('')
            }}
          >
            Use my roll
          </button>
        </div>
        <div className="dm-row" style={{ marginTop: 6 }}>
          <button className="btn small" onClick={() => dispatch({ type: 'dmForceRoll', override: { type: 'noEncounter' } })}>
            Skip encounter
          </button>
          {pool.length > 0 && (
            <select aria-label="Force encounter" value="" onChange={(e) => e.target.value && dispatch({ type: 'dmForceRoll', override: { type: 'encounterEntry', entryId: e.target.value } })}>
              <option value="">Force encounter…</option>
              {pool.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
        </div>
        {view.armed && <div className="armed">Armed: {view.armed}</div>}
      </DmSection>

      <DmSection title="Jump to scene" id="jump-to-scene" defaultOpen={true}>
        <div className="dm-row">
          <select aria-label="Jump to scene" value={jump} onChange={(e) => setJump(e.target.value)}>
            <option value="">Choose a scene…</option>
            {allNodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.title}
              </option>
            ))}
          </select>
          <button className="btn small" disabled={!jump} onClick={() => dispatch({ type: 'dmJump', groupId: group.id, nodeId: jump, runOnEnter: true })}>
            Go
          </button>
          <button
            className="btn small ghost"
            disabled={!jump}
            onClick={() => dispatch({ type: 'dmJump', groupId: group.id, nodeId: jump, runOnEnter: false })}
            title="Move without running the scene's on-enter effects"
          >
            Go quietly
          </button>
        </div>
      </DmSection>

      {view.party.length > 0 && ch && (
        <DmSection title="Edit character" id="edit-character" defaultOpen={false}>
          <div className="dm-row">
            <select aria-label="Character to edit" value={target} onChange={(e) => setWho(e.target.value)}>
              {view.party.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            {ch.hp && (
              <>
                <button className="btn small" onClick={() => editChar({ hp: { current: ch.hp!.current - 1 } })}>
                  −1 HP
                </button>
                <button className="btn small" onClick={() => editChar({ hp: { current: ch.hp!.current + 1 } })}>
                  +1 HP
                </button>
                <span className="member-sub">
                  {ch.hp.current}/{ch.hp.max}
                </span>
              </>
            )}
          </div>
          <div className="dm-row" style={{ marginTop: 6 }}>
            <select aria-label="Tag" value={tag} onChange={(e) => setTag(e.target.value)}>
              <option value="">Tag…</option>
              {adventure.tags
                .filter((t) => t.scopes.includes('character'))
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </select>
            <button className="btn small" disabled={!tag} onClick={() => editChar({ tags: [...ch.tags.filter((t) => t.tagId !== tag), { tagId: tag }] })}>
              Add
            </button>
            <button className="btn small" disabled={!tag} onClick={() => editChar({ tags: ch.tags.filter((t) => t.tagId !== tag) })}>
              Remove
            </button>
          </div>
          <div className="dm-row" style={{ marginTop: 6 }}>
            <select aria-label="Item" value={item} onChange={(e) => setItem(e.target.value)}>
              <option value="">Item…</option>
              {adventure.items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
            <button className="btn small" disabled={!item} onClick={() => editChar({ items: { ...ch.items, [item]: (ch.items[item] ?? 0) + 1 } })}>
              Give
            </button>
            <button className="btn small" disabled={!item} onClick={() => editChar({ items: { ...ch.items, [item]: Math.max(0, (ch.items[item] ?? 0) - 1) } })}>
              Take
            </button>
          </div>
          {(adventure.currencies ?? []).map((c) => (
            <div className="dm-row" key={c.id} style={{ marginTop: 6 }}>
              <span className="member-sub">{c.name}</span>
              {[-5, -1, 1, 5].map((d) => (
                <button key={d} className="btn small" onClick={() => editChar({ money: { ...(ch.money ?? {}), [c.id]: Math.max(0, (ch.money?.[c.id] ?? 0) + d) } })}>
                  {d > 0 ? `+${d}` : d}
                </button>
              ))}
              <span className="member-sub">{ch.money?.[c.id] ?? 0}</span>
            </div>
          ))}
        </DmSection>
      )}

      <DmSection title="Save" id="save" defaultOpen={true}>
        <div className="dm-row">
          <input aria-label="Save name" placeholder="Save name" value={slotName} onChange={(e) => setSlotName(e.target.value)} />
          <button
            className="btn small"
            onClick={() => {
              const name = slotName.trim() || `Save ${new Date().toLocaleString()}`
              writeSave(adventure.id, `slot-${Date.now()}`, name, run, nodeTitle(adventure, run))
              setSlotName('')
            }}
          >
            Save
          </button>
          <button className="btn small ghost" onClick={() => exportSave(adventure, run)}>
            Export
          </button>
        </div>
        <div className="member-sub">{listSaves(adventure.id).filter((x) => x.slotId !== 'autosave').length} named saves · autosaves after every action (load from the home screen)</div>
      </DmSection>

      <DmSection title="Log" id="log" defaultOpen={true}>
        <div className="dm-row" style={{ marginBottom: 6 }}>
          {(['all', 'roll', 'effect', 'override', 'reaction'] as const).map((k) => (
            <button key={k} className={`btn small${logFilter === k ? ' primary' : ''}`} onClick={() => setLogFilter(k)}>
              {k}
            </button>
          ))}
        </div>
        <div className="log" aria-label="Log">
          {[...log].reverse().map((l) => (
            <div key={l.seq} className={`k-${l.kind}`} title={l.detail?.breakdown?.map((b) => `${b.label}: ${b.add > 0 ? '+' : ''}${b.add}`).join('\n')}>
              {l.message}
            </div>
          ))}
        </div>
      </DmSection>
    </section>
  )
}

/** A collapsible DM section that remembers whether it was open. */
function DmSection({ title, id, defaultOpen, children }: { title: string; id: string; defaultOpen: boolean; children: React.ReactNode }) {
  const key = `cyoa:dm:${id}`
  const saved = (() => {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  })()
  return (
    <details
      className="dm-section"
      open={saved === null ? defaultOpen : saved === '1'}
      onToggle={(e) => {
        try {
          localStorage.setItem(key, (e.currentTarget as HTMLDetailsElement).open ? '1' : '0')
        } catch {
          /* private mode */
        }
      }}
    >
      <summary>{title}</summary>
      {children}
    </details>
  )
}
