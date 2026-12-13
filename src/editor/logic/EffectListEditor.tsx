/**
 * The logic wizard: a list of blocks shown as readable sentences. Click a block to edit it, add blocks from a
 * categorized menu (or a recipe), reorder, duplicate, nest (if / random / roll), and remember who was picked ("as").
 */
import { useState } from 'react'
import { summarizeEffect } from '../../engine'
import type { Effect, Target } from '../../schema'
import { AmountEditor, ChanceEditor, ModifierList } from './AmountChance'
import { LogicContext, Num, Pick, Sel, Txt, namesFor, useLogic } from './common'
import { ConditionEditor, defaultCondition } from './ConditionEditor'
import { MinigameSpecEditor } from './MinigameSpecEditor'
import { RECIPES } from './recipes'
import { TargetPicker } from './TargetPicker'

type EType = Effect['type']
const MENU: { group: string; items: { type: EType; label: string }[] }[] = [
  {
    group: 'Change',
    items: [
      { type: 'giveItem', label: 'Give an item' },
      { type: 'removeItem', label: 'Take an item' },
      { type: 'damage', label: 'Damage' },
      { type: 'heal', label: 'Heal' },
      { type: 'revive', label: 'Revive' },
      { type: 'addTag', label: 'Add a tag / status' },
      { type: 'removeTag', label: 'Remove a tag' },
      { type: 'toggleTag', label: 'Flip a tag (on ↔ off)' },
      { type: 'modifyTag', label: 'Change a tag value (counter)' },
      { type: 'modifyStat', label: 'Change a stat' },
      { type: 'setStat', label: 'Set a stat' },
      { type: 'giveMoney', label: 'Give money' },
      { type: 'takeMoney', label: 'Take money' },
      { type: 'removeTaggedItems', label: 'Spend tagged items' },
      { type: 'transferItem', label: 'Hand over an item' },
    ],
  },
  {
    group: 'Story',
    items: [
      { type: 'message', label: 'Say something (narration)' },
      { type: 'whisper', label: 'Whisper to one player' },
      { type: 'revealLore', label: 'Reveal lore' },
      { type: 'gotoNode', label: 'Go to a scene' },
      { type: 'triggerEncounter', label: 'Start an encounter' },
      { type: 'teleport', label: 'Teleport characters' },
      { type: 'placeThing', label: 'Put an item/note in a room' },
      { type: 'endGame', label: 'End the adventure' },
    ],
  },
  {
    group: 'Logic',
    items: [
      { type: 'if', label: 'If … otherwise …' },
      { type: 'random', label: 'Random (weighted)' },
      { type: 'roll', label: 'Roll a check' },
      { type: 'minigame', label: 'Play a mini-game' },
      { type: 'bind', label: 'Remember someone' },
    ],
  },
]

