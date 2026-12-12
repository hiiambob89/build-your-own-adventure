import type { Adventure, Choice, Effect, StoryNode, WeightedOutcome } from '../../schema'
import { CheckField, NumberField, Section, SelectField, TargetSelect, TextField } from '../fields'
import { ChanceField, ConditionField, EffectsField, ModifiersField } from '../logic/fields'
import { BranchRoutes, KeywordsField, OutcomeEditor, TypedCommands, UseItemRows } from './OutcomeEditors'
import { findNodeAnywhere, useEditor } from '../store'
import { poolOfNode } from '../util'
import { describeCondition } from '../../engine'
import { namesFor } from '../logic/common'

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

export function ChoicePanel({ adventure, node, choice }: { adventure: Adventure; node: StoryNode; choice: Choice }) {
  const { updateChoice, deleteChoice, select } = useEditor()
  const set = (patch: Partial<Choice>, key?: string) => updateChoice(node.id, choice.id, patch, key)
  const r = choice.resolution
  const allowReturn = !!poolOfNode(adventure, node.id)
  const takenBy = typeof choice.takenBy === 'object' ? 'range' : (choice.takenBy ?? 'one')
  const ctx = { adventure, inEncounter: allowReturn }
  const bindings = boundNames(choice.effects)
  const oProps = { adventure, allowReturn, bindings, nodeId: node.id }
  const changeType = (t: Choice['resolution']['type']) => {
    if (t === r.type) return
    const to = r.type === 'goto' ? r.to : r.type === 'check' ? r.success.to : r.type === 'branch' ? r.otherwise.to : r.outcomes[0].to
    if (t === 'branch') set({ resolution: { type: 'branch', routes: [{ when: { type: 'always' }, to }], otherwise: { to } } })
    if (t === 'goto') set({ resolution: { type: 'goto', to } })
    if (t === 'check') set({ resolution: { type: 'check', chance: { base: 50 }, success: { to }, failure: { to } } })
    if (t === 'weighted')
      set({
        resolution: {
          type: 'weighted',
          outcomes: [
            { to, weight: 50 },
            { to, weight: 50 },
          ],
        },
      })
  }
  const customized = !!(choice.kind || choice.once || choice.fromBeat !== undefined || choice.takenBy || choice.ghostAllowed || choice.showOdds)
  const gated = !!(choice.visibleIf || choice.enabledIf || choice.actorFilter)

  return (
    <div>
      <h2>Choice</h2>
      <div className="inline">
        <button className="btn small ghost" onClick={() => select({ kind: 'node', id: node.id })}>
          ← {node.title}
        </button>
      </div>
      <TextField label="Label" value={choice.label} onChange={(v) => set({ label: v })} />
      <p className="choice-summary">{summarizeChoice(adventure, choice)}</p>

      <div className="segmented" role="radiogroup" aria-label="Result">
        {(
          [
            ['goto', '➜ Go to a scene'],
            ['check', '🎲 Roll a check'],
            ['weighted', '🔀 Random outcome'],
            ['branch', '⑂ Depends on…'],
          ] as const
        ).map(([t, label]) => (
          <button
            key={t}
            role="radio"
            aria-checked={!choice.useItem && r.type === t}
            className={!choice.useItem && r.type === t ? 'on' : ''}
            onClick={() => (choice.useItem ? (set({ useItem: undefined }), changeType(t)) : changeType(t))}
          >
            {label}
          </button>
        ))}
        <button
          role="radio"
          aria-checked={!!choice.useItem}
          className={choice.useItem ? 'on' : ''}
          onClick={() =>
            !choice.useItem && set({ useItem: { routes: [{ itemIds: adventure.items[0] ? [adventure.items[0].id] : [], to: '$stay' }], otherwise: { to: '$stay', text: 'Nothing happens.' } } })
          }
        >
          🎒 Use an item
        </button>
      </div>
      {choice.useItem && <UseItemRows {...oProps} value={choice.useItem} onChange={(useItem) => set({ useItem })} />}
      {!choice.useItem && r.type === 'goto' && (
        <>
          <TargetSelect adventure={adventure} value={r.to} onChange={(to) => set({ resolution: { ...r, to } })} allowReturn={allowReturn} />
          <TextField
            label={r.to === '$stay' ? 'Description (pops up, then Back)' : 'Text shown'}
            value={r.text ?? ''}
            onChange={(t) => set({ resolution: { ...r, text: t || undefined } }, 'gotoText')}
            multiline={r.to === '$stay'}
            placeholder={r.to === '$stay' ? 'What they see when they look closer. They stay in this scene.' : 'Optional: a line shown when they take it'}
          />
          {!r.to.startsWith('$') && (
            <>
              <CheckField
                label="Once they've been there, show where it leads"
                value={choice.revealDestination}
                onChange={(v) => set({ revealDestination: v || undefined })}
                hint="Adds “→ scene name” under the choice after the party has visited it. Good for paths that shouldn't give away where they go."
              />
              <TextField
                label="Label once they've been there (optional)"
                value={choice.visitedLabel ?? ''}
                placeholder="e.g. The path back to the altar"
                onChange={(v) => set({ visitedLabel: v || undefined }, 'visitedLabel')}
              />
            </>
          )}
        </>
      )}
      {!choice.useItem && r.type === 'check' && (
        <>
          <ChanceField title="Odds" value={r.chance} onChange={(chance) => set({ resolution: { ...r, chance } })} ctx={ctx} />
          <OutcomeEditor {...oProps} title="✓ Success" value={r.success} onChange={(o) => set({ resolution: { ...r, success: o } })} />
          <OutcomeEditor {...oProps} title="✗ Failure" value={r.failure} onChange={(o) => set({ resolution: { ...r, failure: o } })} />
        </>
      )}
      {!choice.useItem && r.type === 'branch' && <BranchRoutes {...oProps} value={r} onChange={(v) => set({ resolution: v })} />}
      {!choice.useItem && r.type === 'weighted' && (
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

      <Section title="Who and how" collapsible defaultOpen={customized} badge={customized ? 'set' : undefined}>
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

      <Section
        title="Requirements"
        collapsible
        defaultOpen={gated}
        badge={[choice.visibleIf && 'visible if', choice.enabledIf && 'locked unless', choice.actorFilter && 'who'].filter(Boolean).join(' · ') || undefined}
      >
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
              <OutcomeEditor
                {...oProps}
                bindings={[]}
                title="When they try and fail"
                value={choice.gateFailOutcome ?? { to: '$stay', text: "That didn't work." }}
                onChange={(o) => set({ gateFailOutcome: o })}
              />
            )}
          </>
        )}
        <ConditionField title="Who may do it" value={choice.actorFilter} onChange={(v) => set({ actorFilter: v })} ctx={{ ...ctx, hasSelf: true }} addLabel="+ Only characters who… (use “self”)" />
      </Section>

      <Section
        title="Secret / typed"
        collapsible
        defaultOpen={!!(choice.secret || choice.keywords?.length)}
        badge={choice.secret ? 'secret' : choice.keywords?.length ? `${choice.keywords.length} trigger word${choice.keywords.length === 1 ? '' : 's'}` : undefined}
      >
        <CheckField label="Secret: players don't see it (the DM does)" value={!!choice.secret} onChange={(on) => set({ secret: on || undefined, staysFound: on ? choice.staysFound : undefined })} />
        <KeywordsField key={choice.id} value={choice.keywords} onChange={(keywords) => set({ keywords }, 'keywords')} />
        {choice.secret && <CheckField label="Once found, it shows like a normal choice" value={!!choice.staysFound} onChange={(on) => set({ staysFound: on || undefined })} />}
        <p className="hint">
          Players type into “Try something…” (it appears when an adventure has trigger words). A phrase matches when all its words are in what they typed, so “piano” catches “play the piano”. Look /
          inspect / examine / check / search count as the same word, and “the”, “a”, “at” are ignored. Without trigger words a secret can only be reached by the DM.
        </p>
        <p className="hint">
          Typing takes this choice like clicking it, so its logic applies: <b>Requirements</b> decide when typing works (otherwise “nothing happens”), <b>Effects</b> run, and a <b>⑂ Depends on…</b>{' '}
          result sends them different places by condition. Different words, different results? Add typed commands below.
        </p>
        <TypedCommands {...oProps} value={choice.commands} onChange={(commands) => set({ commands })} />
      </Section>

      <Section title="Logic">
        <EffectsField title="Effects (before the result)" value={choice.effects} onChange={(v) => set({ effects: v })} ctx={ctx} nodeId={node.id} defaultOpen />
        <EffectsField
          title="After the result (before arriving)"
          value={choice.afterEffects}
          onChange={(v) => set({ afterEffects: v })}
          ctx={{ ...ctx, bindings }}
          nodeId={node.id}
          defaultOpen={!!choice.afterEffects?.length}
        />
        <p className="hint">Runs once the result has decided where they go, whichever way it went, so it doesn't change this pick (e.g. flip a tag so next time goes the other way).</p>
        {adventure.pools.length > 0 && (
          <>
            <SelectField
              label="Random encounter"
              value={choice.encounterRoll?.poolId ?? ''}
              options={[{ value: '', label: '(none)' }, ...adventure.pools.map((p) => ({ value: p.id, label: p.name }))]}
              onChange={(v) => set({ encounterRoll: v ? { poolId: v, chance: choice.encounterRoll?.chance ?? { base: 30 } } : undefined })}
            />
            {choice.encounterRoll && (
              <ChanceField title="Encounter chance" value={choice.encounterRoll.chance} onChange={(chance) => set({ encounterRoll: { ...choice.encounterRoll!, chance } })} ctx={ctx} />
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

const destName = (a: Adventure, to: string) => (to === '$stay' ? 'stay here' : to === '$return' ? 'back where they came from' : (findNodeAnywhere(a, to)?.title ?? '(missing scene)'))
/** One plain sentence for the top of the panel: what taking this choice does. */
function summarizeChoice(a: Adventure, c: Choice): string {
  const r = c.resolution
  const gate = c.enabledIf ? ' Locked unless its requirement is met.' : ''
  const once = (c.once ? ' Can be taken once.' : '') + (c.secret ? ` Secret: ${c.keywords?.length ? `players find it by typing “${c.keywords[0]}”` : 'only the DM can take it'}.` : '')
  const enc = c.encounterRoll ? ` Then ${typeof c.encounterRoll.chance.base === 'number' ? `${c.encounterRoll.chance.base}%` : 'a'} chance of a random encounter.` : ''
  const fx = c.effects?.length ? ` Runs ${c.effects.length} effect${c.effects.length === 1 ? '' : 's'} first.` : ''
  if (c.useItem) {
    const item = (id: string) => a.items.find((i) => i.id === id)?.name ?? '?'
    const rows = c.useItem.routes.map(
      (x: NonNullable<Choice['useItem']>['routes'][number]) =>
        `${x.itemTag ? `any ${a.tags.find((t) => t.id === x.itemTag)?.name ?? '?'}` : (x.itemIds ?? []).map(item).join(' / ') || '(no item)'} → ${destName(a, x.to)}`,
    )
    return `Use an item: ${rows.join('; ')}; anything else → ${destName(a, c.useItem.otherwise?.to ?? '$stay')}.${fx}${gate}${once}${enc}`
  }
  if (r.type === 'goto') return `${r.to === '$stay' ? (r.text ? 'Pops up its description, then they stay here.' : 'Stays here.') : `Goes to ${destName(a, r.to)}.`}${fx}${gate}${once}${enc}`
  if (r.type === 'check') {
    const base = typeof r.chance.base === 'number' ? `${r.chance.base}%` : 'formula'
    return `Rolls ${base}${r.chance.modifiers?.length ? ` (+${r.chance.modifiers.length} modifier${r.chance.modifiers.length === 1 ? '' : 's'})` : ''}: success → ${destName(a, r.success.to)}, failure → ${destName(a, r.failure.to)}.${fx}${gate}${once}${enc}`
  }
  if (r.type === 'branch')
    return `Depends: ${r.routes.map((o) => `${o.label ?? `if ${describeCondition(o.when, namesFor(a))}`} → ${destName(a, o.to)}`).join('; ')}; otherwise → ${destName(a, r.otherwise.to)}.${fx}${gate}${once}${enc}`
  const total = r.outcomes.reduce((n, o) => n + o.weight, 0) || 1
  return `Random: ${r.outcomes.map((o) => `${Math.round((o.weight / total) * 100)}% ${o.label ?? destName(a, o.to)}`).join(', ')}.${fx}${gate}${once}${enc}`
}
