import { useState } from 'react'
import { newId, type TypedCommand } from '../../schema'
import type { Adventure, BranchRoute, Choice, Outcome, UseItem, UseItemRoute } from '../../schema'
import { Section, TargetSelect, TextField } from '../fields'
import { ConditionField, EffectsField } from '../logic/fields'

type BranchResolution = Extract<Choice['resolution'], { type: 'branch' }>

export function OutcomeEditor({
  adventure,
  title,
  value,
  onChange,
  allowReturn,
  bindings = [],
  nodeId,
}: {
  adventure: Adventure
  title: string
  value: Outcome
  onChange: (o: Outcome) => void
  allowReturn: boolean
  bindings?: string[]
  nodeId?: string
}) {
  return (
    <div className="subcard">
      <b>{title}</b>
      <TargetSelect adventure={adventure} value={value.to} onChange={(to) => onChange({ ...value, to })} allowReturn={allowReturn} />
      <TextField label="Text shown" value={value.text ?? ''} onChange={(t) => onChange({ ...value, text: t || undefined })} />
      <EffectsField title="Effects" value={value.effects} onChange={(e) => onChange({ ...value, effects: e })} ctx={{ adventure, inEncounter: allowReturn, bindings }} nodeId={nodeId} />
    </div>
  )
}

/** "Depends on…": rows of "if … → scene", checked top to bottom, then "otherwise". */
export function BranchRoutes({
  adventure,
  value,
  onChange,
  allowReturn,
  bindings = [],
  nodeId,
}: {
  adventure: Adventure
  value: BranchResolution
  onChange: (v: BranchResolution) => void
  allowReturn: boolean
  bindings?: string[]
  nodeId?: string
}) {
  const ctx = { adventure, inEncounter: allowReturn, bindings }
  const setRoute = (i: number, p: Partial<BranchRoute>) => onChange({ ...value, routes: value.routes.map((x, k) => (k === i ? { ...x, ...p } : x)) })
  const move = (i: number, d: -1 | 1) => {
    const rs = [...value.routes]
    ;[rs[i], rs[i + d]] = [rs[i + d], rs[i]]
    onChange({ ...value, routes: rs })
  }
  return (
    <div className="branch-routes">
      <p className="hint">Checked top to bottom: the first one that's true decides where the choice goes. Each row is its own arrow on the map.</p>
      {value.routes.map((o, i) => (
        <div className="subcard" key={i} aria-label={`Route ${i + 1}`}>
          <div className="inline" style={{ justifyContent: 'space-between' }}>
            <b>{i === 0 ? 'If' : 'Else if'}</b>
            <span className="inline">
              <button className="btn small ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">
                ↑
              </button>
              <button className="btn small ghost" disabled={i === value.routes.length - 1} onClick={() => move(i, 1)} aria-label="Move down">
                ↓
              </button>
              <button className="btn small ghost danger" disabled={value.routes.length <= 1} onClick={() => onChange({ ...value, routes: value.routes.filter((_, k) => k !== i) })}>
                Remove
              </button>
            </span>
          </div>
          <ConditionField
            title="When"
            value={o.when.type === 'always' ? undefined : o.when}
            onChange={(when) => setRoute(i, { when: when ?? { type: 'always' } })}
            ctx={ctx}
            addLabel="+ Set the condition"
            open
          />
          <TargetSelect adventure={adventure} value={o.to} onChange={(to) => setRoute(i, { to })} allowReturn={allowReturn} />
          <TextField label="Map label (optional)" value={o.label ?? ''} onChange={(v) => setRoute(i, { label: v || undefined })} />
          <TextField label="Text shown" value={o.text ?? ''} onChange={(t) => setRoute(i, { text: t || undefined })} />
          <EffectsField title="Effects" value={o.effects} onChange={(e) => setRoute(i, { effects: e })} ctx={ctx} nodeId={nodeId} />
        </div>
      ))}
      <button className="btn small" onClick={() => onChange({ ...value, routes: [...value.routes, { when: { type: 'always' }, to: value.otherwise.to }] })}>
        + Else if
      </button>
      <OutcomeEditor
        adventure={adventure}
        title="Otherwise"
        value={value.otherwise}
        onChange={(o: Outcome) => onChange({ ...value, otherwise: o })}
        allowReturn={allowReturn}
        bindings={bindings}
        nodeId={nodeId}
      />
    </div>
  )
}

