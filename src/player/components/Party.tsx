import { useState } from 'react'
import type { Action } from '../../schema'
import type { CharacterView, PlayView } from '../viewModel'

interface Props {
  view: PlayView
  dispatch: (a: Action) => void
  disabled: boolean
  canRename?: (id: string) => boolean // players name their own characters
}

function Items({ c, view, dispatch, disabled, items }: Props & { c?: CharacterView; items: CharacterView['items'] }) {
  const [giving, setGiving] = useState<string>()
  const owner = c ?? view.party.find((p) => p.acting)
  if (!items.length) return null
  const others = view.party.filter((p) => c && p.id !== c.id && p.groupId === c.groupId && !p.dead)
  return (
    <div className="items">
      {items.map((it) => (
        <div className="item-row" key={it.id}>
          <span className="name">
            {it.qty > 1 ? `${it.qty}× ` : ''}
            {it.name}
          </span>
          {it.readable && owner && (
            <button className="btn small ghost" disabled={disabled} onClick={(e) => (e.stopPropagation(), dispatch({ type: 'readItem', characterId: owner.id, itemId: it.id }))}>
              Read
            </button>
          )}
          {it.usable && owner && (
            <button className="btn small" disabled={disabled || owner.dead} onClick={(e) => (e.stopPropagation(), dispatch({ type: 'useItem', characterId: owner.id, itemId: it.id }))}>
              Use
            </button>
          )}
          {c && others.length > 0 && (
            <button className="btn small ghost" disabled={disabled} onClick={(e) => (e.stopPropagation(), setGiving(giving === it.id ? undefined : it.id))}>
              Give
            </button>
          )}
          {giving === it.id &&
            others.map((o) => (
              <button
                key={o.id}
                className="btn small"
                onClick={(e) => {
                  e.stopPropagation()
                  setGiving(undefined)
                  dispatch({ type: 'transferItem', fromCharacterId: c!.id, toCharacterId: o.id, itemId: it.id, qty: 1 })
                }}
              >
                → {o.name}
              </button>
            ))}
        </div>
      ))}
    </div>
  )
}

export function PartyPanel(props: Props) {
  const { view, dispatch, disabled } = props
  if (!view.party.length) return null
  const active = view.groups.find((g) => g.active)?.id
  return (
    <section className={`card${view.combat ? ' party-compact' : ''}`} aria-label="Party">
      <h3>Party{view.combat ? ' · in a fight' : ''}</h3>
      {view.party.filter((c) => !c.dead).length > 1 && <div className="member-sub hint-line">Tap a character to choose who acts next.</div>}
      {view.purse && view.purse.length > 0 && <div className="member-sub">Purse: {view.purse.map((m) => m.label).join(', ')}</div>}
      <div className="party">
        {view.party.map((c) => {
          const here = c.groupId === active
          const low = c.hp && c.hp.current <= c.hp.max / 3
          return (
            <div
              key={c.id}
              className={`member${c.acting ? ' acting' : ''}${c.dead ? ' dead' : ''}`}
              onClick={() => here && !disabled && dispatch({ type: 'setActingCharacter', characterId: c.id })}
              title={here ? 'Click to make this character act' : 'In another group'}
            >
              <div className="member-head">
                <span className="member-name">
                  {c.name} {c.acting && <span className="chip skill">acting</span>}
                  {props.canRename?.(c.id) && <RenameButton name={c.name} onRename={(name) => dispatch({ type: 'renameCharacter', characterId: c.id, name })} />}
                </span>
                <span className="member-sub">
                  {c.className}
                  {c.ghost ? ' · ghost' : c.dead ? ' · dead' : ''}
                  {!here ? ' · elsewhere' : ''}
                </span>
              </div>
              {c.hp && (
                <>
                  <div className={`hpbar${low ? ' low' : ''}`} aria-label={`HP ${c.hp.current} of ${c.hp.max}`}>
                    <div style={{ width: `${(c.hp.current / c.hp.max) * 100}%` }} />
                  </div>
                  <div className="member-sub">
                    HP {c.hp.current}/{c.hp.max}
                    {c.money.length > 0 && ` · ${c.money.map((m) => m.label).join(', ')}`}
                  </div>
                </>
              )}
              {c.stats.length > 0 && (
                <div className="stats">
                  {c.stats.map((s) => (
                    <span key={s.id} title={s.value !== s.base ? `${s.base} base` : undefined}>
                      {s.name.slice(0, 3).toUpperCase()} <b>{s.value}</b>
                    </span>
                  ))}
                </div>
              )}
              {c.tags.length > 0 && (
                <div className="enemies">
                  {c.tags.map((t) => (
                    <span key={t.id} className={`chip ${t.kind}`}>
                      {t.name}
                      {t.value !== undefined ? ` ${t.value}` : ''}
                    </span>
                  ))}
                </div>
              )}
              <Items {...props} c={c} items={c.items} />
            </div>
          )
        })}
      </div>
      {view.sharedItems && view.sharedItems.length > 0 && (
        <>
          <h3 style={{ marginTop: 12 }}>Shared items</h3>
          <Items {...props} items={view.sharedItems} />
        </>
      )}
    </section>
  )
}

