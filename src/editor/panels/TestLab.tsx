/**
 * Test lab: preset parties (editor-only), play a scene or an encounter with them in the DM view,
 * or simulate many runs with random choices and see the outcomes.
 */
import { useState } from 'react'
import { simulate, startTest, type SimResult } from '../../engine/sandbox'
import { newId, type Adventure, type TestParty } from '../../schema'
import { usePlayer } from '../../player/store'
import { LogicContext, Num, Pick, Sel, Txt } from '../logic/common'
import { useEditor } from '../store'
import { MoneyMap, StatMapEditor, TagList } from './LibraryForms'

export function TestLab({ adventure, selectedId }: { adventure: Adventure; selectedId?: string }) {
  const { update, select } = useEditor()
  const parties = adventure.editor?.testParties ?? []
  const party = parties.find((p) => p.id === selectedId)
  const setParties = (next: TestParty[]) => update((a) => ({ ...a, editor: { ...a.editor, testParties: next.length ? next : undefined } }), `testparties:${selectedId ?? ''}`)
  const setParty = (p: TestParty) => setParties(parties.map((x) => (x.id === p.id ? p : x)))
  const [startKind, setStartKind] = useState<'scene' | 'encounter'>('scene')
  const [nodeId, setNodeId] = useState<string>()
  const [entryId, setEntryId] = useState<string>()
  const [runs, setRuns] = useState(50)
  const [sim, setSim] = useState<SimResult>()
  const [busy, setBusy] = useState(false)
  const startTestRun = usePlayer((s) => s.startTestRun)

  const opts = () => ({ party, nodeId: nodeId || undefined, entryId: startKind === 'encounter' ? entryId || undefined : undefined })
  const label = () => {
    const where = startKind === 'encounter' && entryId ? adventure.pools.flatMap((p) => p.entries).find((e) => e.id === entryId)?.name : adventure.nodes.find((n) => n.id === nodeId)?.title ?? 'the start'
    return `${party?.name ?? 'Default party'} @ ${where}`
  }

  return (
    <LogicContext.Provider value={{ adventure, bindings: [] }}>
      <div>
        <h2>Test lab</h2>
        <p className="hint">Try scenes and encounters with preset parties. Test runs never touch real saves.</p>

        <h3>Test parties</h3>
        <div className="row-list">
          <div className={`row-item${!party ? ' sel' : ''}`} style={!party ? { borderColor: 'var(--accent)' } : undefined} onClick={() => select({ kind: 'testlab' })}>
            <span className="grow">Default party (as authored)</span>
          </div>
          {parties.map((p) => (
            <div key={p.id} className="row-item" style={p.id === selectedId ? { borderColor: 'var(--accent)' } : undefined} onClick={() => select({ kind: 'testlab', id: p.id })}>
              <span className="grow">{p.name}</span>
              <span className="muted">{p.characterIds ? `${p.characterIds.length} chars` : 'all'}</span>
            </div>
          ))}
        </div>
        <div className="inline" style={{ marginTop: 6 }}>
          <button
            className="btn small"
            onClick={() => {
              const id = newId()
              setParties([...parties, { id, name: 'New test party', overrides: {} }])
              select({ kind: 'testlab', id })
            }}
          >
            + Party
          </button>
          {party && (
            <>
              <button
                className="btn small ghost"
                onClick={() => {
                  const id = newId()
                  setParties([...parties, { ...structuredClone(party), id, name: `${party.name} (copy)` }])
                  select({ kind: 'testlab', id })
                }}
              >
                Duplicate
              </button>
              <button className="btn small ghost danger" onClick={() => (setParties(parties.filter((p) => p.id !== party.id)), select({ kind: 'testlab' }))}>
                Delete
              </button>
            </>
          )}
        </div>

        {party && <PartyEditor adventure={adventure} party={party} onChange={setParty} />}

        <h3>Start</h3>
        <Sel label="Start" value={startKind} options={[{ value: 'scene', label: 'at a scene' }, { value: 'encounter', label: 'inside an encounter' }]} onChange={setStartKind} />
        {startKind === 'encounter' && <Pick kind="entry" label="Encounter" value={entryId} onChange={setEntryId} />}
        <Pick kind="node" label={startKind === 'encounter' ? 'Return to' : 'Scene'} value={nodeId} allowEmpty="(the start scene)" onChange={(v) => setNodeId(v || undefined)} />
        <div className="inline" style={{ marginTop: 8 }}>
          <button
            className="btn small primary"
            disabled={startKind === 'encounter' && !entryId}
            onClick={() => {
              const o = opts()
              startTestRun(adventure, label(), () => startTest(adventure, { ...o, mode: 'dm' }))
              location.hash = '#/dm'
            }}
          >
            ▶ Play test (DM view)
          </button>
        </div>
        <div className="inline" style={{ marginTop: 8 }}>
          <button
            className="btn small"
            disabled={busy || (startKind === 'encounter' && !entryId)}
            onClick={() => {
              setBusy(true)
              setTimeout(() => {
                try {
                  setSim(simulate(adventure, { ...opts(), runs, maxSteps: startKind === 'encounter' ? 30 : 80 }))
                } finally {
                  setBusy(false)
                }
              }, 10)
            }}
          >
            {busy ? 'Simulating…' : `Simulate ×${runs}`}
          </button>
          <Num value={runs} min={1} max={1000} onChange={(n) => setRuns(Math.max(1, Math.min(1000, n || 1)))} ariaLabel="Number of runs" />
          <span className="hint">random choices</span>
        </div>
        {sim && <SimView sim={sim} />}
      </div>
    </LogicContext.Provider>
  )
}

