/**
 * Forms for library entries (stats, tags, classes, characters, items, enemies, lore, currencies, shops, scatter),
 * including the visual reaction editor. Every form produces schema-valid values by construction.
 */
import { ImageButton } from '../ImageButton'
import { useState, type ReactNode } from 'react'
import { z } from 'zod'
import {
  ReactionSchema,
  type AbilityDef,
  type Amount,
  TRIGGER_EVENTS,
  newId,
  type Adventure,
  type CharacterDef,
  type ClassDef,
  type CurrencyDef,
  type EffectType,
  type CalcDef,
  type EnemyDef,
  type ItemDef,
  type ItemStack,
  type LoreEntry,
  type Reaction,
  type ScatterRule,
  type ShopDef,
  type StatDef,
  type TagDef,
  type TagInstance,
  type TagScope,
} from '../../schema'
import { AmountEditor, ChanceEditor, ModifierList } from '../logic/AmountChance'
import { FormulaInput, LogicContext, Num, Pick, Sel, Txt, WithJson } from '../logic/common'
import { ConditionField, EffectsField, TriggersField } from '../logic/fields'
import { TargetPicker } from '../logic/TargetPicker'
import { EffectListEditor } from '../logic/EffectListEditor'
import { PatternPicker } from '../logic/MinigameSpecEditor'

type Props<T> = { adventure: Adventure; value: T; onChange: (v: T) => void }

const Row = ({ children }: { children: ReactNode }) => <div className="inline">{children}</div>

/** A list of ability ids (classes, items, tags, enemies). */
export function AbilityList({
  adventure,
  value,
  onChange,
  label = 'Combat abilities',
}: {
  adventure: Adventure
  value: string[] | undefined
  onChange: (v: string[] | undefined) => void
  label?: string
}) {
  const list = value ?? []
  const all = adventure.abilities ?? []
  return (
    <>
      <h3>{label}</h3>
      {list.map((id, i) => (
        <Row key={i}>
          <Pick kind="ability" value={id} onChange={(x) => onChange(list.map((y, k) => (k === i ? x : y)))} />
          <button className="btn small ghost danger" onClick={() => onChange(list.filter((_, k) => k !== i).length ? list.filter((_, k) => k !== i) : undefined)}>
            ✕
          </button>
        </Row>
      ))}
      {all.length ? (
        <button className="btn small" onClick={() => onChange([...list, all.find((a) => !list.includes(a.id))?.id ?? all[0].id])}>
          + ability
        </button>
      ) : (
        <p className="hint">Make abilities in the Abilities tab first.</p>
      )}
    </>
  )
}