function defaultEffect(t: EType, firsts: { item: string; tag: string; stat: string; node: string; pool: string; lore: string; currency: string }): Effect {
  const tgt: Target = 'actingCharacter'
  switch (t) {
    case 'giveItem':
    case 'removeItem':
      return { type: t, target: tgt, itemId: firsts.item, qty: 1 }
    case 'damage':
    case 'heal':
      return { type: t, target: tgt, amount: 2 }
    case 'revive':
      return { type: 'revive', target: { type: 'select', pick: 'firstDied', from: 'party', includeDead: true }, hp: 1 }
    case 'addTag':
    case 'removeTag':
      return { type: t, target: tgt, tagId: firsts.tag }
    case 'toggleTag':
      return { type: 'toggleTag', target: 'game', tagId: firsts.tag }
    case 'modifyTag':
      return { type: 'modifyTag', target: 'game', tagId: firsts.tag, add: 1 }
    case 'modifyStat':
      return { type: 'modifyStat', target: tgt, statId: firsts.stat, add: 1 }
    case 'setStat':
      return { type: 'setStat', target: tgt, statId: firsts.stat, value: 5 }
    case 'giveMoney':
    case 'takeMoney':
      return { type: t, target: tgt, currencyId: firsts.currency, amount: 5 }
    case 'removeTaggedItems':
      return { type: 'removeTaggedItems', target: 'anyInGroup', tagId: firsts.tag, qty: 1 }
    case 'transferItem':
      return { type: 'transferItem', from: tgt, to: { type: 'select', pick: 'random', from: 'group' }, itemId: firsts.item, qty: 1 }
    case 'message':
      return { type: 'message', text: '' }
    case 'whisper':
      return { type: 'whisper', target: tgt, text: '' }
    case 'revealLore':
      return { type: 'revealLore', loreId: firsts.lore }
    case 'gotoNode':
      return { type: 'gotoNode', nodeId: firsts.node }
    case 'triggerEncounter':
      return { type: 'triggerEncounter', poolId: firsts.pool }
    case 'teleport':
      return { type: 'teleport', target: tgt, nodeId: firsts.node }
    case 'placeThing':
      return { type: 'placeThing', kind: 'item', thingId: firsts.item, nodeId: firsts.node }
    case 'endGame':
      return { type: 'endGame' }
    case 'if':
      return { type: 'if', when: defaultCondition('hasItem'), then: [], else: [] }
    case 'random':
      return {
        type: 'random',
        options: [
          { weight: 50, label: 'A', effects: [] },
          { weight: 50, label: 'B', effects: [] },
        ],
      }
    case 'roll':
      return { type: 'roll', label: 'Check', chance: { base: 50 }, success: [], failure: [] }
    case 'bind':
      return { type: 'bind', target: { type: 'select', pick: 'random', from: 'group' }, as: 'someone' }
    case 'minigame':
      return { type: 'minigame', game: { kind: 'timing', speed: 1, zone: 18, tries: 3, needed: 2 }, success: [], failure: [], start: 'ready' }
    default:
      return { type: 'message', text: '' }
  }
}

/** Bindings available to block i: everything bound (as) before it, including inside earlier nested blocks. */
function bindingsBefore(list: Effect[], i: number, outer: string[]): string[] {
  const out = new Set(outer)
  const walk = (es: Effect[]) => {
    for (const e of es) {
      if (e.as) out.add(e.as)
      if (e.type === 'if') walk([...e.then, ...(e.else ?? [])])
      if (e.type === 'random') e.options.forEach((o) => walk(o.effects))
      if (e.type === 'roll' || e.type === 'minigame') walk([...e.success, ...(e.failure ?? [])])
    }
  }
  walk(list.slice(0, i))
  return [...out]
}

