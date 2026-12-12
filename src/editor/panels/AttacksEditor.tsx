/** An enemy's dodge attacks: one attack, or a set sequence (one per enemy turn, in order, then round again). */
import type { DodgeAttack } from '../../schema'
import { Num, Sel, Txt } from '../logic/common'
import { PatternPicker } from '../logic/MinigameSpecEditor'

const clean = (a: DodgeAttack): DodgeAttack => Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined)) as DodgeAttack

export function AttackFields({ value, onChange }: { value: DodgeAttack; onChange: (patch: Partial<DodgeAttack>) => void }) {
  return (
    <>
      <Txt label="Warning line before it (optional)" wide value={value.text} placeholder="e.g. It raises its spear." onChange={(text) => onChange({ text: text || undefined })} />
      <div className="inline">
        <Num label="Seconds" value={value.seconds ?? 5} min={1} onChange={(n) => onChange({ seconds: n === 5 ? undefined : n })} />
        <Num label="Speed" value={value.speed ?? 1} min={0.3} step={0.1} onChange={(n) => onChange({ speed: n === 1 ? undefined : n })} />
        <Num label="Damage per hit" value={value.damagePerHit ?? 1} min={0} onChange={(n) => onChange({ damagePerHit: n === 1 ? undefined : n })} />
      </div>
      <div className="inline">
        <Sel
          label="Heart"
          value={value.soul ?? 'red'}
          options={[
            { value: 'red', label: 'red (moves freely)' },
            { value: 'blue', label: 'blue (gravity, jumps)' },
          ]}
          onChange={(soul) => onChange({ soul: soul === 'blue' ? 'blue' : undefined })}
        />
        <Num label="Box size (100 = full)" value={value.box ?? 100} min={30} max={100} onChange={(n) => onChange({ box: !n || n >= 100 ? undefined : n })} />
        <Num label="Closes in to (blank = no)" value={value.shrinkTo} min={30} max={100} onChange={(n) => onChange({ shrinkTo: n || undefined })} />
      </div>
      <PatternPicker value={value.patterns} onChange={(patterns) => onChange({ patterns })} />
    </>
  )
}

/** Edits `attacks` (a sequence); an old single `dodge` shows as the first attack and is moved into the list on edit. */
export function AttacksEditor({ attacks, dodge, onChange }: { attacks: DodgeAttack[] | undefined; dodge: DodgeAttack | undefined; onChange: (attacks: DodgeAttack[] | undefined) => void }) {
  const list = attacks?.length ? attacks : [dodge ?? {}]
  const set = (next: DodgeAttack[]) => onChange(next.length === 1 && !Object.keys(clean(next[0])).length ? undefined : next.map(clean))
  return (
    <div className="attacks-editor">
      {list.map((a, i) => (
        <div key={i} className="branch" aria-label={`Attack ${i + 1}`}>
          {list.length > 1 && (
            <div className="inline">
              <strong>Turn {i + 1}</strong>
              <button className="btn small ghost danger" aria-label={`Remove attack ${i + 1}`} onClick={() => set(list.filter((_, k) => k !== i))}>
                ✕
              </button>
            </div>
          )}
          <AttackFields value={a} onChange={(patch) => set(list.map((x, k) => (k === i ? { ...x, ...patch } : x)))} />
        </div>
      ))}
      <button className="btn small" onClick={() => set([...list, {}])}>
        + Attack (next turn)
      </button>
      {list.length > 1 && <div className="hint">One attack per turn, in this order, then from the top again.</div>}
    </div>
  )
}