/** Optional amount: checkbox + editor. */
function OptAmount({ label, value, onChange, fallback }: { label: string; value: Amount | undefined; onChange: (v: Amount | undefined) => void; fallback: Amount }) {
  return (
    <>
      <label className="inline">
        <input type="checkbox" checked={value !== undefined} onChange={(e) => onChange(e.target.checked ? fallback : undefined)} />
        <span>{label}</span>
      </label>
      {value !== undefined && <AmountEditor value={value} onChange={onChange} label="Damage" noHp />}
    </>
  )
}
const H = ({ children }: { children: ReactNode }) => <h3>{children}</h3>
function Area({ label, value, onChange, placeholder }: { label: string; value: string | undefined; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      <textarea value={value ?? ''} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}
const opt = <T,>(v: T | '' | undefined | 0) => (v === '' || v === undefined ? undefined : (v as T))

// ---------------------------------------------------------------------------
// Reusable sub-editors
// ---------------------------------------------------------------------------

export function StatMapEditor({
  adventure,
  value,
  onChange,
  label = 'Stats',
  placeholderFrom,
}: {
  adventure: Adventure
  value: Record<string, number>
  onChange: (v: Record<string, number>) => void
  label?: string
  placeholderFrom?: Record<string, number>
}) {
  if (!adventure.stats.length) return <p className="hint">Add stats in the Stats tab first.</p>
  return (
    <>
      <H>{label}</H>
      <div className="stat-grid">
        {adventure.stats.map((s) => (
          <label key={s.id} className="inline">
            <span>{s.name}</span>
            <input
              type="number"
              value={value[s.id] ?? ''}
              placeholder={String(placeholderFrom?.[s.id] ?? s.default)}
              onChange={(e) => {
                const next = { ...value }
                if (e.target.value === '') delete next[s.id]
                else next[s.id] = Number(e.target.value)
                onChange(next)
              }}
            />
          </label>
        ))}
      </div>
    </>
  )
}

export function TagList({ adventure, value, onChange, scope, label = 'Tags' }: { adventure: Adventure; value: TagInstance[]; onChange: (v: TagInstance[]) => void; scope: TagScope; label?: string }) {
  const allowed = adventure.tags.filter((t) => t.scopes.includes(scope) && t.id !== 'dead' && t.id !== 'ghost')
  return (
    <>
      <H>{label}</H>
      {value.map((t, i) => {
        const def = adventure.tags.find((x) => x.id === t.tagId)
        return (
          <Row key={i}>
            <span style={{ flex: 1 }}>{def?.name ?? `⚠ ${t.tagId}`}</span>
            {def?.hasValue && <Num value={t.value} onChange={(v) => onChange(value.map((x, k) => (k === i ? { ...x, value: v } : x)))} />}
            <button className="btn small ghost danger" onClick={() => onChange(value.filter((_, k) => k !== i))}>
              ✕
            </button>
          </Row>
        )
      })}
      <select value="" aria-label={`Add ${label.toLowerCase()}`} onChange={(e) => e.target.value && onChange([...value, { tagId: e.target.value }])}>
        <option value="">+ add tag…</option>
        {allowed
          .filter((t) => !value.some((v) => v.tagId === t.id))
          .map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
      </select>
    </>
  )
}

function ItemStacks({ adventure, value, onChange, label = 'Items' }: { adventure: Adventure; value: ItemStack[]; onChange: (v: ItemStack[]) => void; label?: string }) {
  return (
    <>
      <H>{label}</H>
      {value.map((s, i) => (
        <Row key={i}>
          <Num value={s.qty} min={1} onChange={(qty) => onChange(value.map((x, k) => (k === i ? { ...x, qty: Math.max(1, qty) } : x)))} />
          <span>×</span>
          <span style={{ flex: 1 }}>{adventure.items.find((x) => x.id === s.itemId)?.name ?? `⚠ ${s.itemId}`}</span>
          <button className="btn small ghost danger" onClick={() => onChange(value.filter((_, k) => k !== i))}>
            ✕
          </button>
        </Row>
      ))}
      <select value="" aria-label={`Add ${label.toLowerCase()}`} onChange={(e) => e.target.value && onChange([...value, { itemId: e.target.value, qty: 1 }])}>
        <option value="">+ add item…</option>
        {adventure.items.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </>
  )
}

export function MoneyMap({
  adventure,
  value,
  onChange,
  label = 'Money',
}: {
  adventure: Adventure
  value: Record<string, number> | undefined
  onChange: (v: Record<string, number> | undefined) => void
  label?: string
}) {
  if (!adventure.currencies?.length) return null
  return (
    <>
      <H>{label}</H>
      {adventure.currencies.map((c) => (
        <Num
          key={c.id}
          label={c.name}
          value={value?.[c.id]}
          min={0}
          onChange={(n) => {
            const next = { ...(value ?? {}) }
            if (!n) delete next[c.id]
            else next[c.id] = n
            onChange(Object.keys(next).length ? next : undefined)
          }}
        />
      ))}
    </>
  )
}

const EFFECT_TYPES: { value: EffectType; label: string }[] = [
  { value: 'damage', label: 'damage' },
  { value: 'heal', label: 'heal' },
  { value: 'addTag', label: 'gaining a tag' },
  { value: 'removeTag', label: 'losing a tag' },
  { value: 'removeItem', label: 'losing an item' },
  { value: 'takeMoney', label: 'losing money' },
  { value: 'modifyStat', label: 'stat changes' },
  { value: 'teleport', label: 'teleport' },
]

const Reactions = z.array(ReactionSchema)

export function ReactionsField({ adventure, value, onChange, ownerLabel }: { adventure: Adventure; value: Reaction[] | undefined; onChange: (v: Reaction[] | undefined) => void; ownerLabel: string }) {
  const list = value ?? []
  const set = (i: number, r: Reaction) => onChange(list.map((x, k) => (k === i ? r : x)))
  const ctx = { adventure, bindings: ['self'], hasSelf: true }
  return (
    <LogicContext.Provider value={ctx}>
      <WithJson title={`Reactions${list.length ? ` (${list.length})` : ''}`} value={value} schema={Reactions} onChange={onChange} defaultOpen={!!list.length}>
        <p className="hint">How {ownerLabel} interferes with effects aimed at its owner: block, change, redirect, or respond.</p>
        {list.map((r, i) => (
          <div key={r.id} className="subcard">
            <Row>
              <Txt value={r.name} onChange={(name) => set(i, { ...r, name })} wide />
              <button className="btn small ghost danger" onClick={() => onChange(list.filter((_, k) => k !== i).length ? list.filter((_, k) => k !== i) : undefined)}>
                ✕
              </button>
            </Row>
            <Sel
              label="When"
              value={r.on}
              options={[
                { value: 'beforeEffect', label: 'before it hits the owner' },
                { value: 'afterEffect', label: 'after it hits the owner' },
                { value: 'targeted', label: 'when the owner would be picked' },
              ]}
              onChange={(on) => set(i, { ...r, on, do: on === 'targeted' ? { type: 'block' } : r.do })}
            />
            <Txt
              label="Matches categories"
              value={(r.match.categories ?? []).join(', ')}
              placeholder="curse, fire, poison…"
              onChange={(v) => {
                const cats = v
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)
                set(i, { ...r, match: { ...r.match, categories: cats.length ? cats : undefined } })
              }}
            />
            <div className="inline" style={{ flexWrap: 'wrap' }}>
              <span>or effects:</span>
              {EFFECT_TYPES.map((t) => (
                <label key={t.value} className="inline" style={{ marginBottom: 0 }}>
                  <input
                    type="checkbox"
                    checked={!!r.match.effectTypes?.includes(t.value)}
                    onChange={(e) => {
                      const cur = r.match.effectTypes ?? []
                      const next = e.target.checked ? [...cur, t.value] : cur.filter((x) => x !== t.value)
                      set(i, { ...r, match: { ...r.match, effectTypes: next.length ? next : undefined } })
                    }}
                  />
                  <span>{t.label}</span>
                </label>
              ))}
            </div>
            <ConditionField title="Only if" value={r.when} onChange={(when) => set(i, { ...r, when })} ctx={ctx} addLabel="+ Only if… (self = owner)" />
            <label className="inline">
              <input type="checkbox" checked={!!r.chance} onChange={(e) => set(i, { ...r, chance: e.target.checked ? { base: 50 } : undefined })} />
              <span>only some of the time</span>
            </label>
            {r.chance && <ChanceEditor value={r.chance} onChange={(chance) => set(i, { ...r, chance })} />}
            {r.on !== 'targeted' && (
              <Sel
                label="Do"
                value={r.do.type}
                options={[
                  { value: 'block', label: 'block it' },
                  { value: 'modifyAmount', label: 'change the amount' },
                  { value: 'redirect', label: 'redirect it to someone else' },
                  { value: 'effects', label: 'run logic' },
                ]}
                onChange={(t) =>
                  set(i, {
                    ...r,
                    do:
                      t === 'block'
                        ? { type: 'block' }
                        : t === 'modifyAmount'
                          ? { type: 'modifyAmount', multiply: 0.5 }
                          : t === 'redirect'
                            ? { type: 'redirect', target: { type: 'select', pick: 'random', from: 'group' } }
                            : { type: 'effects', effects: [] },
                  })
                }
              />
            )}
            {r.do.type === 'modifyAmount' && (
              <Row>
                <span>× </span>
                <Num value={r.do.multiply ?? 1} step={0.25} onChange={(multiply) => set(i, { ...r, do: { ...(r.do as Extract<Reaction['do'], { type: 'modifyAmount' }>), multiply } })} />
                <span>+</span>
                <Num value={r.do.add ?? 0} onChange={(add) => set(i, { ...r, do: { ...(r.do as Extract<Reaction['do'], { type: 'modifyAmount' }>), add: add || undefined } })} />
              </Row>
            )}
            {r.do.type === 'redirect' && <TargetPicker value={r.do.target} onChange={(target) => set(i, { ...r, do: { type: 'redirect', target } })} label="To" />}
            {r.do.type === 'effects' && <EffectListEditor value={r.do.effects} onChange={(effects) => set(i, { ...r, do: { type: 'effects', effects: effects ?? [] } })} />}
            <Row>
              <span>Used up?</span>
              <Num label="item qty" value={r.consume?.itemQty} min={0} onChange={(n) => set(i, { ...r, consume: n || r.consume?.removeTag ? { ...r.consume, itemQty: n || undefined } : undefined })} />
              <label className="inline" style={{ marginBottom: 0 }}>
                <input
                  type="checkbox"
                  checked={!!r.consume?.removeTag}
                  onChange={(e) => set(i, { ...r, consume: e.target.checked || r.consume?.itemQty ? { ...r.consume, removeTag: e.target.checked || undefined } : undefined })}
                />
                <span>remove the tag</span>
              </label>
            </Row>
          </div>
        ))}
        <button className="btn small" onClick={() => onChange([...list, { id: newId(), name: 'New reaction', on: 'beforeEffect', match: { categories: ['curse'] }, do: { type: 'block' } }])}>
          + Reaction
        </button>
      </WithJson>
    </LogicContext.Provider>
  )
}

// ---------------------------------------------------------------------------
// Entry forms
// ---------------------------------------------------------------------------

function IdName<T extends { id: string; name?: string }>({ value, onChange, idHint }: { value: T; onChange: (v: T) => void; idHint?: string }) {
  return (
    <>
      <Txt label="Name" value={value.name} onChange={(name) => onChange({ ...value, name })} wide />
      <Txt label="Id" value={value.id} onChange={(id) => id.trim() && onChange({ ...value, id: id.trim().replace(/\s+/g, '-') })} />
      <p className="hint">{idHint ?? 'Changing an id doesn’t update references; the problems panel lists any that break.'}</p>
    </>
  )
}

export function StatForm({ value, onChange }: Props<StatDef>) {
  return (
    <>
      <IdName value={value} onChange={onChange} idHint="Formulas use the id: acting.STR, actors.sum(STR)." />
      <Row>
        <Num label="Default" value={value.default} onChange={(d) => onChange({ ...value, default: d })} />
        <Num label="Min" value={value.min} onChange={(m) => onChange({ ...value, min: m })} />
        <Num label="Max" value={value.max} onChange={(m) => onChange({ ...value, max: m })} />
      </Row>
      <Area label="Description" value={value.description} onChange={(d) => onChange({ ...value, description: d || undefined })} />
    </>
  )
}

const SCOPES: TagScope[] = ['character', 'game', 'node', 'item', 'encounter', 'enemy']

export function TagForm({ adventure, value, onChange }: Props<TagDef>) {
  if (value.system) return <p className="hint">“{value.name}” is built in. It can’t be edited.</p>
  return (
    <>
      <IdName value={value} onChange={onChange} />
      <Sel
        label="Kind"
        value={value.kind}
        options={[
          { value: 'plain', label: 'plain (flag / memory)' },
          { value: 'skill', label: 'skill' },
          { value: 'status', label: 'status' },
        ]}
        onChange={(kind) => onChange({ ...value, kind })}
      />
      <div className="inline" style={{ flexWrap: 'wrap' }}>
        <span>Can be on:</span>
        {SCOPES.map((s) => (
          <label key={s} className="inline" style={{ marginBottom: 0 }}>
            <input
              type="checkbox"
              checked={value.scopes.includes(s)}
              onChange={(e) => {
                const next = e.target.checked ? [...value.scopes, s] : value.scopes.filter((x) => x !== s)
                if (next.length) onChange({ ...value, scopes: next })
              }}
            />
            <span>{s === 'game' ? 'world' : s === 'node' ? 'scene' : s}</span>
          </label>
        ))}
      </div>
      <TagNumberRow value={value} onChange={onChange} />
      <label className="inline">
        <input type="checkbox" checked={!!value.quiet} onChange={(e) => onChange({ ...value, quiet: e.target.checked || undefined })} />
        <span>quiet (no log lines, e.g. a turn counter)</span>
      </label>
      <label className="inline">
        <input
          type="checkbox"
          checked={!!value.decay}
          onChange={(e) => onChange({ ...value, hasValue: e.target.checked ? true : value.hasValue, decay: e.target.checked ? { on: 'afterChoice', by: 1, removeAtZero: true } : undefined })}
        />
        <span>counts down (e.g. poisoned 3 → 0)</span>
      </label>
      {value.decay && (
        <Row>
          <span>−</span>
          <Num value={value.decay.by} onChange={(by) => onChange({ ...value, decay: { ...value.decay!, by } })} />
          <Sel value={value.decay.on} options={TRIGGER_EVENTS.map((e) => ({ value: e, label: e }))} onChange={(on) => onChange({ ...value, decay: { ...value.decay!, on } })} />
          <label className="inline" style={{ marginBottom: 0 }}>
            <input type="checkbox" checked={!!value.decay.removeAtZero} onChange={(e) => onChange({ ...value, decay: { ...value.decay!, removeAtZero: e.target.checked || undefined } })} />
            <span>remove at 0</span>
          </label>
        </Row>
      )}
      <Area label="Description" value={value.description} onChange={(d) => onChange({ ...value, description: d || undefined })} />
      <TriggersField title="Triggers (self = whoever has the tag)" value={value.triggers} onChange={(triggers) => onChange({ ...value, triggers })} ctx={{ adventure, hasSelf: true }} />
      <ReactionsField adventure={adventure} value={value.reactions} onChange={(reactions) => onChange({ ...value, reactions })} ownerLabel="this tag" />
      <AbilityList adventure={adventure} value={value.abilities} onChange={(abilities) => onChange({ ...value, abilities })} label="Combat abilities while held (e.g. a skill)" />
    </>
  )
}

export function ClassForm({ adventure, value, onChange }: Props<ClassDef>) {
  return (
    <>
      <IdName value={value} onChange={onChange} />
      <Area label="Description" value={value.description} onChange={(d) => onChange({ ...value, description: d || undefined })} />
      <StatMapEditor adventure={adventure} value={value.baseStats} onChange={(baseStats) => onChange({ ...value, baseStats })} label="Base stats" />
      <Num label="Max HP" value={value.baseMaxHp} min={1} onChange={(n) => onChange({ ...value, baseMaxHp: n || undefined })} />
      <TagList adventure={adventure} value={value.startingTags} onChange={(startingTags) => onChange({ ...value, startingTags })} scope="character" label="Starting tags & skills" />
      <ItemStacks adventure={adventure} value={value.startingItems} onChange={(startingItems) => onChange({ ...value, startingItems })} label="Starting items" />
      <MoneyMap adventure={adventure} value={value.startingMoney} onChange={(startingMoney) => onChange({ ...value, startingMoney })} label="Starting money" />
      <AbilityList adventure={adventure} value={value.abilities} onChange={(abilities) => onChange({ ...value, abilities })} />
      <TriggersField title="Triggers (self = the character)" value={value.triggers} onChange={(triggers) => onChange({ ...value, triggers })} ctx={{ adventure, hasSelf: true }} />
      <ReactionsField adventure={adventure} value={value.reactions} onChange={(reactions) => onChange({ ...value, reactions })} ownerLabel="this class" />
    </>
  )
}

export function CharacterForm({ adventure, value, onChange }: Props<CharacterDef>) {
  const cls = adventure.classes.find((c) => c.id === value.classId)
  return (
    <>
      <IdName value={value} onChange={onChange} />
      <Area label="Description" value={value.description} onChange={(d) => onChange({ ...value, description: d || undefined })} />
      <Pick kind="class" label="Class" value={value.classId} allowEmpty="(no class)" onChange={(classId) => onChange({ ...value, classId: classId || undefined })} />
      <StatMapEditor adventure={adventure} value={value.stats} onChange={(stats) => onChange({ ...value, stats })} label="Stats (blank = class value)" placeholderFrom={cls?.baseStats} />
      <Num label="Max HP (blank = class)" value={value.maxHp} min={1} onChange={(n) => onChange({ ...value, maxHp: n || undefined })} />
      <TagList adventure={adventure} value={value.tags} onChange={(tags) => onChange({ ...value, tags })} scope="character" label="Extra tags & skills" />
      <ItemStacks adventure={adventure} value={value.items} onChange={(items) => onChange({ ...value, items })} label="Extra items" />
      <MoneyMap adventure={adventure} value={value.money} onChange={(money) => onChange({ ...value, money })} label="Extra money" />
    </>
  )
}

export function ItemForm({ adventure, value, onChange }: Props<ItemDef>) {
  return (
    <>
      <IdName value={value} onChange={onChange} />
      <Area label="Description" value={value.description} onChange={(d) => onChange({ ...value, description: d || undefined })} />
      <TagList adventure={adventure} value={value.tags} onChange={(tags) => onChange({ ...value, tags })} scope="item" label="Item tags (e.g. lore-note)" />
      <H>Passive bonuses (while held)</H>
      {(value.passiveModifiers ?? []).map((m, i) => (
        <Row key={i}>
          <Pick kind="stat" value={m.statId} onChange={(statId) => onChange({ ...value, passiveModifiers: value.passiveModifiers!.map((x, k) => (k === i ? { ...x, statId } : x)) })} />
          <span>+</span>
          <Num value={m.add} onChange={(add) => onChange({ ...value, passiveModifiers: value.passiveModifiers!.map((x, k) => (k === i ? { ...x, add } : x)) })} />
          <button
            className="btn small ghost danger"
            onClick={() => onChange({ ...value, passiveModifiers: value.passiveModifiers!.filter((_, k) => k !== i).length ? value.passiveModifiers!.filter((_, k) => k !== i) : undefined })}
          >
            ✕
          </button>
        </Row>
      ))}
      <button
        className="btn small"
        disabled={!adventure.stats.length}
        onClick={() => onChange({ ...value, passiveModifiers: [...(value.passiveModifiers ?? []), { statId: adventure.stats[0]?.id ?? '', add: 1 }] })}
      >
        + bonus
      </button>
      <H>Using it</H>
      <label className="inline">
        <input type="checkbox" checked={!!value.consumable} onChange={(e) => onChange({ ...value, consumable: e.target.checked || undefined })} />
        <span>used up when used</span>
      </label>
      <EffectsField title="When used (self = the user)" value={value.onUse} onChange={(onUse) => onChange({ ...value, onUse })} ctx={{ adventure, hasSelf: true, bindings: ['self'] }} />
      <H>Readable note</H>
      <label className="inline">
        <input type="checkbox" checked={!!value.readable} onChange={(e) => onChange({ ...value, readable: e.target.checked ? { text: '' } : undefined })} />
        <span>players can read it</span>
      </label>
      {value.readable && (
        <>
          <Area label="Text" value={value.readable.text} onChange={(text) => onChange({ ...value, readable: { ...value.readable!, text } })} />
          <Pick
            kind="lore"
            label="Adds to journal"
            value={value.readable.loreId}
            allowEmpty="(nothing)"
            onChange={(loreId) => onChange({ ...value, readable: { ...value.readable!, loreId: loreId || undefined } })}
          />
        </>
      )}
      {(adventure.currencies?.length ?? 0) > 0 && (
        <>
          <H>Value (shops)</H>
          <Row>
            <Num
              value={value.value?.amount}
              min={0}
              onChange={(amount) => onChange({ ...value, value: amount ? { currencyId: value.value?.currencyId ?? adventure.currencies![0].id, amount } : undefined })}
            />
            <Pick
              kind="currency"
              value={value.value?.currencyId ?? adventure.currencies![0].id}
              onChange={(currencyId) => value.value && onChange({ ...value, value: { ...value.value, currencyId } })}
            />
          </Row>
        </>
      )}
      <H>In a fight</H>
      <OptAmount label="Weapon (Attack uses the best weapon carried)" value={value.damage} onChange={(damage) => onChange({ ...value, damage })} fallback={{ min: 1, max: 4 }} />
      {value.damage !== undefined && (
        <Pick kind="stat" label="Attacks with" value={value.attackStat} allowEmpty="(default attack stat)" onChange={(attackStat) => onChange({ ...value, attackStat: attackStat || undefined })} />
      )}
      <AbilityList adventure={adventure} value={value.abilities} onChange={(abilities) => onChange({ ...value, abilities })} label="Abilities while carried" />
      <TriggersField title="Triggers (self = the holder)" value={value.triggers} onChange={(triggers) => onChange({ ...value, triggers })} ctx={{ adventure, hasSelf: true }} />
      <ReactionsField adventure={adventure} value={value.reactions} onChange={(reactions) => onChange({ ...value, reactions })} ownerLabel="this item" />
    </>
  )
}

export function EnemyForm({ adventure, value, onChange }: Props<EnemyDef>) {
  return (
    <>
      <IdName value={value} onChange={onChange} idHint="Text uses the id: {enemies.wolf}." />
      <Area label="Description" value={value.description} onChange={(d) => onChange({ ...value, description: d || undefined })} />
      <StatMapEditor adventure={adventure} value={value.stats} onChange={(stats) => onChange({ ...value, stats })} />
      <Num label="Max HP" value={value.maxHp} min={1} onChange={(n) => onChange({ ...value, maxHp: n || undefined })} />
      <TagList adventure={adventure} value={value.tags} onChange={(tags) => onChange({ ...value, tags })} scope="enemy" />
      <H>In a fight</H>
      <OptAmount label="Attack damage (blank = Settings default)" value={value.damage} onChange={(damage) => onChange({ ...value, damage })} fallback={{ min: 1, max: 3 }} />
      <Pick kind="stat" label="Attacks with" value={value.attackStat} allowEmpty="(default attack stat)" onChange={(attackStat) => onChange({ ...value, attackStat: attackStat || undefined })} />
      <Sel
        label="Picks targets"
        value={value.targeting ?? 'random'}
        options={[
          { value: 'random', label: 'at random' },
          { value: 'lowestHp', label: 'lowest HP first' },
          { value: 'weakest', label: 'weakest first' },
          { value: 'strongest', label: 'strongest first' },
        ]}
        onChange={(t) => onChange({ ...value, targeting: t === 'random' ? undefined : t })}
      />
      <AbilityList adventure={adventure} value={value.abilities} onChange={(abilities) => onChange({ ...value, abilities })} />
      {(value.abilities?.length ?? 0) > 0 && (
        <Num label="% chance per turn to use an ability" value={value.abilityChance ?? 30} min={0} max={100} onChange={(n) => onChange({ ...value, abilityChance: n === 30 ? undefined : n })} />
      )}
      <TriggersField title="Triggers (self = this enemy)" value={value.triggers} onChange={(triggers) => onChange({ ...value, triggers })} ctx={{ adventure, hasSelf: true }} />
      <ReactionsField adventure={adventure} value={value.reactions} onChange={(reactions) => onChange({ ...value, reactions })} ownerLabel="this enemy" />
      <MercyEditor adventure={adventure} value={value} onChange={onChange} />
    </>
  )
}

/** Undertale-style extras: ACT options that build mercy, the spare threshold, and how its attacks play in dodge fights. */
function MercyEditor({ adventure, value, onChange }: Props<EnemyDef>) {
  const acts = value.acts ?? []
  const setAct = (i: number, patch: Partial<(typeof acts)[number]>) => onChange({ ...value, acts: acts.map((a, k) => (k === i ? { ...a, ...patch } : a)) })
  const dodge = value.dodge ?? {}
  const setDodge = (patch: Partial<NonNullable<EnemyDef['dodge']>>) => {
    const next = { ...dodge, ...patch }
    const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined))
    onChange({ ...value, dodge: Object.keys(clean).length ? clean : undefined })
  }
  return (
    <details className="mercy-editor" open={acts.length > 0 || !!value.dodge}>
      <summary>
        <H>Undertale-style (ACT / SPARE / dodge)</H>
      </summary>
      <p className="hint">ACT options raise this enemy’s mercy. At the spare threshold a hero can SPARE it instead of fighting. If every enemy is spared, the fight’s Pacifist outcome plays.</p>
      {acts.map((a, i) => (
        <div key={i} className="branch">
          <div className="inline">
            <Txt label="ACT" value={a.name} placeholder="e.g. Compliment" onChange={(name) => setAct(i, { name, id: a.id || slug(name) })} />
            <Num label="Mercy" value={a.mercy} onChange={(mercy) => setAct(i, { mercy })} />
            <button
              className="btn small ghost danger"
              aria-label="Remove ACT"
              onClick={() => onChange({ ...value, acts: acts.filter((_, k) => k !== i).length ? acts.filter((_, k) => k !== i) : undefined })}
            >
              ✕
            </button>
          </div>
          <Txt label="It says" wide value={a.text} placeholder="e.g. The slime wobbles happily." onChange={(text) => setAct(i, { text: text || undefined })} />
          {!!value.stages?.length && (
            <Txt
              label="Only in stages (blank = all; 1 = first form)"
              value={a.stages?.join(', ')}
              placeholder="e.g. 2, 3"
              onChange={(t) => {
                const nums = t.split(/[^0-9]+/).filter(Boolean).map(Number).filter((n) => n >= 1)
                setAct(i, { stages: nums.length ? nums : undefined })
              }}
            />
          )}
          <EffectsField
            title="Also (target = this enemy, self = the hero)"
            value={a.effects}
            onChange={(effects) => setAct(i, { effects })}
            ctx={{ adventure, hasSelf: true, bindings: ['self', 'target'] }}
          />
          <ConditionField
            title="Only offered when"
            value={a.when}
            onChange={(when) => setAct(i, { when })}
            ctx={{ adventure, hasSelf: true, bindings: ['self', 'target'] }}
            addLabel="+ Only offer this ACT if… (e.g. the party has the music box)"
          />
        </div>
      ))}
      <button className="btn small" onClick={() => onChange({ ...value, acts: [...acts, { id: `act${acts.length + 1}`, name: 'Talk', mercy: 50 }] })}>
        + ACT option
      </button>
      <Num label="Spare when mercy reaches" value={value.spareAt ?? 100} min={0} onChange={(n) => onChange({ ...value, spareAt: n === 100 ? undefined : n })} />
      <div className="hint">In dodge-style fights, each attack from this enemy is a dodge round:</div>
      <DodgeFields value={dodge} onChange={setDodge} />
      <LinesField label="What it says on its turns (one line per turn, in order)" value={value.lines} onChange={(lines) => onChange({ ...value, lines })} />
      <StagesEditor value={value} onChange={onChange} />
    </details>
  )
}

