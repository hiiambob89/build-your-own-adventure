/** Editor for a mini-game's settings (kind + per-kind knobs). */
import { DODGE_PATTERNS, MINIGAME_KINDS, type DodgePattern, type MinigameSpec } from '../../schema'
import { useState } from 'react'
import { Num, Sel, Txt } from './common'
import { LevelBuilder } from './LevelBuilder'

export const KIND_LABELS: Record<MinigameSpec['kind'], string> = {
  dodge: 'Dodge (Undertale-style bullets)',
  timing: 'Timing (stop the needle)',
  memory: 'Memory (repeat the sequence)',
  slide: 'Slide puzzle',
  lights: 'Lights out',
  riddle: 'Riddle / password',
  platform: 'Platformer (run and jump)',
}

export function defaultSpec(kind: MinigameSpec['kind']): MinigameSpec {
  switch (kind) {
    case 'dodge':
      return { kind, seconds: 6, speed: 1, damagePerHit: 1 }
    case 'timing':
      return { kind, speed: 1, zone: 18, tries: 3, needed: 2 }
    case 'memory':
      return { kind, length: 5 }
    case 'slide':
      return { kind, size: 3, seconds: 120 }
    case 'lights':
      return { kind, size: 4, seconds: 120 }
    case 'riddle':
      return { kind, question: 'What has keys but opens no locks?', answers: ['piano', 'a piano'], attempts: 3 }
    case 'platform':
      return { kind, lives: 3, damagePerFall: 1 }
  }
}

export const PATTERN_LABELS: Partial<Record<DodgePattern, string>> = {
  lances: 'spears (warned)',
  bones: 'bones (jump; blue soul)',
  colors: 'blue/orange bars',
}
export function PatternPicker({ value, onChange }: { value: DodgePattern[] | undefined; onChange: (v: DodgePattern[] | undefined) => void }) {
  const on = new Set(value ?? [])
  return (
    <div className="inline" role="group" aria-label="Bullet patterns">
      <span>Patterns</span>
      {DODGE_PATTERNS.map((p) => (
        <label key={p} className="inline">
          <input
            type="checkbox"
            checked={on.has(p)}
            onChange={(e) => {
              const next = DODGE_PATTERNS.filter((x) => (x === p ? e.target.checked : on.has(x)))
              onChange(next.length ? [...next] : undefined)
            }}
          />
          {PATTERN_LABELS[p] ?? p}
        </label>
      ))}
      {!on.size && <span className="hint">(random)</span>}
    </div>
  )
}

export function MinigameSpecEditor({ value: g, onChange, fixedKind }: { value: MinigameSpec; onChange: (g: MinigameSpec) => void; fixedKind?: boolean }) {
  const set = (patch: Partial<MinigameSpec>) => onChange({ ...g, ...patch } as MinigameSpec)
  return (
    <>
      {!fixedKind && <Sel label="Game" value={g.kind} options={MINIGAME_KINDS.map((k) => ({ value: k, label: KIND_LABELS[k] }))} onChange={(k) => onChange(defaultSpec(k))} />}
      {g.kind === 'dodge' && (
        <>
          <div className="inline">
            <Num label="Seconds" min={2} max={60} value={g.seconds} onChange={(seconds) => set({ seconds })} />
            <Num label="Speed" min={0.3} max={3} step={0.1} value={g.speed} onChange={(speed) => set({ speed })} />
          </div>
          <div className="inline">
            <Num label="Damage per hit" min={0} value={g.damagePerHit} onChange={(damagePerHit) => set({ damagePerHit })} />
            <Num label="Hits allowed (still success)" min={0} value={g.allowedHits} onChange={(allowedHits) => set({ allowedHits })} />
          </div>
          <div className="inline">
            <Sel
              label="Heart"
              value={g.soul ?? 'red'}
              options={[
                { value: 'red', label: 'red (moves freely)' },
                { value: 'blue', label: 'blue (gravity, jumps)' },
              ]}
              onChange={(soul) => set({ soul: soul === 'blue' ? 'blue' : undefined })}
            />
            <Num label="Box size" min={30} max={100} value={g.box ?? 100} onChange={(n) => set({ box: !n || n >= 100 ? undefined : n })} />
            <Num label="Closes in to" min={30} max={100} value={g.shrinkTo} onChange={(n) => set({ shrinkTo: n || undefined })} />
          </div>
          <PatternPicker value={g.patterns} onChange={(patterns) => set({ patterns })} />
        </>
      )}
      {g.kind === 'timing' && (
        <div className="inline">
          <Num label="Speed" min={0.3} max={4} step={0.1} value={g.speed} onChange={(speed) => set({ speed })} />
          <Num label="Zone width %" min={3} max={60} value={g.zone} onChange={(zone) => set({ zone })} />
          <Num label="Tries" min={1} max={10} value={g.tries} onChange={(tries) => set({ tries })} />
          <Num label="Hits needed" min={1} max={10} value={g.needed} onChange={(needed) => set({ needed })} />
        </div>
      )}
      {g.kind === 'memory' && <Num label="Sequence length" min={2} max={15} value={g.length} onChange={(length) => set({ length })} />}
      {(g.kind === 'slide' || g.kind === 'lights') && (
        <div className="inline">
          <Num label="Grid size" min={g.kind === 'slide' ? 2 : 3} max={g.kind === 'slide' ? 5 : 6} value={g.size} onChange={(size) => set({ size })} />
          <Num label="Time limit (s)" min={10} value={g.seconds} onChange={(seconds) => set({ seconds })} />
        </div>
      )}
      {g.kind === 'riddle' && (
        <>
          <label className="col">
            Question
            <textarea rows={2} value={g.question} onChange={(e) => set({ question: e.target.value })} />
          </label>
          <AnswersField value={g.answers} onChange={(answers) => set({ answers })} />
          <div className="inline">
            <Num label="Attempts" min={1} max={20} value={g.attempts} onChange={(attempts) => set({ attempts })} />
            <Txt label="Hint" value={g.hint} placeholder="(optional)" onChange={(hint) => set({ hint: hint || undefined })} />
          </div>
          <div className="hint">Answers ignore case, punctuation and a leading “a/an/the”.</div>
        </>
      )}
      {g.kind === 'platform' && (
        <>
          <div className="inline" style={{ flexWrap: 'wrap' }}>
            <Num label="Lives" min={1} max={20} value={g.lives} onChange={(lives) => set({ lives: lives || undefined })} />
            <Num label="Damage per fall" min={0} value={g.damagePerFall} onChange={(damagePerFall) => set({ damagePerFall })} />
            <Num label="Time limit (s, 0 = none)" min={0} value={g.seconds ?? 0} onChange={(seconds) => set({ seconds: seconds || undefined })} />
          </div>
          <LevelBuilder value={g.level} onChange={(level) => set({ level })} />
        </>
      )}
    </>
  )
}

/** Comma-separated answers; keeps what you type (commas included) and saves the list. */
function AnswersField({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [draft, setDraft] = useState(value.join(', '))
  return (
    <Txt
      label="Accepted answers"
      wide
      value={draft}
      placeholder="comma separated"
      onChange={(v) => {
        setDraft(v)
        const list = v
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean)
        if (list.length) onChange(list)
      }}
    />
  )
}