export function GroupsPanel({ view, dispatch, disabled, canSplit }: Props & { canSplit: boolean }) {
  const [splitting, setSplitting] = useState(false)
  const [sel, setSel] = useState<string[]>([])
  const active = view.groups.find((g) => g.active)
  const members = view.party.filter((c) => c.groupId === active?.id)
  if (view.groups.length < 2 && !canSplit) return null
  return (
    <section className="card" aria-label="Groups">
      <h3>Groups</h3>
      {view.groups.length > 1 && (
        <ul className="list-plain">
          {view.groups.map((g) => (
            <li key={g.id}>
              <button className={`btn small${g.active ? ' primary' : ''}`} disabled={disabled || g.active} onClick={() => dispatch({ type: 'switchGroup', groupId: g.id })}>
                {g.names.join(', ')} — {g.nodeTitle}
              </button>
            </li>
          ))}
        </ul>
      )}
      {canSplit && members.length > 1 && !splitting && (
        <button className="btn small" onClick={() => (setSel([]), setSplitting(true))} disabled={disabled}>
          Split the party…
        </button>
      )}
      {splitting && (
        <div className="actor-picker">
          <span>Who splits off?</span>
          {members.map((m) => (
            <label key={m.id}>
              <input type="checkbox" checked={sel.includes(m.id)} onChange={(e) => setSel(e.target.checked ? [...sel, m.id] : sel.filter((x) => x !== m.id))} />
              {m.name}
            </label>
          ))}
          <button
            className="btn small primary"
            disabled={!sel.length || sel.length >= members.length}
            onClick={() => {
              setSplitting(false)
              dispatch({ type: 'splitParty', characterIds: sel })
            }}
          >
            Split
          </button>
          <button className="btn small ghost" onClick={() => setSplitting(false)}>
            Cancel
          </button>
        </div>
      )}
    </section>
  )
}

/** A small ✎ that turns into a name field. */
export function RenameButton({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(name)
  if (!editing)
    return (
      <button className="btn small ghost rename" aria-label={`Rename ${name}`} onClick={(e) => (e.stopPropagation(), setText(name), setEditing(true))}>
        ✎
      </button>
    )
  const save = () => {
    if (text.trim()) onRename(text)
    setEditing(false)
  }
  return (
    <span className="rename-form" onClick={(e) => e.stopPropagation()}>
      <input aria-label="Character name" value={text} maxLength={24} autoFocus onChange={(e) => setText(e.target.value)} onKeyDown={(e) => (e.key === 'Enter' ? save() : e.key === 'Escape' ? setEditing(false) : undefined)} />
      <button className="btn small primary" onClick={save}>
        Save
      </button>
    </span>
  )
}

/** Phones: name your character before playing (when the adventure asks players to). */
export function NameYourCharacter({ c, onName }: { c: CharacterView; onName: (name: string) => void }) {
  const [text, setText] = useState('')
  return (
    <section className="card name-card" aria-label="Name your character">
      <h3>Name your character</h3>
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault()
          if (text.trim()) onName(text)
        }}
      >
        <input aria-label="Your character's name" value={text} maxLength={24} placeholder={c.name} autoFocus onChange={(e) => setText(e.target.value)} />
        <button className="btn primary" disabled={!text.trim()}>
          Done
        </button>
        <button type="button" className="btn ghost" onClick={() => onName(c.name)}>
          Keep “{c.name}”
        </button>
      </form>
    </section>
  )
}