type Dodge = NonNullable<EnemyDef['dodge']>
function DodgeFields({ value, onChange }: { value: Dodge; onChange: (patch: Partial<Dodge>) => void }) {
  return (
    <>
      <div className="inline">
        <Num label="Seconds" value={value.seconds ?? 5} min={1} onChange={(n) => onChange({ seconds: n === 5 ? undefined : n })} />
        <Num label="Speed" value={value.speed ?? 1} min={0.3} step={0.1} onChange={(n) => onChange({ speed: n === 1 ? undefined : n })} />
        <Num label="Damage per hit" value={value.damagePerHit ?? 1} min={0} onChange={(n) => onChange({ damagePerHit: n === 1 ? undefined : n })} />
      </div>
      <PatternPicker value={value.patterns} onChange={(patterns) => onChange({ patterns })} />
    </>
  )
}

function LinesField({ label, value, onChange }: { label: string; value: string[] | undefined; onChange: (v: string[] | undefined) => void }) {
  // keep blank lines while typing; drop them when saving
  const [draft, setDraft] = useState((value ?? []).join('\n'))
  return (
    <label className="field wide">
      <span>{label}</span>
      <textarea
        rows={3}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value)
          const lines = e.target.value.split('\n').map((l) => l.trim()).filter(Boolean)
          onChange(lines.length ? lines : undefined)
        }}
      />
    </label>
  )
}