function PartyEditor({ adventure, party, onChange }: { adventure: Adventure; party: TestParty; onChange: (p: TestParty) => void }) {
  const included = party.characterIds ?? adventure.characters.map((c) => c.id)
  const setO = (id: string, patch: Partial<TestParty['overrides'][string]>) => {
    const cur = { ...(party.overrides[id] ?? {}), ...patch }
    for (const k of Object.keys(cur) as (keyof typeof cur)[]) if (cur[k] === undefined) delete cur[k]
    onChange({ ...party, overrides: { ...party.overrides, [id]: cur } })
  }
  return (
    <div className="subcard" style={{ marginTop: 10 }}>
      <Txt label="Name" value={party.name} onChange={(name) => onChange({ ...party, name })} wide />
      <Num label="Seed" value={party.seed ?? 1} min={1} onChange={(seed) => onChange({ ...party, seed: seed || undefined })} />
      <h3>Characters</h3>
      {adventure.characters.length === 0 && <p className="hint">No characters yet: add some in the Characters tab.</p>}
      {adventure.characters.map((c) => {
        const on = included.includes(c.id)
        const o = party.overrides[c.id] ?? {}
        return (
          <details key={c.id} className="subcard" open={on && Object.keys(o).length > 0}>
            <summary className="inline" style={{ marginBottom: 0 }}>
              <input
                type="checkbox"
                checked={on}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => {
                  const next = e.target.checked ? [...included, c.id] : included.filter((x) => x !== c.id)
                  onChange({ ...party, characterIds: next.length === adventure.characters.length ? undefined : next })
                }}
              />
              <b>{c.name}</b>
              <span className="hint">{Object.keys(o).length ? `${Object.keys(o).length} override(s)` : 'as authored'}</span>
            </summary>
            {on && (
              <>
                {adventure.settings.healthEnabled && (
                  <div className="inline">
                    <Num label="HP" value={o.hp} min={0} onChange={(hp) => setO(c.id, { hp: Number.isFinite(hp) ? hp : undefined })} />
                    <Num label="Max" value={o.maxHp} min={1} onChange={(maxHp) => setO(c.id, { maxHp: maxHp || undefined })} />
                  </div>
                )}
                <StatMapEditor adventure={adventure} value={o.stats ?? {}} onChange={(stats) => setO(c.id, { stats: Object.keys(stats).length ? stats : undefined })} label="Stat overrides" />
                <label className="inline">
                  <input type="checkbox" checked={!!o.tags} onChange={(e) => setO(c.id, { tags: e.target.checked ? [...c.tags] : undefined })} />
                  <span>set tags</span>
                </label>
                {o.tags && <TagList adventure={adventure} value={o.tags} onChange={(tags) => setO(c.id, { tags })} scope="character" />}
                <label className="inline">
                  <input type="checkbox" checked={!!o.items} onChange={(e) => setO(c.id, { items: e.target.checked ? Object.fromEntries(c.items.map((s) => [s.itemId, s.qty])) : undefined })} />
                  <span>set items</span>
                </label>
                {o.items && <ItemQtyEditor adventure={adventure} value={o.items} onChange={(items) => setO(c.id, { items })} />}
                <MoneyMap adventure={adventure} value={o.money} onChange={(money) => setO(c.id, { money })} label="Money" />
              </>
            )}
          </details>
        )
      })}
      <h3>World tags</h3>
      <TagList adventure={adventure} value={party.gameTags ?? []} onChange={(gameTags) => onChange({ ...party, gameTags: gameTags.length ? gameTags : undefined })} scope="game" label="Set at start" />
    </div>
  )
}

