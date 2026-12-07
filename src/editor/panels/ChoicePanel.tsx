import type { Adventure, Choice, Effect, Outcome, StoryNode, WeightedOutcome } from '../../schema'
import { CheckField, NumberField, Section, SelectField, TargetSelect, TextField } from '../fields'
import { ChanceField, ConditionField, EffectsField, ModifiersField } from '../logic/fields'
import { useEditor } from '../store'
import { poolOfNode } from '../util'

/** Names bound with `as` in a chain (so outcome effects can target them). */
function boundNames(effects: Effect[] | undefined): string[] {
  const out = new Set<string>()
  const walk = (es: Effect[]) => {
    for (const e of es) {
      if (e.as) out.add(e.as)
      if (e.type === 'if') walk([...e.then, ...(e.else ?? [])])
      if (e.type === 'random') e.options.forEach((o) => walk(o.effects))
      if (e.type === 'roll') walk([...e.success, ...(e.failure ?? [])])
    }
  }
  walk(effects ?? [])
  return [...out]
}

function OutcomeEditor({ adventure, title, value, onChange, allowReturn, bindings = [], nodeId }: { adventure: Adventure; title: string; value: Outcome; onChange: (o: Outcome) => void; allowReturn: boolean; bindings?: string[]; nodeId?: string }) {
  return (
    <div className="subcard">
      <b>{title}</b>
      <TargetSelect adventure={adventure} value={value.to} onChange={(to) => onChange({ ...value, to })} allowReturn={allowReturn} />
      <TextField label="Text shown" value={value.text ?? ''} onChange={(t) => onChange({ ...value, text: t || undefined })} />
      <EffectsField title="Effects" value={value.effects} onChange={(e) => onChange({ ...value, effects: e })} ctx={{ adventure, inEncounter: allowReturn, bindings }} nodeId={nodeId} />
    </div>
  )
}

export function ChoicePanel({ adventure, node, choice }: { adventure: Adventure; node: StoryNode; choice: Choice }) {
  const { updateChoice, deleteChoice, select } = useEditor()
  const set = (patch: Partial<Choice>, key?: string) => updateChoice(node.id, choice.id, patch, key)
  const r = choice.resolution
  const allowReturn = !!poolOfNode(adventure, node.id)
  const takenBy = typeof choice.takenBy === 'object' ? 'range' : (choice.takenBy ?? 'one')
  const ctx = { adventure, inEncounter: allowReturn }
  const bindings = boundNames(choice.effects)
  const oProps = { adventure, allowReturn, bindings, nodeId: node.id }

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
          <ChanceField title="Odds" value={r.chance} onChange={(chance) => set({ resolution: { ...r, chance } })} ctx={ctx} />
          <OutcomeEditor {...oProps} title="✓ Success" value={r.success} onChange={(o) => set({ resolution: { ...r, success: o } })} />
          <OutcomeEditor {...oProps} title="✗ Failure" value={r.failure} onChange={(o) => set({ resolution: { ...r, failure: o } })} />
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
                <EffectsField title="Effects" value={o.effects} onChange={(e) => setO({ effects: e })} ctx={{ ...ctx, bindings }} nodeId={node.id} />
                <ModifiersField title="Weight modifiers" value={o.modifiers} onChange={(m) => setO({ modifiers: m })} ctx={ctx} unit="" />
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
        <ConditionField title="Visible only if" value={choice.visibleIf} onChange={(v) => set({ visibleIf: v })} ctx={ctx} addLabel="+ Only show this choice if…" />
        <ConditionField title="Requires (gate)" value={choice.enabledIf} onChange={(v) => set({ enabledIf: v })} ctx={ctx} addLabel="+ Add a requirement" />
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
              <OutcomeEditor {...oProps} bindings={[]} title="When they try and fail" value={choice.gateFailOutcome ?? { to: '$stay', text: "That didn't work." }} onChange={(o) => set({ gateFailOutcome: o })} />
            )}
          </>
        )}
        <ConditionField title="Who may do it" value={choice.actorFilter} onChange={(v) => set({ actorFilter: v })} ctx={{ ...ctx, hasSelf: true }} addLabel="+ Only characters who… (use “self”)" />
      </Section>

      <Section title="Logic">
        <EffectsField title="Effects (before the result)" value={choice.effects} onChange={(v) => set({ effects: v })} ctx={ctx} nodeId={node.id} defaultOpen />
        {adventure.pools.length > 0 && (
          <>
            <SelectField
              label="Random encounter"
              value={choice.encounterRoll?.poolId ?? ''}
              options={[{ value: '', label: '(none)' }, ...adventure.pools.map((p) => ({ value: p.id, label: p.name }))]}
              onChange={(v) => set({ encounterRoll: v ? { poolId: v, chance: choice.encounterRoll?.chance ?? { base: 30 } } : undefined })}
            />
            {choice.encounterRoll && <ChanceField title="Encounter chance" value={choice.encounterRoll.chance} onChange={(chance) => set({ encounterRoll: { ...choice.encounterRoll!, chance } })} ctx={ctx} />}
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