/** A boss with several forms: each stage starts when its HP falls to a threshold (a hit can't skip one). */
function StagesEditor({ value, onChange }: Pick<Props<EnemyDef>, 'value' | 'onChange'>) {
  const stages = value.stages ?? []
  const set = (next: NonNullable<EnemyDef['stages']>) => onChange({ ...value, stages: next.length ? next : undefined })
  const setStage = (i: number, patch: Partial<(typeof stages)[number]>) => set(stages.map((st, k) => (k === i ? { ...st, ...patch } : st)))
  return (
    <div className="stages-editor">
      <H>Boss stages</H>
      <p className="hint">
        When its HP falls to a stage’s threshold it changes form: a pop-up shows the text, and it can take a new name, new attacks and new lines. A hit never skips a stage. ACTs can be limited to
        stages above.
      </p>
      {stages.map((st, i) => (
        <div key={i} className="branch" aria-label={`Stage ${i + 2}`}>
          <div className="inline">
            <strong>Stage {i + 2}</strong>
            <Num label="Starts at HP" value={st.atHp} min={1} onChange={(n) => setStage(i, { atHp: Math.max(1, n || 1) })} />
            <Num label="Heal to (blank = no)" value={st.healTo} min={1} onChange={(n) => setStage(i, { healTo: n || undefined })} />
            <button className="btn small ghost danger" aria-label={`Remove stage ${i + 2}`} onClick={() => set(stages.filter((_, k) => k !== i))}>
              ✕
            </button>
          </div>
          <Txt label="New name (blank = same)" value={st.name} onChange={(name) => setStage(i, { name: name || undefined })} />
          <Area label="When it changes (pop-up)" value={st.text} onChange={(text) => setStage(i, { text: text || undefined })} />
          <LinesField label="What it says in this stage" value={st.lines} onChange={(lines) => setStage(i, { lines })} />
          <Num label="Spare when mercy reaches (blank = same)" value={st.spareAt} min={0} onChange={(n) => setStage(i, { spareAt: n === undefined ? undefined : n })} />
          <div className="hint">Its attacks in this stage (dodge fights):</div>
          <DodgeFields
            value={st.dodge ?? {}}
            onChange={(patch) => {
              const next = Object.fromEntries(Object.entries({ ...st.dodge, ...patch }).filter(([, v]) => v !== undefined))
              setStage(i, { dodge: Object.keys(next).length ? next : undefined })
            }}
          />
        </div>
      ))}
      <button
        className="btn small"
        onClick={() => {
          const max = value.maxHp ?? 10
          const last = stages[stages.length - 1]?.atHp ?? max
          set([...stages, { atHp: Math.max(1, Math.round(last / 2)) }])
        }}
      >
        + Stage
      </button>
    </div>
  )
}
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'act'

