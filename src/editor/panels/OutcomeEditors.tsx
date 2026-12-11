import type { Adventure, BranchRoute, Choice, Outcome } from '../../schema'
import { TargetSelect, TextField } from '../fields'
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
