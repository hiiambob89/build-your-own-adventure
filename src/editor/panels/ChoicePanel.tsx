import { z } from 'zod'
import { ConditionSchema, EffectSchema, ModifierSchema, type Adventure, type Choice, type Outcome, type StoryNode, type WeightedOutcome } from '../../schema'
import { CheckField, JsonField, NumberField, Section, SelectField, TargetSelect, TextField } from '../fields'
import { useEditor } from '../store'
import { poolOfNode } from '../util'

const Effects = z.array(EffectSchema)
const Mods = z.array(ModifierSchema)
const COND_EXAMPLE = { type: 'hasItem', target: 'anyInGroup', itemId: 'iron-key' }
const EFFECT_EXAMPLE = [{ type: 'giveItem', target: 'actingCharacter', itemId: 'torch', qty: 1 }]
const MOD_EXAMPLE = [{ type: 'perStatPoint', target: 'actingCharacter', statId: 'DEX', perPoint: 5, above: 3 }]

function OutcomeEditor({ adventure, title, value, onChange, allowReturn }: { adventure: Adventure; title: string; value: Outcome; onChange: (o: Outcome) => void; allowReturn: boolean }) {
  return (
    <div className="subcard">
      <b>{title}</b>
      <TargetSelect adventure={adventure} value={value.to} onChange={(to) => onChange({ ...value, to })} allowReturn={allowReturn} />
      <TextField label="Text shown" value={value.text ?? ''} onChange={(t) => onChange({ ...value, text: t || undefined })} />
      <JsonField label="Effects" value={value.effects} schema={Effects} onChange={(e) => onChange({ ...value, effects: e })} example={EFFECT_EXAMPLE} rows={3} />
    </div>
  )
}