export function AbilityForm({ adventure, value, onChange }: Props<AbilityDef>) {
  const hostile = value.target === 'enemy' || value.target === 'allEnemies'
  const roll = value.roll ?? (hostile ? 'attack' : 'none')
  return (
    <>
      <IdName value={value} onChange={onChange} />
      <Area label="Description (shown on the button)" value={value.description} onChange={(d) => onChange({ ...value, description: d || undefined })} />
      <Sel
        label="Targets"
        value={value.target}
        options={[
          { value: 'enemy', label: 'one enemy' },
          { value: 'allEnemies', label: 'every enemy' },
          { value: 'ally', label: 'one ally' },
          { value: 'allAllies', label: 'every ally' },
          { value: 'self', label: 'the user' },
        ]}
        onChange={(target) => onChange({ ...value, target })}
      />
      <Sel
        label="Roll to hit"
        value={roll}
        options={[
          { value: 'attack', label: 'attack roll (stat vs defense)' },
          { value: 'custom', label: 'custom chance' },
          { value: 'none', label: 'always works' },
        ]}
        onChange={(r) => onChange({ ...value, roll: r === (hostile ? 'attack' : 'none') ? undefined : r, chance: r === 'custom' ? (value.chance ?? { base: 50 }) : undefined })}
      />
      {roll === 'attack' && <Pick kind="stat" label="Attack stat" value={value.stat} allowEmpty="(default attack stat)" onChange={(stat) => onChange({ ...value, stat: stat || undefined })} />}
      {roll === 'custom' && (
        <LogicContext.Provider value={{ adventure, hasSelf: true, bindings: ['self', 'target'] }}>
          <ChanceEditor value={value.chance ?? { base: 50 }} onChange={(chance) => onChange({ ...value, chance })} />
        </LogicContext.Provider>
      )}
      <LogicContext.Provider value={{ adventure, hasSelf: true, bindings: ['self', 'target'] }}>
        <OptAmount label="Deals damage" value={value.damage} onChange={(damage) => onChange({ ...value, damage })} fallback={{ min: 1, max: 3 }} />
      </LogicContext.Provider>
      <EffectsField
        title="Also on each target (target = who it hits, self = the user)"
        value={value.effects}
        onChange={(effects) => onChange({ ...value, effects })}
        ctx={{ adventure, hasSelf: true, bindings: ['self', 'target'] }}
      />
      {roll !== 'none' && (
        <EffectsField title="On a miss" value={value.missEffects} onChange={(missEffects) => onChange({ ...value, missEffects })} ctx={{ adventure, hasSelf: true, bindings: ['self', 'target'] }} />
      )}
      <Num label="Uses per fight (blank = unlimited)" value={value.usesPerCombat} min={1} onChange={(n) => onChange({ ...value, usesPerCombat: n || undefined })} />
    </>
  )
}

