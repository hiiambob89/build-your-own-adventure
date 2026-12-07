/**
 * "Who or what": every Target form in plain words.
 */
import type { CharacterPool, Range, SelectBy, SelectPick, Target } from '../../schema'
import { Num, Pick, Sel, Txt, useLogic } from './common'
import { ConditionEditor } from './ConditionEditor'

type Mode =
  | 'actingCharacter'
  | 'actors'
  | 'initiator'
  | 'initiators'
  | 'self'
  | 'effectSource'
  | 'anyInGroup'
  | 'allInGroup'
  | 'bestInGroup'
  | 'game'
  | 'currentNode'
  | 'character'
  | 'ref'
  | 'select'
  | 'choose'
  | 'node'
  | 'pool'
  | 'encounterEntry'

const LABELS: Record<Mode, string> = {
  actingCharacter: 'the acting character',
  actors: 'everyone who took the choice',
  initiator: 'whoever started the encounter',
  initiators: 'everyone who started the encounter',
  self: 'self (the owner / the one being checked)',
  effectSource: 'the source of the effect',
  anyInGroup: 'anyone in the group',
  allInGroup: 'everyone in the group',
  bestInGroup: 'the best in the group (by the stat)',
  game: 'the world',
  currentNode: 'this scene',
  character: 'a specific character…',
  ref: 'someone remembered earlier…',
  select: 'pick automatically (random, lowest HP, first to die…)',
  choose: 'let the player or DM choose…',
  node: 'a specific scene…',
  pool: 'an encounter pool…',
  encounterEntry: 'an encounter…',
}

const PICKS: { value: SelectPick; label: string }[] = [
  { value: 'random', label: 'random' },
  { value: 'all', label: 'all' },
  { value: 'first', label: 'first (party order)' },
  { value: 'best', label: 'highest' },
  { value: 'worst', label: 'lowest' },
  { value: 'firstDied', label: 'first to die' },
  { value: 'lastDied', label: 'last to die' },
  { value: 'firstJoined', label: 'first to join' },
  { value: 'lastActed', label: 'last to act' },
]
const FROM: { value: CharacterPool; label: string }[] = [
  { value: 'group', label: 'the group' },
  { value: 'party', label: 'the whole party' },
  { value: 'encounter', label: 'the encounter' },
]

function modeOf(t: Target): Mode {
  return typeof t === 'string' ? t : t.type
}

export interface TargetPickerProps {
  value: Target
  onChange: (t: Target) => void
  /** allow world/scene/pool holders (tag effects) */
  holders?: boolean
  /** inside a condition: hide "choose" (not allowed there) */
  inCondition?: boolean
  label?: string
}

export function TargetPicker({ value, onChange, holders, inCondition, label = 'Who' }: TargetPickerProps) {
  const { bindings, hasSelf, adventure } = useLogic()
  const mode = modeOf(value)
  const modes: Mode[] = [
    'actingCharacter',
    'anyInGroup',
    'allInGroup',
    'bestInGroup',
    'actors',
    'initiator',
    'initiators',
    ...(hasSelf || mode === 'self' ? (['self', 'effectSource'] as Mode[]) : []),
    'select',
    ...(inCondition ? [] : (['choose'] as Mode[])),
    ...(adventure.characters.length ? (['character'] as Mode[]) : []),
    ...(bindings.length || mode === 'ref' ? (['ref'] as Mode[]) : []),
    ...(holders ? (['game', 'currentNode', 'node', 'pool', 'encounterEntry'] as Mode[]) : []),
  ]
  if (!modes.includes(mode)) modes.push(mode)
  const setMode = (m: Mode) => {
    switch (m) {
      case 'character':
        return onChange({ type: 'character', characterId: adventure.characters[0]?.id ?? '' })
      case 'ref':
        return onChange({ type: 'ref', name: bindings[0] ?? '' })
      case 'select':
        return onChange({ type: 'select', pick: 'random', from: 'group' })
      case 'choose':
        return onChange({ type: 'choose', by: 'dmOrPlayer', from: 'group', prompt: 'Who?' })
      case 'node':
        return onChange({ type: 'node', nodeId: adventure.nodes[0]?.id ?? '' })
      case 'pool':
        return onChange({ type: 'pool', poolId: adventure.pools[0]?.id ?? '' })
      case 'encounterEntry':
        return onChange({ type: 'encounterEntry', entryId: adventure.pools[0]?.entries[0]?.id ?? '' })
      default:
        return onChange(m)
    }
  }
  return (
    <div className="target-picker">
      <Sel label={label} value={mode} options={modes.map((m) => ({ value: m, label: LABELS[m] }))} onChange={setMode} />
      {typeof value === 'object' && value.type === 'character' && <Pick kind="character" value={value.characterId} onChange={(id) => onChange({ ...value, characterId: id })} />}
      {typeof value === 'object' && value.type === 'ref' && (
        <Sel value={value.name} options={[...new Set([...bindings, value.name])].map((b) => ({ value: b, label: b || '(none yet)' }))} onChange={(name) => onChange({ ...value, name })} />
      )}
      {typeof value === 'object' && value.type === 'node' && <Pick kind="node" value={value.nodeId} onChange={(id) => onChange({ ...value, nodeId: id })} />}
      {typeof value === 'object' && value.type === 'pool' && <Pick kind="pool" value={value.poolId} onChange={(id) => onChange({ ...value, poolId: id })} />}
      {typeof value === 'object' && value.type === 'encounterEntry' && <Pick kind="entry" value={value.entryId} onChange={(id) => onChange({ ...value, entryId: id })} />}
      {typeof value === 'object' && value.type === 'select' && <SelectForm value={value} onChange={onChange} />}
      {typeof value === 'object' && value.type === 'choose' && (
        <div className="indent">
          <Sel
            label="Chosen by"
            value={value.by}
            options={[
              { value: 'dmOrPlayer', label: 'the DM if present, else the player' },
              { value: 'actingPlayer', label: 'the player' },
              { value: 'dm', label: 'the DM' },
            ]}
            onChange={(by) => onChange({ ...value, by })}
          />
          <Sel label="From" value={value.from} options={FROM} onChange={(from) => onChange({ ...value, from })} />
          <Txt label="Question" value={value.prompt} onChange={(prompt) => onChange({ ...value, prompt })} wide />
          <CountEditor value={value.count} onChange={(count) => onChange({ ...value, count })} />
          <label className="inline">
            <input type="checkbox" checked={!!value.includeDead} onChange={(e) => onChange({ ...value, includeDead: e.target.checked || undefined })} />
            <span>include the dead</span>
          </label>
          <FilterEditor value={value.filter} onChange={(filter) => onChange({ ...value, filter })} />
        </div>
      )}
    </div>
  )
}