/** Trigger phrases, comma-separated. Keeps what you type (trailing commas included) and saves the parsed list. */
export function KeywordsField({ value, onChange }: { value: string[] | undefined; onChange: (v: string[] | undefined) => void }) {
  const [draft, setDraft] = useState((value ?? []).join(', '))
  const parse = (v: string) => {
    const list = v
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean)
    return list.length ? list : undefined
  }
  const phrases = parse(draft) ?? []
  return (
    <div className="keywords-field">
      <TextField
        label="Trigger words (separate phrases with commas)"
        value={draft}
        placeholder="e.g. play piano, piano, keys"
        onChange={(v) => {
          setDraft(v)
          onChange(parse(v))
        }}
      />
      {phrases.length > 0 && (
        <div className="keyword-chips" aria-label="Trigger phrases">
          {phrases.map((p) => (
            <span key={p} className="chip">
              {p}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

/** Typed command groups: each has its own words, an optional condition, and its own result. */
export function TypedCommands({
  adventure,
  value,
  onChange,
  allowReturn,
  bindings = [],
  nodeId,
}: {
  adventure: Adventure
  value: TypedCommand[] | undefined
  onChange: (v: TypedCommand[] | undefined) => void
  allowReturn: boolean
  bindings?: string[]
  nodeId?: string
}) {
  const list = value ?? []
  const ctx = { adventure, inEncounter: allowReturn, bindings }
  const setAt = (i: number, p: Partial<TypedCommand>) => onChange(list.map((x, k) => (k === i ? { ...x, ...p } : x)))
  return (
    <Section title="Typed commands" collapsible defaultOpen={list.length > 0} badge={list.length ? String(list.length) : undefined}>
      <p className="hint">Different words do different things, e.g. “play piano” plays a tune, “look under piano” finds a key. Each one replaces this choice’s result when typed.</p>
      {list.map((c, i) => (
        <div className="subcard" key={c.id} aria-label={`Typed command ${i + 1}`}>
          <div className="inline" style={{ justifyContent: 'space-between' }}>
            <b>{c.keywords[0] ? `“${c.keywords[0]}”` : `Command ${i + 1}`}</b>
            <button className="btn small ghost danger" onClick={() => onChange(list.length > 1 ? list.filter((_, k) => k !== i) : undefined)}>
              Remove
            </button>
          </div>
          <KeywordsField value={c.keywords} onChange={(kw) => setAt(i, { keywords: kw ?? [] })} />
          <ConditionField title="Only works if" value={c.when} onChange={(when) => setAt(i, { when })} ctx={ctx} addLabel="+ Only works if…" />
          <TargetSelect adventure={adventure} value={c.to} onChange={(to) => setAt(i, { to })} allowReturn={allowReturn} />
          <TextField
            label={c.to === '$stay' ? 'Description (pops up, then Back)' : 'Text shown'}
            value={c.text ?? ''}
            onChange={(t) => setAt(i, { text: t || undefined })}
            multiline
            placeholder="What happens when they type it"
          />
          <EffectsField title="Effects" value={c.effects} onChange={(e) => setAt(i, { effects: e })} ctx={ctx} nodeId={nodeId} />
        </div>
      ))}
      <button className="btn small" onClick={() => onChange([...list, { id: newId(), keywords: [], to: '$stay' }])}>
        + Typed command
      </button>
    </Section>
  )
}

/** "Use an item": players pick something they carry. Each row: which item (or any item with a tag) → what happens. */
export function UseItemRows({
  adventure,
  value,
  onChange,
  allowReturn,
  bindings = [],
  nodeId,
}: {
  adventure: Adventure
  value: UseItem
  onChange: (v: UseItem) => void
  allowReturn: boolean
  bindings?: string[]
  nodeId?: string
}) {
  const ctx = { adventure, inEncounter: allowReturn, bindings }
  const setRow = (i: number, p: Partial<UseItemRoute>) => onChange({ ...value, routes: value.routes.map((x, k) => (k === i ? { ...x, ...p } : x)) })
  const itemTags = adventure.tags.filter((t) => t.scopes.includes('item'))
  return (
    <div className="use-item-rows">
      <p className="hint">Players pick anything they carry. Only the items below do something; anything else gets the last result.</p>
      {value.routes.map((row, i) => (
        <div className="subcard" key={i} aria-label={`Item ${i + 1}`}>
          <div className="inline" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <label className="inline">
              <span>{i === 0 ? 'Using' : 'Or using'}</span>
              <select
                aria-label="Item"
                value={row.itemTag ? `tag:${row.itemTag}` : (row.itemIds?.[0] ?? '')}
                onChange={(e) => {
                  const v = e.target.value
                  setRow(i, v.startsWith('tag:') ? { itemTag: v.slice(4), itemIds: undefined } : { itemIds: v ? [v] : [], itemTag: undefined })
                }}
              >
                <option value="">(pick an item)</option>
                {adventure.items.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.name}
                  </option>
                ))}
                {itemTags.map((t) => (
                  <option key={t.id} value={`tag:${t.id}`}>
                    any item tagged {t.name}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn small ghost danger" disabled={value.routes.length <= 1} onClick={() => onChange({ ...value, routes: value.routes.filter((_, k) => k !== i) })}>
              Remove
            </button>
          </div>
          <TargetSelect adventure={adventure} value={row.to} onChange={(to) => setRow(i, { to })} allowReturn={allowReturn} />
          <TextField label={row.to === '$stay' ? 'What happens (pops up)' : 'Text shown'} value={row.text ?? ''} onChange={(t) => setRow(i, { text: t || undefined })} multiline />
          <label className="inline">
            <input type="checkbox" checked={!!row.consume} onChange={(e) => setRow(i, { consume: e.target.checked || undefined })} />
            <span>Used up</span>
          </label>
          <EffectsField title="Effects" value={row.effects} onChange={(e) => setRow(i, { effects: e })} ctx={ctx} nodeId={nodeId} />
        </div>
      ))}
      <button className="btn small" onClick={() => onChange({ ...value, routes: [...value.routes, { itemIds: [], to: '$stay' }] })}>
        + Another item
      </button>
      <OutcomeEditor
        adventure={adventure}
        title="Anything else"
        value={value.otherwise ?? { to: '$stay', text: 'Nothing happens.' }}
        onChange={(o: Outcome) => onChange({ ...value, otherwise: o })}
        allowReturn={allowReturn}
        bindings={bindings}
        nodeId={nodeId}
      />
    </div>
  )
}