export function LoreForm({ value, onChange }: Props<LoreEntry>) {
  return (
    <>
      <Txt label="Title" value={value.title} onChange={(title) => onChange({ ...value, title })} wide />
      <Txt label="Category" value={value.category} placeholder="Notes, Riddles, History…" onChange={(c) => onChange({ ...value, category: c || undefined })} />
      <Area label="Text (**bold**, *italic*, - lists, images)" value={value.text} onChange={(text) => onChange({ ...value, text })} />
      <ImageButton onInsert={(md) => onChange({ ...value, text: value.text + md })} />
    </>
  )
}

export function CurrencyForm({ value, onChange }: Props<CurrencyDef>) {
  return (
    <>
      <IdName value={value} onChange={onChange} idHint="Formulas use the id: acting.money.gold, party.money.gold." />
      <Txt label="Symbol" value={value.symbol} placeholder="g" onChange={(symbol) => onChange({ ...value, symbol: symbol || undefined })} />
    </>
  )
}

export function CalcForm({ adventure, value, onChange }: Props<CalcDef>) {
  return (
    <LogicContext.Provider value={{ adventure, bindings: [], hasSelf: true }}>
      <IdName value={value} onChange={onChange} idHint={`Use it in any formula as calc.${value.id}`} />
      <FormulaInput label="Formula" value={value.formula} onChange={(formula) => onChange({ ...value, formula })} />
      <Area label="Notes" value={value.description} placeholder="What it means, e.g. how scary the party looks" onChange={(d) => onChange({ ...value, description: d || undefined })} />
      <p className="hint">
        It’s worked out wherever it’s used, for whoever is acting there. Calculations can use other calculations (not themselves). Example: <code>acting.STR + acting.DEX * 2</code>, then a check
        chance of <code>40 + calc.{value.id}</code>.
      </p>
    </LogicContext.Provider>
  )
}

