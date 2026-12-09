/**
 * Amount (fixed / range / % of HP / stat × / formula) and Chance (base % + modifiers + limits) editors.
 */
import type { Amount, Chance, Modifier } from '../../schema'
import { useContext } from 'react'
import { describeCondition, describeTarget, type NameLookup } from '../../engine/conditions'
import { FormulaInput, LogicContext, Num, Pick, Sel, Txt, namesFor } from './common'
import { ConditionEditor, defaultCondition } from './ConditionEditor'
import { TargetPicker } from './TargetPicker'

type AMode = 'fixed' | 'range' | 'percentOf' | 'stat' | 'formula'
const amode = (a: Amount): AMode => (typeof a === 'number' ? 'fixed' : 'type' in a ? a.type : 'range')

export function AmountEditor({ value, onChange, label = 'Amount', noHp }: { value: Amount; onChange: (a: Amount) => void; label?: string; noHp?: boolean }) {
  const m = amode(value)
  return (
    <div className="inline amount">
      <span>{label}</span>
      <Sel
        value={m}
        options={[
          { value: 'fixed', label: 'fixed' },
          { value: 'range', label: 'random range' },
          ...(noHp ? [] : [{ value: 'percentOf' as AMode, label: '% of HP' }]),
          { value: 'stat', label: 'a stat ×' },
          { value: 'formula', label: 'formula' },
        ]}
        onChange={(n) => {
          if (n === m) return
          if (n === 'fixed') onChange(1)
          if (n === 'range') onChange({ min: 1, max: 4 })
          if (n === 'percentOf') onChange({ type: 'percentOf', of: 'currentHp', value: 50 })
          if (n === 'stat') onChange({ type: 'stat', target: 'actingCharacter', statId: '', multiplier: 1 })
          if (n === 'formula') onChange({ type: 'formula', formula: 'acting.STR' })
        }}
      />
      {typeof value === 'number' && <Num value={value} onChange={onChange} />}
      {typeof value === 'object' && !('type' in value) && (
        <>
          <Num value={value.min} onChange={(min) => onChange({ ...value, min })} />
          <span>to</span>
          <Num value={value.max} onChange={(max) => onChange({ ...value, max })} />
        </>
      )}
      {typeof value === 'object' && 'type' in value && value.type === 'percentOf' && (
        <>
          <Num value={value.value} onChange={(v) => onChange({ ...value, value: v })} />
          <span>% of</span>
          <Sel
            value={value.of}
            options={[
              { value: 'currentHp', label: 'current HP' },
              { value: 'maxHp', label: 'max HP' },
            ]}
            onChange={(of) => onChange({ ...value, of })}
          />
        </>
      )}
      {typeof value === 'object' && 'type' in value && value.type === 'stat' && (
        <>
          <Pick kind="stat" value={value.statId} onChange={(statId) => onChange({ ...value, statId })} />
          <span>×</span>
          <Num value={value.multiplier ?? 1} step={0.5} onChange={(multiplier) => onChange({ ...value, multiplier })} />
          <TargetPicker value={value.target} onChange={(target) => onChange({ ...value, target })} label="of" />
        </>
      )}
      {typeof value === 'object' && 'type' in value && value.type === 'formula' && <FormulaInput value={value.formula} onChange={(formula) => onChange({ ...value, formula })} />}
    </div>
  )
}

