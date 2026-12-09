/**
 * Library tabs: every list in the adventure, edited as validated JSON per entry (forms come with the wizard tickets).
 * Delete warns with every place the entry is used (findUsages).
 */
import { z } from 'zod'
import { findUsages, type RefKind } from '../../engine'
import {
  AbilityDef,
  CalcDef,
  CharacterDef,
  ClassDef,
  CurrencyDef,
  EnemyDef,
  ItemDef,
  LoreEntry,
  newId,
  newNode,
  ScatterRule,
  ShopDef,
  StatDef,
  TagDef,
  TriggerSchema,
  type Adventure,
  type EncounterEntry,
} from '../../schema'
import { CheckField, NumberField, SelectField, TextField } from '../fields'
import { ConditionField, ModifiersField, TriggersField } from '../logic/fields'
import { LogicContext, WithJson } from '../logic/common'
import { FORMS } from './LibraryForms'
import { EnemyGroupsEditor, FightEditor } from './FightEditor'
import { useEditor, type LibraryTab } from '../store'

type Key = 'stats' | 'tags' | 'classes' | 'characters' | 'abilities' | 'items' | 'enemies' | 'lore' | 'currencies' | 'calcs' | 'shops' | 'scatter' | 'triggers'
interface TabDef {
  key: Key
  label: string
  schema: z.ZodType<{ id: string }>
  ref?: RefKind
  template: () => { id: string }
  help: string
}

export const TABS: Record<Exclude<LibraryTab, 'pools'>, TabDef> = {
  stats: {
    key: 'stats',
    label: 'Stats',
    schema: StatDef,
    ref: 'stat',
    template: () => ({ id: 'STAT', name: 'New stat', default: 3, min: 0, max: 10 }),
    help: 'Numbers characters have (Strength, Charm…). The id is what formulas use: acting.STR.',
  },
  tags: {
    key: 'tags',
    label: 'Tags',
    schema: TagDef,
    ref: 'tag',
    template: () => ({ id: `tag-${newId().slice(0, 4)}`, name: 'New tag', kind: 'plain', scopes: ['character'] }),
    help: 'Flags, skills (kind: skill), statuses, story memory. Scopes say what can carry it. Add "triggers" for effects over time and "decay" for countdowns.',
  },
  classes: {
    key: 'classes',
    label: 'Classes',
    schema: ClassDef,
    ref: 'class',
    template: () => ({ id: newId(), name: 'New class', baseStats: {}, startingTags: [], startingItems: [] }),
    help: 'Templates for characters: base stats, max HP, starting tags/items/money, reactions, triggers.',
  },
  characters: {
    key: 'characters',
    label: 'Characters',
    schema: CharacterDef,
    ref: 'character',
    template: () => ({ id: newId(), name: 'New character', stats: {}, tags: [], items: [] }),
    help: 'The party. Values here override the class.',
  },
  abilities: {
    key: 'abilities',
    label: 'Abilities',
    schema: AbilityDef,
    ref: 'ability',
    template: () => ({ id: newId(), name: 'New ability', target: 'enemy', damage: { min: 1, max: 3 } }),
    help: 'Combat moves (Fireball, Heal…). Give them to classes, items, tags (skills) or enemies. In effects, "target" is who it hits and "self" is the user.',
  },
  items: {
    key: 'items',
    label: 'Items',
    schema: ItemDef,
    ref: 'item',
    template: () => ({ id: newId(), name: 'New item', tags: [] }),
    help: 'Passive modifiers, consumables (onUse), keys, readable notes, value for shops, reactions, triggers.',
  },
  enemies: {
    key: 'enemies',
    label: 'Enemies',
    schema: EnemyDef,
    ref: 'enemy',
    template: () => ({ id: newId(), name: 'New enemy', stats: {}, tags: [] }),
    help: 'Used by encounter enemy groups ({enemies.<id>} in text).',
  },
  lore: {
    key: 'lore',
    label: 'Lore',
    schema: LoreEntry,
    ref: 'lore',
    template: () => ({ id: newId(), title: 'New note', text: '', category: 'Notes' }),
    help: 'Journal entries: revealLore effects, readable items, scatter rules.',
  },
  currencies: {
    key: 'currencies',
    label: 'Currencies',
    schema: CurrencyDef,
    ref: 'currency',
    template: () => ({ id: 'gold', name: 'Gold', symbol: 'g' }),
    help: 'Money. Wallets per character, or a shared purse with shared inventory.',
  },
  shops: {
    key: 'shops',
    label: 'Shops',
    schema: ShopDef,
    ref: 'shop',
    template: () => ({ id: newId(), name: 'New shop', stock: [], buybackRate: 0.5 }),
    help: 'Put a shop on a scene with "Shop here". Prices default to item value.',
  },
  calcs: {
    key: 'calcs',
    label: 'Calculations',
    schema: CalcDef,
    template: () => ({ id: 'power', name: 'Party power', formula: 'party.sum(STR) + party.count' }),
    help: 'Named formulas you can reuse anywhere as calc.<id>, so a rule lives in one place. They can build on each other.',
  },
  scatter: {
    key: 'scatter',
    label: 'Scatter',
    schema: ScatterRule,
    template: () => ({ id: newId(), name: 'Scattered notes', things: [], where: { nodeIds: [] }, spread: true }),
    help: 'Places notes/items in random rooms when a run starts.',
  },
  triggers: {
    key: 'triggers',
    label: 'Global rules',
    schema: TriggerSchema as z.ZodType<{ id: string }>,
    template: () => ({ id: newId(), name: 'New rule', on: 'afterChoice', effects: [] }),
    help: 'Triggers that are always active (e.g. every turn, when someone dies).',
  },
}

