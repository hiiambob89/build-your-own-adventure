/**
 * Visual condition editor (recursive): AND / OR / NOT groups and every leaf type, in sentence form.
 */
import type { Cmp, Condition } from '../../schema'
import { FormulaInput, LogicContext, Num, Pick, Sel, Txt, useLogic } from './common'
import { TargetPicker } from './TargetPicker'

const OPS: { value: Cmp; label: string }[] = [
  { value: '>=', label: '≥' },
  { value: '>', label: '>' },
  { value: '==', label: '=' },
  { value: '!=', label: '≠' },
  { value: '<=', label: '≤' },
  { value: '<', label: '<' },
]

type CType = Condition['type']
const TYPES: { value: CType; label: string }[] = [
  { value: 'hasItem', label: 'has an item' },
  { value: 'hasTag', label: 'has a tag / skill / status' },
  { value: 'stat', label: 'a stat is…' },
  { value: 'health', label: 'HP is…' },
  { value: 'isClass', label: 'is a class' },
  { value: 'hasMoney', label: 'has money' },
  { value: 'itemTagCount', label: 'number of tagged items…' },
  { value: 'tagValue', label: 'a tag is on / off, or its value is…' },
  { value: 'knowsLore', label: 'the party knows a lore entry' },
  { value: 'loreCount', label: 'lore found is…' },
  { value: 'actorCount', label: 'number of actors is…' },
  { value: 'actorsInclude', label: 'the actors include…' },
  { value: 'all', label: 'ALL of these…' },
  { value: 'any', label: 'ANY of these…' },
  { value: 'not', label: 'NOT…' },
  { value: 'formula', label: 'a formula is true' },
  { value: 'always', label: 'always' },
]

export function defaultCondition(t: CType): Condition {
  switch (t) {
    case 'always':
      return { type: 'always' }
    case 'all':
    case 'any':
      return { type: t, conditions: [] }
    case 'not':
      return { type: 'not', condition: { type: 'always' } }
    case 'hasTag':
      return { type: 'hasTag', target: 'anyInGroup', tagId: '' }
    case 'tagValue':
      return { type: 'tagValue', target: 'game', tagId: '', op: '>=', value: 1 }
    case 'stat':
      return { type: 'stat', target: 'actingCharacter', statId: '', op: '>=', value: 5 }
    case 'hasItem':
      return { type: 'hasItem', target: 'anyInGroup', itemId: '' }
    case 'isClass':
      return { type: 'isClass', target: 'actingCharacter', classId: '' }
    case 'health':
      return { type: 'health', target: 'actingCharacter', op: '<=', value: 50, percent: true }
    case 'hasMoney':
      return { type: 'hasMoney', target: 'anyInGroup', currencyId: '', min: 10 }
    case 'itemTagCount':
      return { type: 'itemTagCount', target: 'anyInGroup', tagId: '', op: '>=', value: 2 }
    case 'loreCount':
      return { type: 'loreCount', op: '>=', value: 3 }
    case 'knowsLore':
      return { type: 'knowsLore', loreId: '' }
    case 'actorCount':
      return { type: 'actorCount', op: '>=', value: 2 }
    case 'actorsInclude':
      return { type: 'actorsInclude' }
    case 'formula':
      return { type: 'formula', formula: 'acting.STR >= 5' }
  }
}

function OpVal({ op, value, onOp, onValue, suffix }: { op: Cmp; value: number; onOp: (o: Cmp) => void; onValue: (v: number) => void; suffix?: string }) {
  return (
    <>
      <Sel value={op} options={OPS} onChange={onOp} />
      <Num value={value} onChange={onValue} />
      {suffix && <span>{suffix}</span>}
    </>
  )
}