export function ShopForm({ adventure, value, onChange }: Props<ShopDef>) {
  const ctx = { adventure }
  return (
    <>
      <Txt label="Name" value={value.name} onChange={(name) => onChange({ ...value, name })} wide />
      <Txt label="Greeting" value={value.greeting} onChange={(greeting) => onChange({ ...value, greeting: greeting || undefined })} wide />
      <H>Stock</H>
      {value.stock.map((l, i) => {
        const setL = (p: Partial<ShopDef['stock'][number]>) => onChange({ ...value, stock: value.stock.map((x, k) => (k === i ? { ...x, ...p } : x)) })
        const item = adventure.items.find((x) => x.id === l.itemId)
        return (
          <div key={i} className="subcard">
            <Row>
              <Pick kind="item" value={l.itemId} onChange={(itemId) => setL({ itemId })} />
              <button className="btn small ghost danger" onClick={() => onChange({ ...value, stock: value.stock.filter((_, k) => k !== i) })}>
                ✕
              </button>
            </Row>
            <Row>
              <span>Price</span>
              <Num
                value={l.price?.amount}
                min={0}
                onChange={(amount) => setL({ price: amount || amount === 0 ? { currencyId: l.price?.currencyId ?? adventure.currencies?.[0]?.id ?? 'gold', amount } : undefined })}
              />
              <span className="hint">{l.price ? '' : item?.value ? `(item value ${item.value.amount})` : '(no value set!)'}</span>
            </Row>
            <Num label="Stock (blank = unlimited)" value={l.qty} min={0} onChange={(qty) => setL({ qty: opt<number>(qty) })} />
            <ConditionField title="Only sold if" value={l.visibleIf} onChange={(visibleIf) => setL({ visibleIf })} ctx={ctx} addLabel="+ Only sold if…" />
          </div>
        )
      })}
      <button className="btn small" disabled={!adventure.items.length} onClick={() => onChange({ ...value, stock: [...value.stock, { itemId: adventure.items[0].id }] })}>
        + item for sale
      </button>
      <H>Prices</H>
      <Num label="Price multiplier" value={value.priceMultiplier ?? 1} step={0.1} min={0} onChange={(m) => onChange({ ...value, priceMultiplier: m === 1 ? undefined : m })} />
      <LogicContext.Provider value={{ adventure, bindings: [] }}>
        <ModifierList value={value.priceModifiers} unit="% price" onChange={(priceModifiers) => onChange({ ...value, priceModifiers })} />
      </LogicContext.Provider>
      <label className="inline">
        <input type="checkbox" checked={value.buybackRate !== undefined} onChange={(e) => onChange({ ...value, buybackRate: e.target.checked ? 0.5 : undefined })} />
        <span>buys items back</span>
      </label>
      {value.buybackRate !== undefined && (
        <Num label="at (0–1 of value)" value={value.buybackRate} step={0.05} min={0} max={1} onChange={(b) => onChange({ ...value, buybackRate: Math.min(1, Math.max(0, b)) })} />
      )}
    </>
  )
}