/** "+8% for each Strength point above 3 (the acting character)" */
export function describeModifier(m: Modifier, names: NameLookup, unit = '%'): string {
  const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`)
  if (m.type === 'perStatPoint') {
    const agg = m.aggregate && m.aggregate !== 'max' ? ` (${m.aggregate === 'sum' ? 'added up' : m.aggregate === 'avg' ? 'averaged' : 'lowest'})` : ''
    return `${sign(m.perPoint)}${unit} for each ${m.statId ? names('stat', m.statId) : '(pick a stat)'} point${m.above ? ` above ${m.above}` : ''}, ${describeTarget(m.target, names)}${agg}`
  }
  if (m.type === 'ifCondition') return `${sign(m.add)}${unit} if ${describeCondition(m.when, names)}`
  if (m.type === 'formula') return `${unit === '%' ? 'add' : 'plus'} ${m.formula || '…'}${unit}`
  return ''
}

export function ModifierList({ value, onChange, unit = '%' }: { value: Modifier[] | undefined; onChange: (m: Modifier[] | undefined) => void; unit?: string }) {
  const list = value ?? []
  const lctx = useContext(LogicContext)
  const names: NameLookup = lctx ? namesFor(lctx.adventure) : (_k, id) => id
  const set = (i: number, m: Modifier) => onChange(list.map((x, k) => (k === i ? m : x)))
  return (
    <div className="mods">
      {list.map((m, i) => (
        <div key={i} className="subcond">
          <div className="mod-summary">
            {m.label ? `${m.label}: ` : ''}
            {describeModifier(m, names, unit)}
          </div>
          <div className="inline">
            <Sel
              value={m.type}
              options={[
                { value: 'perStatPoint', label: `${unit} per stat point` },
                { value: 'ifCondition', label: `${unit} if…` },
                { value: 'formula', label: `${unit} from a formula` },
              ]}
              onChange={(t) => {
                if (t === m.type) return
                if (t === 'perStatPoint') set(i, { type: 'perStatPoint', target: 'actingCharacter', statId: '', perPoint: 5, above: 3 })
                if (t === 'ifCondition') set(i, { type: 'ifCondition', when: defaultCondition('hasTag'), add: 10 })
                if (t === 'formula') set(i, { type: 'formula', formula: '0' })
              }}
            />
            <Txt value={m.label} placeholder="label (optional)" onChange={(label) => set(i, { ...m, label: label || undefined })} />
            <button className="btn small ghost danger" onClick={() => onChange(list.filter((_, k) => k !== i).length ? list.filter((_, k) => k !== i) : undefined)}>
              ✕
            </button>
          </div>
          {m.type === 'perStatPoint' && (
            <>
              <div className="inline">
                <Num value={m.perPoint} onChange={(perPoint) => set(i, { ...m, perPoint })} />
                <span>{unit} per point of</span>
                <Pick kind="stat" value={m.statId} onChange={(statId) => set(i, { ...m, statId })} />
                <span>above</span>
                <Num value={m.above ?? 0} onChange={(above) => set(i, { ...m, above })} />
              </div>
              <TargetPicker value={m.target} onChange={(target) => set(i, { ...m, target })} inCondition label="Whose" />
              {(m.target === 'actors' || m.target === 'anyInGroup' || m.target === 'allInGroup' || typeof m.target === 'object') && (
                <Sel
                  label="Combine"
                  value={m.aggregate ?? 'max'}
                  options={[
                    { value: 'max', label: 'highest' },
                    { value: 'sum', label: 'add up' },
                    { value: 'avg', label: 'average' },
                    { value: 'min', label: 'lowest' },
                  ]}
                  onChange={(aggregate) => set(i, { ...m, aggregate })}
                />
              )}
            </>
          )}
          {m.type === 'ifCondition' && (
            <>
              <div className="inline">
                <Num value={m.add} onChange={(add) => set(i, { ...m, add })} />
                <span>{unit} if</span>
              </div>
              <ConditionEditor value={m.when} onChange={(when) => set(i, { ...m, when })} />
            </>
          )}
          {m.type === 'formula' && <FormulaInput label="Formula" value={m.formula} onChange={(formula) => set(i, { ...m, formula })} />}
        </div>
      ))}
      <button className="btn small" onClick={() => onChange([...list, { type: 'perStatPoint', target: 'actingCharacter', statId: '', perPoint: 5, above: 3 }])}>
        + modifier
      </button>
    </div>
  )
}

export function ChanceEditor({ value, onChange }: { value: Chance; onChange: (c: Chance) => void }) {
  const formula = typeof value.base === 'object'
  return (
    <div className="chance">
      <div className="inline">
        <span>Base chance</span>
        {formula ? (
          <FormulaInput value={(value.base as { formula: string }).formula} onChange={(f) => onChange({ ...value, base: { type: 'formula', formula: f } })} />
        ) : (
          <>
            <Num ariaLabel="Base chance %" value={value.base as number} min={0} max={100} onChange={(b) => onChange({ ...value, base: b })} />
            <span>%</span>
          </>
        )}
        <button className="btn small ghost" onClick={() => onChange({ ...value, base: formula ? 50 : { type: 'formula', formula: '50' } })}>
          {formula ? 'number' : 'formula'}
        </button>
      </div>
      <ModifierList value={value.modifiers} onChange={(modifiers) => onChange({ ...value, modifiers })} />
      <div className="inline">
        <span>Limits</span>
        <Num value={value.min} min={0} max={100} onChange={(min) => onChange({ ...value, min })} />
        <span>to</span>
        <Num value={value.max} min={0} max={100} onChange={(max) => onChange({ ...value, max })} />
        <span className="hint">(blank = campaign default)</span>
      </div>
    </div>
  )
}