const nameOf = (x: Record<string, unknown>) => String(x.name ?? x.title ?? x.id)

export function LibraryPanel({ adventure, tab, selectedId }: { adventure: Adventure; tab: LibraryTab; selectedId?: string }) {
  if (tab === 'pools') return <PoolsPanel adventure={adventure} selectedId={selectedId} />
  if (tab === 'triggers') return <GlobalRules adventure={adventure} />
  return <GenericList adventure={adventure} def={TABS[tab]} selectedId={selectedId} />
}

function GenericList({ adventure, def, selectedId }: { adventure: Adventure; def: TabDef; selectedId?: string }) {
  const { update, select } = useEditor()
  const list = (adventure[def.key] ?? []) as unknown as { id: string }[]
  const setList = (next: { id: string }[]) => update((a) => ({ ...a, [def.key]: next }), `lib:${def.key}:${selectedId ?? ''}`)
  const sel = list.find((x) => x.id === selectedId)
  const tabKey = def.key as LibraryTab
  return (
    <div>
      <h2>{def.label}</h2>
      <p className="hint" style={{ fontSize: 12, color: 'var(--muted)' }}>
        {def.help}
      </p>
      <div className="row-list">
        {list.map((x) => (
          <div key={x.id} className="row-item" style={x.id === selectedId ? { borderColor: 'var(--accent)' } : undefined} onClick={() => select({ kind: 'library', tab: tabKey, id: x.id })}>
            <span className="grow">{nameOf(x as Record<string, unknown>)}</span>
            <span className="muted">{x.id}</span>
          </div>
        ))}
      </div>
      <button
        className="btn small"
        style={{ marginTop: 8 }}
        onClick={() => {
          const t = def.template()
          let id = t.id
          while (list.some((x) => x.id === id)) id = `${t.id}-${newId().slice(0, 3)}`
          setList([...list, { ...t, id }])
          select({ kind: 'library', tab: tabKey, id })
        }}
      >
        + New
      </button>
      {sel && (
        <div style={{ marginTop: 14 }}>
          <WithJson
            key={sel.id}
            title={`Edit "${nameOf(sel as Record<string, unknown>)}"`}
            value={sel}
            schema={def.schema}
            onChange={(v) => {
              if (!v) return
              if (v.id !== sel.id && list.some((x) => x.id === v.id)) return alert(`Another entry already uses the id "${v.id}".`)
              setList(list.map((x) => (x.id === sel.id ? v : x)))
              if (v.id !== sel.id) select({ kind: 'library', tab: tabKey, id: v.id })
            }}
          >
            <LogicContext.Provider value={{ adventure, bindings: [] }}>
              {FORMS[def.key]?.({
                adventure,
                value: sel,
                onChange: (v: { id: string }) => {
                  if (v.id !== sel.id && list.some((x) => x.id === v.id)) return
                  setList(list.map((x) => (x.id === sel.id ? v : x)))
                  if (v.id !== sel.id) select({ kind: 'library', tab: tabKey, id: v.id })
                },
              })}
            </LogicContext.Provider>
          </WithJson>
          {(sel as { system?: boolean }).system ? (
            <p className="hint">Built-in tag: can't be deleted.</p>
          ) : (
            <button
              className="btn small danger"
              onClick={() => {
                const uses = def.ref ? findUsages(adventure, def.ref, sel.id) : []
                const msg = uses.length
                  ? `"${nameOf(sel as Record<string, unknown>)}" is used in ${uses.length} place(s):\n${uses
                      .slice(0, 10)
                      .map((u) => '• ' + u.where)
                      .join('\n')}\n\nDelete anyway?`
                  : `Delete "${nameOf(sel as Record<string, unknown>)}"?`
                if (confirm(msg)) {
                  setList(list.filter((x) => x.id !== sel.id))
                  select({ kind: 'library', tab: tabKey })
                }
              }}
            >
              Delete
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function PoolsPanel({ adventure, selectedId }: { adventure: Adventure; selectedId?: string }) {
  const { update, select } = useEditor()
  const pool = adventure.pools.find((p) => p.id === selectedId)
  const setPool = (patch: Partial<(typeof adventure.pools)[number]>) =>
    update((a) => ({ ...a, pools: a.pools.map((p) => (p.id === selectedId ? { ...p, ...patch } : p)) }), `pool:${selectedId}:${Object.keys(patch)}`)
  const setEntry = (id: string, patch: Partial<EncounterEntry>) => pool && setPool({ entries: pool.entries.map((e) => (e.id === id ? { ...e, ...patch } : e)) })
  return (
    <div>
      <h2>Encounter pools</h2>
      <p className="hint" style={{ fontSize: 12, color: 'var(--muted)' }}>
        Random encounters. A choice with a "Random encounter" pool rolls its chance; on a hit one entry is picked by weight and its scene plays, then "Return to the path" continues.
      </p>
      <div className="row-list">
        {adventure.pools.map((p) => (
          <div key={p.id} className="row-item" style={p.id === selectedId ? { borderColor: 'var(--accent)' } : undefined} onClick={() => select({ kind: 'library', tab: 'pools', id: p.id })}>
            <span className="grow">{p.name}</span>
            <span className="muted">{p.entries.length} entries</span>
          </div>
        ))}
      </div>
      <button
        className="btn small"
        style={{ marginTop: 8 }}
        onClick={() => {
          const id = newId()
          update((a) => ({ ...a, pools: [...a.pools, { id, name: 'New pool', entries: [] }] }))
          select({ kind: 'library', tab: 'pools', id })
        }}
      >
        + New pool
      </button>
      {pool && (
        <div style={{ marginTop: 14 }}>
          <TextField label="Pool name" value={pool.name} onChange={(v) => setPool({ name: v })} />
          {pool.entries.map((e) => (
            <div className="subcard" key={e.id}>
              <TextField label="Entry name" value={e.name} onChange={(v) => setEntry(e.id, { name: v })} />
              <NumberField label="Weight" value={e.weight} min={0} onChange={(v) => setEntry(e.id, { weight: v ?? 0 })} />
              <CheckField label="Only once per run" value={e.unique} onChange={(v) => setEntry(e.id, { unique: v || undefined })} />
              <SelectField
                label="Resolution"
                value={e.resolution}
                options={[
                  { value: 'probabilistic', label: 'Choices & rolls' },
                  { value: 'combat', label: 'Fight (rounds)' },
                ]}
                onChange={(v) => v && setEntry(e.id, { resolution: v, ...(v === 'combat' && !e.combat ? { combat: { victory: { to: '$return' } } } : {}) })}
              />
              <ConditionField title="Only if (eligibility)" value={e.eligibleIf} onChange={(v) => setEntry(e.id, { eligibleIf: v })} ctx={{ adventure }} addLabel="+ Only possible if…" />
              <EnemyGroupsEditor adventure={adventure} value={e.enemies} onChange={(v) => setEntry(e.id, { enemies: v })} />
              {e.resolution === 'combat' && <FightEditor adventure={adventure} value={e.combat} onChange={(combat) => setEntry(e.id, { combat })} />}
              <ModifiersField title="Weight modifiers" value={e.modifiers} onChange={(v) => setEntry(e.id, { modifiers: v })} ctx={{ adventure }} unit="" />
              <TriggersField title="Triggers while active" value={e.triggers} onChange={(v) => setEntry(e.id, { triggers: v })} ctx={{ adventure }} />
              <div className="inline">
                <button className="btn small primary" onClick={() => select({ kind: 'node', id: e.node.id })}>
                  Edit its scene
                </button>
                <button className="btn small danger" onClick={() => confirm(`Delete encounter "${e.name}"?`) && setPool({ entries: pool.entries.filter((x) => x.id !== e.id) })}>
                  Delete
                </button>
              </div>
            </div>
          ))}
          <button
            className="btn small"
            onClick={() => {
              const maxX = Math.max(0, ...adventure.nodes.map((n) => n.position.x), ...adventure.pools.flatMap((p) => p.entries.map((x) => x.node.position.x)))
              const node = { ...newNode('encounter', { x: maxX + 300, y: 0 }, 'New encounter'), choices: [{ id: newId(), label: 'Continue on', resolution: { type: 'goto' as const, to: '$return' } }] }
              setPool({ entries: [...pool.entries, { id: newId(), name: 'New encounter', weight: 10, resolution: 'probabilistic', node }] })
            }}
          >
            + Encounter
          </button>
          <div style={{ marginTop: 12 }}>
            <button
              className="btn small danger"
              onClick={() => {
                const uses = findUsages(adventure, 'pool', pool.id)
                if (confirm(uses.length ? `Used in ${uses.length} place(s):\n${uses.map((u) => '• ' + u.where).join('\n')}\nDelete anyway?` : `Delete pool "${pool.name}"?`)) {
                  update((a) => ({ ...a, pools: a.pools.filter((p) => p.id !== pool.id) }))
                  select({ kind: 'library', tab: 'pools' })
                }
              }}
            >
              Delete pool
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function GlobalRules({ adventure }: { adventure: Adventure }) {
  const { update } = useEditor()
  return (
    <div>
      <h2>Global rules</h2>
      <p className="hint" style={{ fontSize: 12, color: 'var(--muted)' }}>
        {TABS.triggers.help}
      </p>
      <TriggersField title="Rules" open value={adventure.triggers} onChange={(v) => update((a) => ({ ...a, triggers: v }), 'global-triggers')} ctx={{ adventure }} />
    </div>
  )
}