export function ScatterForm({ adventure, value, onChange }: Props<ScatterRule>) {
  const rooms = adventure.nodes
  return (
    <>
      <Txt label="Name" value={value.name} onChange={(name) => onChange({ ...value, name })} wide />
      <H>Things to scatter</H>
      {value.things.map((t, i) => {
        const setT = (p: Partial<ScatterRule['things'][number]>) => onChange({ ...value, things: value.things.map((x, k) => (k === i ? { ...x, ...p } : x)) })
        return (
          <div key={i} className="subcard">
            <Row>
              <Sel
                value={t.kind}
                options={[
                  { value: 'lore', label: 'lore note' },
                  { value: 'item', label: 'item' },
                ]}
                onChange={(kind) => setT({ kind, id: '' })}
              />
              <Pick kind={t.kind === 'item' ? 'item' : 'lore'} value={t.id} onChange={(id) => setT({ id })} />
              <button className="btn small ghost danger" onClick={() => onChange({ ...value, things: value.things.filter((_, k) => k !== i) })}>
                ✕
              </button>
            </Row>
            <Txt label="Players see" value={t.label} placeholder="A torn page" onChange={(label) => setT({ label: label || undefined })} wide />
            {t.kind === 'item' && <Num label="Qty" value={t.qty ?? 1} min={1} onChange={(qty) => setT({ qty: qty > 1 ? qty : undefined })} />}
          </div>
        )
      })}
      <button className="btn small" onClick={() => onChange({ ...value, things: [...value.things, { kind: 'lore', id: adventure.lore?.[0]?.id ?? '' }] })}>
        + thing
      </button>
      <H>Possible rooms</H>
      <div className="room-list">
        {rooms.map((n) => (
          <label key={n.id} className="inline" style={{ marginBottom: 2 }}>
            <input
              type="checkbox"
              checked={!!value.where.nodeIds?.includes(n.id)}
              onChange={(e) => {
                const cur = value.where.nodeIds ?? []
                onChange({ ...value, where: { ...value.where, nodeIds: e.target.checked ? [...cur, n.id] : cur.filter((x) => x !== n.id) } })
              }}
            />
            <span>{n.title}</span>
          </label>
        ))}
      </div>
      <Pick
        kind="tag"
        label="…or every room tagged"
        value={value.where.nodeTag}
        allowEmpty="(none)"
        filter={(t) => (t as TagDef).scopes?.includes('node')}
        onChange={(nodeTag) => onChange({ ...value, where: { ...value.where, nodeTag: nodeTag || undefined } })}
      />
      <label className="inline">
        <input type="checkbox" checked={value.spread !== false} onChange={(e) => onChange({ ...value, spread: e.target.checked ? undefined : false })} />
        <span>spread out (one per room while rooms remain)</span>
      </label>
      <Num label="Chance each is placed %" value={value.chance ?? 100} min={0} max={100} onChange={(c) => onChange({ ...value, chance: c === 100 ? undefined : c })} />
    </>
  )
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const FORMS: Record<string, (p: Props<any>) => ReactNode> = {
  stats: StatForm,
  tags: TagForm,
  classes: ClassForm,
  characters: CharacterForm,
  abilities: AbilityForm,
  items: ItemForm,
  enemies: EnemyForm,
  lore: LoreForm,
  currencies: CurrencyForm,
  calcs: CalcForm,
  shops: ShopForm,
  scatter: ScatterForm,
}

/** What the tag holds: on/off (true/false) or a number, and what it starts as. */
function TagNumberRow({ value, onChange }: { value: TagDef; onChange: (t: TagDef) => void }) {
  const holders = [value.scopes.includes('game') && 'the world', value.scopes.includes('character') && 'every character'].filter(Boolean).join(' and ')
  const verb = holders === 'the world' ? 'starts' : 'start'
  const Holders = holders && holders[0].toUpperCase() + holders.slice(1)
  return (
    <>
      <div className="inline tag-type" style={{ flexWrap: 'wrap' }}>
        <span>Type</span>
        <div className="segmented small" role="radiogroup" aria-label="Tag type">
          <button
            role="radio"
            aria-checked={!value.hasValue}
            className={!value.hasValue ? 'on' : ''}
            onClick={() => value.hasValue && onChange({ ...value, hasValue: undefined, start: value.start ? 1 : undefined })}
          >
            On / off
          </button>
          <button
            role="radio"
            aria-checked={!!value.hasValue}
            className={value.hasValue ? 'on' : ''}
            onClick={() => !value.hasValue && onChange({ ...value, hasValue: true, start: value.start !== undefined ? 1 : undefined })}
          >
            Number
          </button>
        </div>
      </div>
      {holders && !value.hasValue && (
        <label className="inline tag-start">
          <span>Starts</span>
          <select aria-label="Starts" value={value.start !== undefined ? 'on' : 'off'} onChange={(e) => onChange({ ...value, start: e.target.value === 'on' ? 1 : undefined })}>
            <option value="off">off</option>
            <option value="on">on</option>
          </select>
          <span className="hint">
            {Holders} {verb} with it {value.start !== undefined ? 'on' : 'off'}. Flip it with “Flip a tag”.
          </span>
        </label>
      )}
      {holders && value.hasValue && (
        <label className="inline tag-start">
          <span>Starting value</span>
          <input
            type="number"
            aria-label="Starting value"
            value={value.start ?? ''}
            placeholder="none"
            onChange={(e) => onChange({ ...value, start: e.target.value === '' ? undefined : Math.trunc(Number(e.target.value)) })}
            style={{ width: 80 }}
          />
          <span className="hint">{value.start !== undefined ? `${Holders} ${verb} at ${value.start}.` : `Blank: ${holders} ${verb} without it.`}</span>
        </label>
      )}
    </>
  )
}