/** A tag check: "is on / is off" for any tag (on = has it, or its number isn't 0), plus number comparisons for number tags. */
function TagCompare({ onOff, op, value, onChange }: { onOff: boolean; op: Cmp; value: number; onChange: (op: Cmp, value: number) => void }) {
  const mode = op === '==' && value === 0 ? 'off' : (op === '!=' && value === 0) || (onOff && ((op === '==' && value === 1) || (op === '>=' && value === 1) || op === '>')) ? 'on' : op
  const isOnOff = mode === 'on' || mode === 'off'
  return (
    <>
      <select
        aria-label="Compare"
        value={onOff && !isOnOff ? 'on' : mode}
        onChange={(e) => {
          const m = e.target.value
          if (m === 'on') onChange('!=', 0)
          else if (m === 'off') onChange('==', 0)
          else onChange(m as Cmp, isOnOff ? 1 : value)
        }}
      >
        <option value="on">is on</option>
        <option value="off">is off</option>
        {!onOff &&
          OPS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
      </select>
      {!onOff && !isOnOff && <Num value={value} onChange={(v) => onChange(op, v)} />}
    </>
  )
}

export function ConditionEditor({ value, onChange, selfHint }: { value: Condition; onChange: (c: Condition) => void; selfHint?: boolean }) {
  const ctx = useLogic()
  const inner = selfHint ? { ...ctx, hasSelf: true } : ctx
  const isOnOffTag = (id: string) => {
    const t = ctx.adventure.tags.find((x) => x.id === id)
    return !!t && !t.hasValue
  }
  const c = value
  const tgt =
    'target' in c ? (
      <TargetPicker value={c.target} onChange={(target) => onChange({ ...c, target } as Condition)} holders={c.type === 'hasTag' || c.type === 'tagValue'} inCondition label="Who" />
    ) : null
  return (
    <LogicContext.Provider value={inner}>
      <div className="cond">
        <Sel value={c.type} options={TYPES} onChange={(t) => t !== c.type && onChange(defaultCondition(t))} label="Check" />
        {tgt}
        {c.type === 'hasItem' && (
          <div className="inline">
            <Pick kind="item" value={c.itemId} onChange={(itemId) => onChange({ ...c, itemId })} />
            <span>at least</span>
            <Num value={c.minQty ?? 1} min={1} onChange={(n) => onChange({ ...c, minQty: n > 1 ? n : undefined })} />
          </div>
        )}
        {c.type === 'hasTag' && (
          <div className="inline">
            <Pick kind="tag" value={c.tagId} onChange={(tagId) => onChange({ ...c, tagId })} />
            <span>min value</span>
            <Num value={c.minValue} onChange={(n) => onChange({ ...c, minValue: n || undefined })} />
          </div>
        )}
        {c.type === 'tagValue' && (
          <div className="inline">
            <Pick kind="tag" value={c.tagId} onChange={(tagId) => onChange({ ...c, tagId })} />
            <TagCompare onOff={isOnOffTag(c.tagId)} op={c.op} value={c.value} onChange={(op, v) => onChange({ ...c, op, value: v })} />
          </div>
        )}
        {c.type === 'stat' && (
          <div className="inline">
            <Pick kind="stat" value={c.statId} onChange={(statId) => onChange({ ...c, statId })} />
            <OpVal op={c.op} value={c.value} onOp={(op) => onChange({ ...c, op })} onValue={(v) => onChange({ ...c, value: v })} />
          </div>
        )}
        {c.type === 'health' && (
          <div className="inline">
            <OpVal op={c.op} value={c.value} onOp={(op) => onChange({ ...c, op })} onValue={(v) => onChange({ ...c, value: v })} />
            <Sel
              value={c.percent ? 'pct' : 'hp'}
              options={[
                { value: 'pct', label: '% of max' },
                { value: 'hp', label: 'HP' },
              ]}
              onChange={(m) => onChange({ ...c, percent: m === 'pct' || undefined })}
            />
          </div>
        )}
        {c.type === 'isClass' && <Pick kind="class" value={c.classId} onChange={(classId) => onChange({ ...c, classId })} />}
        {c.type === 'hasMoney' && (
          <div className="inline">
            <span>at least</span>
            <Num value={c.min} min={0} onChange={(min) => onChange({ ...c, min })} />
            <Pick kind="currency" value={c.currencyId} onChange={(currencyId) => onChange({ ...c, currencyId })} />
          </div>
        )}
        {c.type === 'itemTagCount' && (
          <div className="inline">
            <span>items tagged</span>
            <Pick kind="tag" value={c.tagId} onChange={(tagId) => onChange({ ...c, tagId })} filter={(t) => (t as { scopes?: string[] }).scopes?.includes('item') ?? true} />
            <OpVal op={c.op} value={c.value} onOp={(op) => onChange({ ...c, op })} onValue={(v) => onChange({ ...c, value: v })} />
            <Sel
              value={c.mode ?? 'sum'}
              options={[
                { value: 'sum', label: 'combined' },
                { value: 'each', label: 'each' },
              ]}
              onChange={(m) => onChange({ ...c, mode: m === 'each' ? 'each' : undefined })}
            />
          </div>
        )}
        {c.type === 'knowsLore' && <Pick kind="lore" value={c.loreId} onChange={(loreId) => onChange({ ...c, loreId })} />}
        {c.type === 'loreCount' && (
          <div className="inline">
            <Txt value={c.category} placeholder="any category" onChange={(v) => onChange({ ...c, category: v || undefined })} />
            <OpVal op={c.op} value={c.value} onOp={(op) => onChange({ ...c, op })} onValue={(v) => onChange({ ...c, value: v })} />
          </div>
        )}
        {c.type === 'actorCount' && (
          <div className="inline">
            <OpVal op={c.op} value={c.value} onOp={(op) => onChange({ ...c, op })} onValue={(v) => onChange({ ...c, value: v })} />
          </div>
        )}
        {c.type === 'actorsInclude' && (
          <div className="inline">
            <Pick kind="character" value={c.characterId} allowEmpty="any character" onChange={(v) => onChange({ ...c, characterId: v || undefined })} />
            <Pick kind="class" value={c.classId} allowEmpty="any class" onChange={(v) => onChange({ ...c, classId: v || undefined })} />
            <Pick kind="tag" value={c.tagId} allowEmpty="any tag" onChange={(v) => onChange({ ...c, tagId: v || undefined })} />
          </div>
        )}
        {c.type === 'formula' && <FormulaInput value={c.formula} onChange={(formula) => onChange({ ...c, formula })} label="Formula" />}
        {c.type !== 'all' && c.type !== 'any' && c.type !== 'always' && (
          <div className="inline cond-combine">
            <button className="btn small ghost" title="Also require another check" onClick={() => onChange({ type: 'all', conditions: [c, defaultCondition('hasItem')] })}>
              + and…
            </button>
            <button className="btn small ghost" title="Or let another check pass instead" onClick={() => onChange({ type: 'any', conditions: [c, defaultCondition('hasItem')] })}>
              + or…
            </button>
            {c.type === 'not' ? (
              <button className="btn small ghost" title="Remove the NOT" onClick={() => onChange(c.condition)}>
                remove NOT
              </button>
            ) : (
              <button className="btn small ghost" title="Pass when this is false" onClick={() => onChange({ type: 'not', condition: c })}>
                NOT
              </button>
            )}
          </div>
        )}
        {c.type === 'not' && (
          <div className="indent">
            <ConditionEditor value={c.condition} onChange={(condition) => onChange({ ...c, condition })} />
          </div>
        )}
        {(c.type === 'all' || c.type === 'any') && (
          <div className="indent">
            <div className="inline cond-group-head">
              <span>Pass when</span>
              <Sel
                value={c.type}
                options={[
                  { value: 'all', label: 'ALL are true' },
                  { value: 'any', label: 'ANY is true' },
                ]}
                onChange={(t) => onChange({ type: t, conditions: c.conditions })}
              />
              {c.conditions.length === 1 && (
                <button className="btn small ghost" title="Remove the group, keep the one check" onClick={() => onChange(c.conditions[0])}>
                  Ungroup
                </button>
              )}
            </div>
            {c.conditions.map((sub, i) => (
              <div key={i} className="subcond">
                <div className="inline" style={{ justifyContent: 'space-between' }}>
                  <span>{i === 0 ? 'if' : c.type === 'all' ? 'and' : 'or'}</span>
                  <button className="btn small ghost danger" onClick={() => onChange({ ...c, conditions: c.conditions.filter((_, k) => k !== i) })}>
                    ✕
                  </button>
                </div>
                <ConditionEditor value={sub} onChange={(n) => onChange({ ...c, conditions: c.conditions.map((x, k) => (k === i ? n : x)) })} />
              </div>
            ))}
            <div className="inline">
              <button className="btn small" onClick={() => onChange({ ...c, conditions: [...c.conditions, defaultCondition('hasItem')] })}>
                + check
              </button>
              <button
                className="btn small ghost"
                title="A group inside this group, e.g. A and (B or C)"
                onClick={() => onChange({ ...c, conditions: [...c.conditions, { type: c.type === 'all' ? 'any' : 'all', conditions: [defaultCondition('hasItem')] }] })}
              >
                + group ({c.type === 'all' ? 'any of' : 'all of'})
              </button>
            </div>
          </div>
        )}
      </div>
    </LogicContext.Provider>
  )
}