export function EffectListEditor({ value, onChange, emptyText = 'Nothing happens.' }: { value: Effect[] | undefined; onChange: (v: Effect[] | undefined) => void; emptyText?: string }) {
  const ctx = useLogic()
  const list = value ?? []
  const [open, setOpen] = useState<number | undefined>()
  const [adding, setAdding] = useState(false)
  const names = namesFor(ctx.adventure)
  const set = (next: Effect[]) => onChange(next.length ? next : undefined)
  const a = ctx.adventure
  const firsts = {
    item: a.items[0]?.id ?? '',
    tag: a.tags.find((t) => !t.system)?.id ?? a.tags[0]?.id ?? '',
    stat: a.stats[0]?.id ?? '',
    node: a.nodes[0]?.id ?? '',
    pool: a.pools[0]?.id ?? '',
    lore: a.lore?.[0]?.id ?? '',
    currency: a.currencies?.[0]?.id ?? '',
  }
  return (
    <div className="effects">
      {list.length === 0 && <div className="hint">{emptyText}</div>}
      {list.map((e, i) => (
        <LogicContext.Provider key={i} value={{ ...ctx, bindings: bindingsBefore(list, i, ctx.bindings) }}>
          <div className={`block${open === i ? ' open' : ''}`}>
            <div className="block-head" onClick={() => setOpen(open === i ? undefined : i)}>
              <span className="block-num">{i + 1}</span>
              <span className="block-sum">
                {summarizeEffect(e, names)}
                {e.as && e.type !== 'bind' ? ` → remember as "${e.as}"` : ''}
              </span>
              <span className="block-tools" onClick={(ev) => ev.stopPropagation()}>
                <button className="btn small ghost" title="Move up" disabled={i === 0} onClick={() => set(swap(list, i, i - 1))}>
                  ↑
                </button>
                <button className="btn small ghost" title="Move down" disabled={i === list.length - 1} onClick={() => set(swap(list, i, i + 1))}>
                  ↓
                </button>
                <button className="btn small ghost" title="Duplicate" onClick={() => set([...list.slice(0, i + 1), structuredClone(e), ...list.slice(i + 1)])}>
                  ⧉
                </button>
                <button className="btn small ghost danger" title="Delete" onClick={() => (set(list.filter((_, k) => k !== i)), setOpen(undefined))}>
                  ✕
                </button>
              </span>
            </div>
            {open === i && (
              <div className="block-body">
                <EffectForm value={e} onChange={(n) => set(list.map((x, k) => (k === i ? n : x)))} />
              </div>
            )}
          </div>
        </LogicContext.Provider>
      ))}
      {adding ? (
        <div className="add-menu">
          {MENU.map((g) => (
            <div key={g.group}>
              <div className="add-group">{g.group}</div>
              <div className="add-items">
                {g.items.map((it) => (
                  <button
                    key={it.type}
                    className="btn small"
                    onClick={() => {
                      set([...list, defaultEffect(it.type, firsts)])
                      setOpen(list.length)
                      setAdding(false)
                    }}
                  >
                    {it.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div>
            <div className="add-group">Recipes</div>
            <div className="add-items">
              {RECIPES.map((r) => (
                <button
                  key={r.id}
                  className="btn small ghost"
                  title={r.description}
                  onClick={() => {
                    set([...list, ...r.build(a)])
                    setOpen(list.length)
                    setAdding(false)
                  }}
                >
                  ★ {r.name}
                </button>
              ))}
            </div>
          </div>
          <button className="btn small ghost" onClick={() => setAdding(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <button className="btn small" onClick={() => setAdding(true)}>
          + Add
        </button>
      )}
    </div>
  )
}

function swap<T>(arr: T[], i: number, j: number): T[] {
  const a = [...arr]
  ;[a[i], a[j]] = [a[j], a[i]]
  return a
}

const CATS_HINT = 'Categories let items/tags react, e.g. curse, fire, poison'

/** Form for one block. */
export function EffectForm({ value: e, onChange }: { value: Effect; onChange: (e: Effect) => void }) {
  const lctx = useLogic()
  const set = (patch: Partial<Effect>) => onChange({ ...e, ...patch } as Effect)
  const asField = <Txt label="Remember as" value={e.as} placeholder="(optional name, e.g. victim)" onChange={(v) => set({ as: v.trim() ? v.trim().replace(/\s+/g, '-') : undefined })} />
  const cats = (
    <Txt
      label="Categories"
      value={(e.categories ?? []).join(', ')}
      placeholder={CATS_HINT}
      onChange={(v) =>
        set({
          categories: v
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean).length
            ? v
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            : undefined,
        })
      }
    />
  )
  switch (e.type) {
    case 'giveItem':
    case 'removeItem':
      return (
        <>
          <Pick kind="item" label="Item" value={e.itemId} onChange={(itemId) => set({ itemId })} />
          <AmountEditor label="How many" value={e.qty} onChange={(qty) => set({ qty })} noHp />
          <TargetPicker value={e.target} onChange={(target) => set({ target })} label={e.type === 'giveItem' ? 'To' : 'From'} />
          {asField}
          {cats}
        </>
      )
    case 'damage':
    case 'heal':
      return (
        <>
          <TargetPicker value={e.target} onChange={(target) => set({ target })} />
          <AmountEditor value={e.amount} onChange={(amount) => set({ amount })} />
          {asField}
          {cats}
        </>
      )
    case 'revive':
      return (
        <>
          <TargetPicker value={e.target} onChange={(target) => set({ target })} />
          <AmountEditor label="Back with HP" value={e.hp} onChange={(hp) => set({ hp })} />
          {asField}
        </>
      )
    case 'addTag':
    case 'removeTag':
    case 'toggleTag':
      return (
        <>
          <Pick kind="tag" label="Tag" value={e.tagId} onChange={(tagId) => set({ tagId })} />
          <TargetPicker value={e.target} onChange={(target) => set({ target })} holders />
          {e.type === 'addTag' && !!lctx.adventure.tags.find((t) => t.id === e.tagId)?.hasValue && <Num label="Value" value={e.value} onChange={(v) => set({ value: v ?? undefined })} />}
          {asField}
          {cats}
        </>
      )
    case 'modifyTag':
      return (
        <>
          <Pick kind="tag" label="Tag" value={e.tagId} onChange={(tagId) => set({ tagId })} />
          <TargetPicker value={e.target} onChange={(target) => set({ target })} holders />
          <AmountEditor label="Add" value={e.add} onChange={(add) => set({ add })} noHp />
        </>
      )
    case 'modifyStat':
    case 'setStat':
      return (
        <>
          <Pick kind="stat" label="Stat" value={e.statId} onChange={(statId) => set({ statId })} />
          <TargetPicker value={e.target} onChange={(target) => set({ target })} />
          {e.type === 'modifyStat' ? (
            <AmountEditor label="Add" value={e.add} onChange={(add) => set({ add })} noHp />
          ) : (
            <AmountEditor label="Set to" value={e.value} onChange={(value) => set({ value })} noHp />
          )}
          {asField}
        </>
      )
    case 'giveMoney':
    case 'takeMoney':
      return (
        <>
          <Pick kind="currency" label="Currency" value={e.currencyId} onChange={(currencyId) => set({ currencyId })} />
          <AmountEditor value={e.amount} onChange={(amount) => set({ amount })} noHp />
          <TargetPicker value={e.target} onChange={(target) => set({ target })} label={e.type === 'giveMoney' ? 'To' : 'From'} />
        </>
      )
    case 'removeTaggedItems':
      return (
        <>
          <Pick kind="tag" label="Items tagged" value={e.tagId} onChange={(tagId) => set({ tagId })} />
          <AmountEditor label="How many" value={e.qty} onChange={(qty) => set({ qty })} noHp />
          <TargetPicker value={e.target} onChange={(target) => set({ target })} label="From" />
        </>
      )
    case 'transferItem':
      return (
        <>
          <Pick kind="item" label="Item" value={e.itemId} onChange={(itemId) => set({ itemId })} />
          <AmountEditor label="How many" value={e.qty} onChange={(qty) => set({ qty })} noHp />
          <TargetPicker value={e.from} onChange={(from) => set({ from })} label="From" />
          <TargetPicker value={e.to} onChange={(to) => set({ to })} label="To" />
        </>
      )
    case 'bind':
      return (
        <>
          <TargetPicker value={e.target} onChange={(target) => set({ target })} />
          <Txt label="Remember as" value={e.as} onChange={(v) => set({ as: v.trim().replace(/\s+/g, '-') || 'someone' })} />
          <div className="hint">Later blocks can target "someone remembered earlier", and text can use {'{name.name}'}.</div>
        </>
      )
    case 'message':
      return (
        <>
          <label className="field">
            <span>Text (players see this)</span>
            <textarea value={e.text} onChange={(ev) => set({ text: ev.target.value })} placeholder="e.g. A stone clips {victim.name}." />
          </label>
          <label className="check">
            <input type="checkbox" checked={e.popup !== undefined} onChange={(ev) => set({ popup: ev.target.checked ? '' : undefined })} /> Show it as a pop-up card (so nobody misses it)
          </label>
          {e.popup !== undefined && <Txt label="Pop-up title" value={e.popup} placeholder="e.g. The door" onChange={(popup) => set({ popup })} />}
        </>
      )
    case 'whisper':
      return (
        <>
          <TargetPicker value={e.target} onChange={(target) => set({ target })} />
          <label className="field">
            <span>Whisper (only their player sees this)</span>
            <textarea value={e.text} onChange={(ev) => set({ text: ev.target.value })} placeholder="e.g. The real word is ‘ashes’. Don't trust him." />
          </label>
          <Txt label="Everyone else sees" value={e.cover} placeholder="(default: {name} hears something meant only for them.)" wide onChange={(v) => set({ cover: v || undefined })} />
          {asField}
        </>
      )
    case 'revealLore':
      return (
        <>
          <Pick kind="lore" label="Lore" value={e.loreId} onChange={(loreId) => set({ loreId })} />
          <label className="inline">
            <input type="checkbox" checked={e.show !== false} onChange={(ev) => set({ show: ev.target.checked ? undefined : false })} />
            <span>show the text now</span>
          </label>
        </>
      )
    case 'gotoNode':
      return (
        <>
          <Pick kind="node" label="Scene" value={e.nodeId} onChange={(nodeId) => set({ nodeId })} />
          <Sel
            label="Who moves"
            value={e.group ?? 'active'}
            options={[
              { value: 'active', label: 'this group' },
              { value: 'all', label: 'every group' },
            ]}
            onChange={(group) => set({ group: group === 'active' ? undefined : group })}
          />
          <div className="hint">Happens after the rest of this logic finishes. In a choice, this replaces where the choice goes.</div>
        </>
      )
    case 'triggerEncounter':
      return (
        <>
          <Pick kind="pool" label="Pool" value={e.poolId} allowEmpty="(specific encounter below)" onChange={(v) => set({ poolId: v || undefined })} />
          <Pick kind="entry" label="Or exactly" value={e.entryId} allowEmpty="(random from the pool)" onChange={(v) => set({ entryId: v || undefined })} />
        </>
      )
    case 'teleport':
      return (
        <>
          <TargetPicker value={e.target} onChange={(target) => set({ target })} />
          <Pick kind="node" label="To" value={e.nodeId} onChange={(nodeId) => set({ nodeId })} />
          {asField}
        </>
      )
    case 'placeThing':
      return (
        <>
          <Sel
            label="Put"
            value={e.kind}
            options={[
              { value: 'item', label: 'an item' },
              { value: 'lore', label: 'a lore note' },
            ]}
            onChange={(kind) => set({ kind, thingId: '' })}
          />
          <Pick kind={e.kind === 'item' ? 'item' : 'lore'} value={e.thingId} onChange={(thingId) => set({ thingId })} />
          <Pick kind="node" label="In room" value={e.nodeId} allowEmpty="(random from list)" onChange={(v) => set({ nodeId: v || undefined })} />
          <Txt label="Label players see" value={e.label} placeholder="e.g. A glint in the mud" onChange={(v) => set({ label: v || undefined })} />
          {e.kind === 'item' && (
            <label className="inline">
              <input type="checkbox" checked={!!e.from} onChange={(ev) => set({ from: ev.target.checked ? 'actingCharacter' : undefined })} />
              <span>take it from someone first</span>
            </label>
          )}
          {e.from && <TargetPicker value={e.from} onChange={(from) => set({ from })} label="From" />}
        </>
      )
    case 'endGame':
      return <Pick kind="node" label="Ending scene" value={e.endingNodeId} allowEmpty="(just end)" onChange={(v) => set({ endingNodeId: v || undefined })} />
    case 'if':
      return (
        <>
          <div className="branch-label">If</div>
          <ConditionEditor value={e.when} onChange={(when) => set({ when })} />
          <div className="branch-label">Then</div>
          <div className="branch">
            <EffectListEditor value={e.then} onChange={(then) => set({ then: then ?? [] })} />
          </div>
          <div className="branch-label">Otherwise</div>
          <div className="branch">
            <EffectListEditor value={e.else} onChange={(els) => set({ else: els })} />
          </div>
        </>
      )
    case 'random':
      return (
        <>
          {e.options.map((o, k) => (
            <div key={k} className="branch">
              <div className="inline">
                <Txt value={o.label} placeholder={`Option ${k + 1}`} onChange={(label) => set({ options: e.options.map((x, j) => (j === k ? { ...x, label: label || undefined } : x)) })} />
                <span>weight</span>
                <Num value={o.weight} min={0} onChange={(weight) => set({ options: e.options.map((x, j) => (j === k ? { ...x, weight } : x)) })} />
                <button className="btn small ghost danger" disabled={e.options.length <= 1} onClick={() => set({ options: e.options.filter((_, j) => j !== k) })}>
                  ✕
                </button>
              </div>
              <EffectListEditor value={o.effects} onChange={(effects) => set({ options: e.options.map((x, j) => (j === k ? { ...x, effects: effects ?? [] } : x)) })} />
              <details>
                <summary className="hint">weight modifiers</summary>
                <ModifierList value={o.modifiers} unit="" onChange={(modifiers) => set({ options: e.options.map((x, j) => (j === k ? { ...x, modifiers } : x)) })} />
              </details>
            </div>
          ))}
          <button className="btn small" onClick={() => set({ options: [...e.options, { weight: 10, effects: [] }] })}>
            + option
          </button>
        </>
      )
    case 'roll':
      return (
        <>
          <Txt label="Name" value={e.label} placeholder="e.g. Dodge the trap" onChange={(label) => set({ label: label || undefined })} />
          <ChanceEditor value={e.chance} onChange={(chance) => set({ chance })} />
          <div className="inline">
            <span>Say</span>
            <Txt value={e.words?.[0]} placeholder="success" onChange={(w) => set({ words: w || e.words?.[1] ? [w || 'success', e.words?.[1] ?? 'failure'] : undefined })} />
            <span>/</span>
            <Txt value={e.words?.[1]} placeholder="failure" onChange={(w) => set({ words: w || e.words?.[0] ? [e.words?.[0] ?? 'success', w || 'failure'] : undefined })} />
          </div>
          <div className="branch-label">✓ On success</div>
          <div className="branch">
            <EffectListEditor value={e.success} onChange={(success) => set({ success: success ?? [] })} />
          </div>
          <div className="branch-label">✗ On failure</div>
          <div className="branch">
            <EffectListEditor value={e.failure} onChange={(failure) => set({ failure })} />
          </div>
        </>
      )
    case 'minigame':
      return (
        <>
          <Txt label="Prompt" value={e.label} placeholder="e.g. Pick the lock!" onChange={(label) => set({ label: label || undefined })} />
          <label className="check">
            <input type="checkbox" checked={!!e.everyone} onChange={(ev) => set({ everyone: ev.target.checked || undefined })} /> Everyone in the group plays it, one after another (success only if all of them succeed)
          </label>
          {!e.everyone && <TargetPicker value={e.player ?? 'actingCharacter'} onChange={(player) => set({ player })} label="Who plays" />}
          <Num label="Damage to each player who fails (blank = none)" value={e.failDamage} min={0} onChange={(n) => set({ failDamage: n || undefined })} />
          <MinigameSpecEditor value={e.game} onChange={(game) => set({ game })} />
          <Sel
            label="Starts"
            value={e.start ?? 'now'}
            options={[
              { value: 'now', label: 'Right away' },
              { value: 'ready', label: 'When the player taps Start (time to read first)' },
              { value: 'dm', label: 'When the DM starts it' },
            ]}
            onChange={(start) => set({ start: start === 'now' ? undefined : start })}
          />
          <div className="branch-label">✓ On success</div>
          <div className="branch">
            <EffectListEditor value={e.success} onChange={(success) => set({ success: success ?? [] })} />
          </div>
          <div className="branch-label">✗ On failure</div>
          <div className="branch">
            <EffectListEditor value={e.failure} onChange={(failure) => set({ failure })} />
          </div>
          <div className="hint">It shows up on the phone of whoever controls that character (or on this screen). The DM can always pass or fail it.</div>
        </>
      )
    default:
      return <div className="hint">This block type can only be edited as JSON.</div>
  }
}
