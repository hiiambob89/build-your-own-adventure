/**
 * Drop-in logic fields for the panels: visual editor + JSON toggle + (for effects) "Test this".
 */
import { useState } from 'react'
import { z } from 'zod'
import { testEffects } from '../../engine/sandbox'
import {
  ChanceSchema,
  ConditionSchema,
  EffectSchema,
  ModifierSchema,
  newId,
  TriggerSchema,
  TRIGGER_EVENTS,
  type Adventure,
  type Chance,
  type Condition,
  type Effect,
  type Modifier,
  type Trigger,
} from '../../schema'
import { ChanceEditor, ModifierList } from './AmountChance'
import { LogicContext, Num, Sel, Txt, WithJson, type LogicCtx } from './common'
import { ConditionEditor, defaultCondition } from './ConditionEditor'
import { EffectListEditor } from './EffectListEditor'

const Effects = z.array(EffectSchema)
const Mods = z.array(ModifierSchema)
const Triggers = z.array(TriggerSchema)

type Ctx = Omit<LogicCtx, 'bindings'> & { bindings?: string[] }

function TestButton({ adventure, effects, nodeId }: { adventure: Adventure; effects: Effect[]; nodeId?: string }) {
  const [out, setOut] = useState<string[]>()
  const [seed, setSeed] = useState(1)
  return (
    <div className="test-box">
      <div className="inline">
        <button
          className="btn small"
          disabled={!effects.length}
          onClick={() => {
            try {
              const r = testEffects(adventure, effects, { seed, nodeId })
              setOut(r.log.map((l) => l.message))
            } catch (e) {
              setOut([`Error: ${(e as Error).message}`])
            }
          }}
        >
          ▶ Test this
        </button>
        <span className="hint">seed</span>
        <Num value={seed} onChange={(v) => setSeed(v || 1)} />
        {out && (
          <button className="btn small ghost" onClick={() => setOut(undefined)}>
            clear
          </button>
        )}
      </div>
      {out && (
        <div className="log" style={{ maxHeight: 180 }}>
          {[...out].reverse().map((m, i) => (
            <div key={i}>{m}</div>
          ))}
        </div>
      )}
    </div>
  )
}

export function EffectsField({
  title,
  value,
  onChange,
  ctx,
  nodeId,
  defaultOpen,
}: {
  title: string
  value: Effect[] | undefined
  onChange: (v: Effect[] | undefined) => void
  ctx: Ctx
  nodeId?: string
  defaultOpen?: boolean
}) {
  return (
    <LogicContext.Provider value={{ ...ctx, bindings: ctx.bindings ?? [] }}>
      <WithJson title={`${title}${value?.length ? ` (${value.length})` : ''}`} value={value} schema={Effects} onChange={onChange} defaultOpen={defaultOpen ?? !!value?.length}>
        <EffectListEditor value={value} onChange={onChange} />
        {!!value?.length && <TestButton adventure={ctx.adventure} effects={value} nodeId={nodeId} />}
      </WithJson>
    </LogicContext.Provider>
  )
}

export function ConditionField({
  title,
  value,
  onChange,
  ctx,
  addLabel = '+ Add a requirement',
  open,
}: {
  title: string
  value: Condition | undefined
  onChange: (v: Condition | undefined) => void
  ctx: Ctx
  addLabel?: string
  open?: boolean
}) {
  return (
    <LogicContext.Provider value={{ ...ctx, bindings: ctx.bindings ?? [] }}>
      <WithJson title={title} value={value} schema={ConditionSchema} onChange={onChange} defaultOpen={open ?? !!value}>
        {value ? (
          <>
            <ConditionEditor value={value} onChange={onChange} />
            <button className="btn small ghost danger" onClick={() => onChange(undefined)}>
              Remove
            </button>
          </>
        ) : (
          <button className="btn small" onClick={() => onChange(defaultCondition('hasItem'))}>
            {addLabel}
          </button>
        )}
      </WithJson>
    </LogicContext.Provider>
  )
}

export function ChanceField({ title, value, onChange, ctx }: { title: string; value: Chance; onChange: (c: Chance) => void; ctx: Ctx }) {
  return (
    <LogicContext.Provider value={{ ...ctx, bindings: ctx.bindings ?? [] }}>
      <WithJson title={title} value={value} schema={ChanceSchema} onChange={(c) => c && onChange(c)}>
        <ChanceEditor value={value} onChange={onChange} />
      </WithJson>
    </LogicContext.Provider>
  )
}

export function ModifiersField({ title, value, onChange, ctx, unit }: { title: string; value: Modifier[] | undefined; onChange: (m: Modifier[] | undefined) => void; ctx: Ctx; unit?: string }) {
  return (
    <LogicContext.Provider value={{ ...ctx, bindings: ctx.bindings ?? [] }}>
      <WithJson title={title} value={value} schema={Mods} onChange={onChange} defaultOpen={!!value?.length}>
        <ModifierList value={value} onChange={onChange} unit={unit} />
      </WithJson>
    </LogicContext.Provider>
  )
}

const EVENT_LABELS: Record<(typeof TRIGGER_EVENTS)[number], string> = {
  afterChoice: 'after every choice (a turn)',
  beforeChoice: 'before every choice',
  enterNode: 'when entering a scene',
  leaveNode: 'when leaving a scene',
  encounterStart: 'when an encounter starts',
  encounterEnd: 'when an encounter ends',
  characterDied: 'when someone dies',
  characterRevived: 'when someone is revived',
  gameStart: 'when the adventure starts',
}

export function TriggersField({ title, value, onChange, ctx, open }: { title: string; value: Trigger[] | undefined; onChange: (v: Trigger[] | undefined) => void; ctx: Ctx; open?: boolean }) {
  const list = value ?? []
  const set = (i: number, t: Trigger) => onChange(list.map((x, k) => (k === i ? t : x)))
  const c = { ...ctx, bindings: ctx.bindings ?? [] }
  return (
    <LogicContext.Provider value={c}>
      <WithJson title={`${title}${list.length ? ` (${list.length})` : ''}`} value={value} schema={Triggers} onChange={onChange} defaultOpen={open || !!list.length}>
        {list.map((t, i) => (
          <div key={t.id} className="subcard">
            <div className="inline">
              <Txt value={t.name} onChange={(name) => set(i, { ...t, name })} wide />
              <button className="btn small ghost danger" onClick={() => onChange(list.filter((_, k) => k !== i).length ? list.filter((_, k) => k !== i) : undefined)}>
                ✕
              </button>
            </div>
            <Sel label="When" value={t.on} options={TRIGGER_EVENTS.map((e) => ({ value: e, label: EVENT_LABELS[e] }))} onChange={(on) => set(i, { ...t, on })} />
            <div className="inline">
              <Num label="Every Nth time" value={t.every ?? 1} min={1} onChange={(n) => set(i, { ...t, every: n > 1 ? n : undefined })} />
              <Num label="Max times" value={t.maxFires} min={0} onChange={(n) => set(i, { ...t, maxFires: n || undefined })} />
            </div>
            <ConditionField title="Only if" value={t.when} onChange={(when) => set(i, { ...t, when })} ctx={c} addLabel="+ Only if…" />
            <EffectsField title="Do" value={t.effects} onChange={(effects) => set(i, { ...t, effects: effects ?? [] })} ctx={c} defaultOpen />
          </div>
        ))}
        <button className="btn small" onClick={() => onChange([...list, { id: newId(), name: 'New trigger', on: 'afterChoice', effects: [] }])}>
          + Trigger
        </button>
      </WithJson>
    </LogicContext.Provider>
  )
}