function SelectForm({ value, onChange }: { value: Extract<Target, { type: 'select' }>; onChange: (t: Target) => void }) {
  const needsBy = value.pick === 'best' || value.pick === 'worst'
  return (
    <div className="indent">
      <div className="inline">
        <Sel value={value.pick} options={PICKS} onChange={(pick) => onChange({ ...value, pick, by: pick === 'best' || pick === 'worst' ? (value.by ?? { type: 'hp' }) : value.by })} />
        <span>from</span>
        <Sel value={value.from} options={FROM} onChange={(from) => onChange({ ...value, from })} />
      </div>
      {needsBy && <ByEditor value={value.by ?? { type: 'hp' }} onChange={(by) => onChange({ ...value, by })} />}
      {value.pick !== 'all' && <CountEditor value={value.count} onChange={(count) => onChange({ ...value, count })} />}
      <label className="inline">
        <input type="checkbox" checked={!!value.includeDead} onChange={(e) => onChange({ ...value, includeDead: e.target.checked || undefined })} />
        <span>include the dead</span>
      </label>
      <FilterEditor value={value.filter} onChange={(filter) => onChange({ ...value, filter })} />
    </div>
  )
}

function ByEditor({ value, onChange }: { value: SelectBy; onChange: (b: SelectBy) => void }) {
  return (
    <div className="inline">
      <span>by</span>
      <Sel
        value={value.type}
        options={[
          { value: 'hp', label: 'HP' },
          { value: 'maxHp', label: 'max HP' },
          { value: 'hpPercent', label: 'HP %' },
          { value: 'stat', label: 'a stat' },
          { value: 'tagValue', label: 'a tag value' },
          { value: 'itemQty', label: 'items held' },
          { value: 'formula', label: 'a formula' },
        ]}
        onChange={(t) => {
          if (t === 'stat') onChange({ type: 'stat', statId: '' })
          else if (t === 'tagValue') onChange({ type: 'tagValue', tagId: '' })
          else if (t === 'itemQty') onChange({ type: 'itemQty', itemId: '' })
          else if (t === 'formula') onChange({ type: 'formula', formula: 'self.hp' })
          else onChange({ type: t } as SelectBy)
        }}
      />
      {value.type === 'stat' && <Pick kind="stat" value={value.statId} onChange={(statId) => onChange({ ...value, statId })} />}
      {value.type === 'tagValue' && <Pick kind="tag" value={value.tagId} onChange={(tagId) => onChange({ ...value, tagId })} />}
      {value.type === 'itemQty' && <Pick kind="item" value={value.itemId} onChange={(itemId) => onChange({ ...value, itemId })} />}
      {value.type === 'formula' && <Txt value={value.formula} onChange={(formula) => onChange({ ...value, formula })} wide />}
    </div>
  )
}

function CountEditor({ value, onChange }: { value: number | Range | undefined; onChange: (v: number | Range | undefined) => void }) {
  const isRange = typeof value === 'object'
  return (
    <div className="inline">
      <span>how many</span>
      {isRange ? (
        <>
          <Num value={value.min} min={1} onChange={(min) => onChange({ ...value, min })} />
          <span>to</span>
          <Num value={value.max} min={1} onChange={(max) => onChange({ ...value, max })} />
        </>
      ) : (
        <Num value={value ?? 1} min={1} onChange={(n) => onChange(n === 1 ? undefined : n)} />
      )}
      <button className="btn small ghost" onClick={() => onChange(isRange ? undefined : { min: 1, max: 2 })}>
        {isRange ? 'fixed' : 'range'}
      </button>
    </div>
  )
}

function FilterEditor({ value, onChange }: { value: Extract<Target, { type: 'select' }>['filter']; onChange: (v: Extract<Target, { type: 'select' }>['filter']) => void }) {
  if (!value)
    return (
      <button className="btn small ghost" onClick={() => onChange({ type: 'hasTag', target: 'self', tagId: '' })}>
        + only those who…
      </button>
    )
  return (
    <div className="indent">
      <div className="inline">
        <span>only those where</span>
        <button className="btn small ghost danger" onClick={() => onChange(undefined)}>
          remove filter
        </button>
      </div>
      <ConditionEditor value={value} onChange={(c) => onChange(c)} selfHint />
    </div>
  )
}