function ItemQtyEditor({ adventure, value, onChange }: { adventure: Adventure; value: Record<string, number>; onChange: (v: Record<string, number>) => void }) {
  return (
    <div className="indent">
      {Object.entries(value).map(([id, q]) => (
        <div key={id} className="inline">
          <Num value={q} min={0} onChange={(n) => onChange({ ...value, [id]: Math.max(0, n) })} />
          <span style={{ flex: 1 }}>{adventure.items.find((i) => i.id === id)?.name ?? id}</span>
          <button
            className="btn small ghost danger"
            onClick={() => {
              const next = { ...value }
              delete next[id]
              onChange(next)
            }}
          >
            ✕
          </button>
        </div>
      ))}
      <select value="" aria-label="Add item" onChange={(e) => e.target.value && onChange({ ...value, [e.target.value]: 1 })}>
        <option value="">+ add item…</option>
        {adventure.items.map((i) => (
          <option key={i.id} value={i.id}>
            {i.name}
          </option>
        ))}
      </select>
    </div>
  )
}

function SimView({ sim }: { sim: SimResult }) {
  const pct = (n: number) => `${Math.round((n / sim.runs) * 100)}%`
  const sorted = (r: Record<string, number>) => Object.entries(r).sort((a, b) => b[1] - a[1])
  return (
    <div className="subcard sim" aria-label="Simulation results">
      <b>
        {sim.runs} runs · avg {sim.avgSteps} steps{sim.stuck ? ` · ${sim.stuck} hit the step limit` : ''}
      </b>
      <h3>Where it ended</h3>
      {sorted(sim.endings).map(([k, n]) => (
        <div key={k} className="sim-row">
          <span className="bar" style={{ width: pct(n) }} />
          <span>
            {pct(n)} {k}
          </span>
        </div>
      ))}
      {sim.characters.length > 0 && (
        <>
          <h3>Characters</h3>
          <table className="sim-table">
            <thead>
              <tr>
                <th>Who</th>
                <th>Died</th>
                <th>Avg HP lost</th>
                <th>Avg HP at end</th>
              </tr>
            </thead>
            <tbody>
              {sim.characters.map((c) => (
                <tr key={c.id}>
                  <td>{c.name}</td>
                  <td>{pct(c.deaths)}</td>
                  <td>{c.avgHpLost}</td>
                  <td>{c.avgHpEnd}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {Object.keys(sim.tagsGained).length > 0 && (
        <>
          <h3>Tags gained</h3>
          {sorted(sim.tagsGained).map(([k, n]) => (
            <div key={k}>
              {pct(n)} of runs: {k}
            </div>
          ))}
        </>
      )}
      {Object.keys(sim.worldTags).length > 0 && (
        <>
          <h3>World tags at the end</h3>
          {sorted(sim.worldTags).map(([k, n]) => (
            <div key={k}>
              {pct(n)}: {k}
            </div>
          ))}
        </>
      )}
    </div>
  )
}