export function ChoicePanel({ adventure, node, choice }: { adventure: Adventure; node: StoryNode; choice: Choice }) {
  const { updateChoice, deleteChoice, select } = useEditor()
  const set = (patch: Partial<Choice>, key?: string) => updateChoice(node.id, choice.id, patch, key)
  const r = choice.resolution
  const allowReturn = !!poolOfNode(adventure, node.id)
  const takenBy = typeof choice.takenBy === 'object' ? 'range' : (choice.takenBy ?? 'one')

  return (
    <div>
      <h2>Choice</h2>
      <div className="inline">
        <button className="btn small ghost" onClick={() => select({ kind: 'node', id: node.id })}>
          ← {node.title}
        </button>
      </div>
      <TextField label="Label" value={choice.label} onChange={(v) => set({ label: v })} />

      <SelectField
        label="Result"
        value={r.type}
        options={[
          { value: 'goto', label: 'Go to a scene' },
          { value: 'check', label: 'Roll a check (success / failure)' },
          { value: 'weighted', label: 'Random outcome (weighted)' },
        ]}
        onChange={(t) => {
          if (!t || t === r.type) return
          const to = r.type === 'goto' ? r.to : r.type === 'check' ? r.success.to : r.outcomes[0].to
          if (t === 'goto') set({ resolution: { type: 'goto', to } })
          if (t === 'check') set({ resolution: { type: 'check', chance: { base: 50 }, success: { to }, failure: { to } } })
          if (t === 'weighted') set({ resolution: { type: 'weighted', outcomes: [{ to, weight: 50 }, { to, weight: 50 }] } })
        }}
      />
      {r.type === 'goto' && <TargetSelect adventure={adventure} value={r.to} onChange={(to) => set({ resolution: { type: 'goto', to } })} allowReturn={allowReturn} />}
      {r.type === 'check' && (
        <>
          <NumberField label="Base chance %" value={typeof r.chance.base === 'number' ? r.chance.base : undefined} min={0} max={100} onChange={(v) => set({ resolution: { ...r, chance: { ...r.chance, base: v ?? 0 } } })} />
          <JsonField label="Chance modifiers" value={r.chance.modifiers} schema={Mods} onChange={(m) => set({ resolution: { ...r, chance: { ...r.chance, modifiers: m } } })} example={MOD_EXAMPLE} rows={3} />
          <OutcomeEditor adventure={adventure} title="✓ Success" value={r.success} onChange={(o) => set({ resolution: { ...r, success: o } })} allowReturn={allowReturn} />
          <OutcomeEditor adventure={adventure} title="✗ Failure" value={r.failure} onChange={(o) => set({ resolution: { ...r, failure: o } })} allowReturn={allowReturn} />
        </>
      )}
      {r.type === 'weighted' && (
        <>
          {r.outcomes.map((o, i) => {
            const setO = (p: Partial<WeightedOutcome>) => set({ resolution: { ...r, outcomes: r.outcomes.map((x, k) => (k === i ? { ...x, ...p } : x)) } })
            return (
              <div className="subcard" key={i}>
                <div className="inline" style={{ justifyContent: 'space-between' }}>
                  <b>Outcome {i + 1}</b>
                  <button className="btn small ghost danger" disabled={r.outcomes.length <= 1} onClick={() => set({ resolution: { ...r, outcomes: r.outcomes.filter((_, k) => k !== i) } })}>
                    Remove
                  </button>
                </div>
                <TextField label="Label" value={o.label ?? ''} onChange={(v) => setO({ label: v || undefined })} />
                <NumberField label="Weight" value={o.weight} min={0} onChange={(v) => setO({ weight: v ?? 0 })} />
                <TargetSelect adventure={adventure} value={o.to} onChange={(to) => setO({ to })} allowReturn={allowReturn} />
                <TextField label="Text shown" value={o.text ?? ''} onChange={(v) => setO({ text: v || undefined })} />
                <JsonField label="Effects" value={o.effects} schema={Effects} onChange={(e) => setO({ effects: e })} rows={3} />
                <JsonField label="Weight modifiers" value={o.modifiers} schema={Mods} onChange={(m) => setO({ modifiers: m })} rows={2} />
              </div>
            )
          })}
          <button className="btn small" onClick={() => set({ resolution: { ...r, outcomes: [...r.outcomes, { to: r.outcomes[0]?.to ?? '$stay', weight: 10 }] } })}>
            + Outcome
          </button>
        </>
      )}

      <Section title="Who and how">
        <SelectField
          label="Kind"
          value={choice.kind ?? ''}
          options={[
            { value: '', label: 'Auto (explore if it stays here)' },
            { value: 'action', label: 'Action' },
            { value: 'explore', label: 'Explore (Look around)' },
          ]}
          onChange={(v) => set({ kind: v as Choice['kind'] })}
        />
        <CheckField label="Only once" value={choice.once} onChange={(v) => set({ once: v || undefined })} />
        <NumberField label="Show from beat" value={choice.fromBeat} min={0} placeholder="last" onChange={(v) => set({ fromBeat: v })} />
        <SelectField
          label="Taken by"
          value={takenBy}
          options={[
            { value: 'one', label: 'One character' },
            { value: 'some', label: 'Any number' },
            { value: 'group', label: 'The whole group' },
            { value: 'range', label: 'A range…' },
          ]}
          onChange={(v) => set({ takenBy: v === 'range' ? { min: 2, max: 3 } : v === 'one' ? undefined : (v as 'some' | 'group') })}
        />
        {typeof choice.takenBy === 'object' && (
          <div className="inline">
            <NumberField label="Min" value={choice.takenBy.min} min={1} onChange={(v) => set({ takenBy: { ...(choice.takenBy as { min: number; max: number }), min: v ?? 1 } })} />
            <NumberField label="Max" value={choice.takenBy.max} min={1} onChange={(v) => set({ takenBy: { ...(choice.takenBy as { min: number; max: number }), max: v ?? 1 } })} />
          </div>
        )}
        <CheckField label="Ghosts can do this" value={choice.ghostAllowed} onChange={(v) => set({ ghostAllowed: v || undefined })} />
        <SelectField
          label="Show odds"
          value={choice.showOdds ?? ''}
          options={[
            { value: '', label: 'Campaign default' },
            { value: 'shown', label: 'Shown' },
            { value: 'hidden', label: 'Hidden' },
          ]}
          onChange={(v) => set({ showOdds: v as Choice['showOdds'] })}
        />
      </Section>

      <Section title="Requirements">
        <JsonField label="Visible only if" value={choice.visibleIf} schema={ConditionSchema} onChange={(v) => set({ visibleIf: v })} example={COND_EXAMPLE} rows={3} />
        <JsonField label="Requires (gate)" value={choice.enabledIf} schema={ConditionSchema} onChange={(v) => set({ enabledIf: v })} example={COND_EXAMPLE} rows={3} />
        {choice.enabledIf && (
          <>
            <SelectField
              label="When locked"
              value={choice.gateDisplay ?? ''}
              options={[
                { value: '', label: 'Campaign default' },
                { value: 'showReason', label: 'Show why it’s locked' },
                { value: 'hideReason', label: 'Show as locked, no reason' },
                { value: 'hidden', label: 'Hide the choice' },
                { value: 'tryAndFail', label: 'Let them try and fail' },
              ]}
              onChange={(v) => set({ gateDisplay: v as Choice['gateDisplay'] })}
            />
            <TextField label="Locked text" value={choice.lockedText ?? ''} onChange={(v) => set({ lockedText: v || undefined })} placeholder="Auto from the requirement" />
            {choice.gateDisplay === 'tryAndFail' && (
              <OutcomeEditor adventure={adventure} title="When they try and fail" value={choice.gateFailOutcome ?? { to: '$stay', text: "That didn't work." }} onChange={(o) => set({ gateFailOutcome: o })} allowReturn={allowReturn} />
            )}
          </>
        )}
        <JsonField label="Who may do it (filter on self)" value={choice.actorFilter} schema={ConditionSchema} onChange={(v) => set({ actorFilter: v })} example={{ type: 'hasTag', target: 'self', tagId: 'lockpicking' }} rows={2} />
      </Section>

      <Section title="Logic">
        <JsonField label="Effects (before the result)" value={choice.effects} schema={Effects} onChange={(v) => set({ effects: v })} example={EFFECT_EXAMPLE} rows={5} hint="if / random / roll blocks, targets, formulas: see docs/SPEC.md. The visual wizard comes later." />
        {adventure.pools.length > 0 && (
          <>
            <SelectField
              label="Random encounter"
              value={choice.encounterRoll?.poolId ?? ''}
              options={[{ value: '', label: '(none)' }, ...adventure.pools.map((p) => ({ value: p.id, label: p.name }))]}
              onChange={(v) => set({ encounterRoll: v ? { poolId: v, chance: choice.encounterRoll?.chance ?? { base: 30 } } : undefined })}
            />
            {choice.encounterRoll && (
              <NumberField
                label="Encounter chance %"
                value={typeof choice.encounterRoll.chance.base === 'number' ? choice.encounterRoll.chance.base : undefined}
                min={0}
                max={100}
                onChange={(v) => set({ encounterRoll: { ...choice.encounterRoll!, chance: { ...choice.encounterRoll!.chance, base: v ?? 0 } } })}
              />
            )}
          </>
        )}
      </Section>

      <div className="inline" style={{ marginTop: 16 }}>
        <button className="btn small danger" onClick={() => deleteChoice(node.id, choice.id)}>
          Delete choice
        </button>
      </div>
    </div>
  )
}
