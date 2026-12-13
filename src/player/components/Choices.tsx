import { useState } from 'react'
import type { ChoiceView, PlacementView } from '../../engine'
import type { PlayView } from '../viewModel'

interface Props {
  view: PlayView
  dm: boolean
  disabled: boolean
  onChoose: (choiceId: string, actorIds?: string[], itemId?: string) => void
  onTake: (placementId: string) => void
  onCommand?: (text: string) => void // typed commands ("play piano"); only passed when the adventure has trigger words
  votes?: Record<string, { n: number; mine: boolean }> // hosted games: votes per choice id
}

function ChoiceButton({ v, n, view, dm, disabled, onChoose, votes }: { v: ChoiceView; n?: number } & Omit<Props, 'onTake' | 'onCommand'>) {
  const multi = v.maxActors > 1 || v.minActors > 1
  const [picking, setPicking] = useState(false)
  const pool = dm ? view.party.filter((c) => c.groupId === view.groups.find((g) => g.active)?.id).map((c) => c.id) : v.allowedActorIds
  const [sel, setSel] = useState<string[]>([])
  const name = (id: string) => view.party.find((c) => c.id === id)?.name ?? id
  const [pickingItem, setPickingItem] = useState(false)
  const click = () => {
    if (v.items) setPickingItem(true)
    else if (multi && pool.length > 1) {
      setSel(v.allowedActorIds.slice(0, v.minActors))
      setPicking(true)
    } else onChoose(v.choice.id)
  }
  const okCount = sel.length >= v.minActors && sel.length <= v.maxActors
  return (
    <div>
      <button className={`btn choice${votes?.[v.choice.id]?.mine ? ' voted' : ''}`} onClick={click} disabled={disabled || !v.enabled} title={v.lockedReason}>
        {n !== undefined && n < 9 && (
          <kbd className="key-hint" aria-hidden="true">
            {n + 1}
          </kbd>
        )}
        <span>
          {v.label}
          {v.leadsTo && <small className="leads-to">→ {v.leadsTo}</small>}
        </span>
        {v.secret ? (
          <span className="dm-lock">🤫 secret{v.choice.keywords?.length ? `: “${v.choice.keywords[0]}”` : ''}</span>
        ) : (
          v.hiddenFromPlayers && <span className="dm-lock">👁 hidden from players</span>
        )}
        {dm && !!v.choice.commands?.length && (
          <span className="dm-lock" title="Typed commands on this choice">
            ⌨ {v.choice.commands.map((c) => (c.keywords[0] ? `“${c.keywords[0]}”` : '…')).join(' · ')}
          </span>
        )}
        {v.lockedReason && !v.enabled && <span className="locked">🔒 {v.lockedReason}</span>}
        {v.lockedReason && v.enabled && dm && <span className="dm-lock">🔒 {v.lockedReason} (DM can bypass)</span>}
        {!!votes?.[v.choice.id]?.n && (
          <span className="vote-count" aria-label={`${votes[v.choice.id].n} vote${votes[v.choice.id].n === 1 ? '' : 's'}`}>
            {votes[v.choice.id].mine ? '✓ ' : ''}🗳 {votes[v.choice.id].n}
          </span>
        )}
        {v.odds && v.enabled && <span className={`odds ${v.odds.chance >= 66 ? 'good' : v.odds.chance >= 34 ? 'mid' : 'bad'}`}>{v.odds.chance}%</span>}
      </button>
      {pickingItem && v.items && (
        <div className="actor-picker item-picker" role="group" aria-label={`Use what for "${v.label}"`}>
          <span>Use what?</span>
          {v.items.length === 0 && <span className="hint">You aren't carrying anything.</span>}
          {v.items.map((it) => (
            <button
              key={it.id}
              className="btn small"
              onClick={() => {
                setPickingItem(false)
                onChoose(v.choice.id, undefined, it.id)
              }}
            >
              {it.name}
            </button>
          ))}
          <button className="btn small ghost" onClick={() => setPickingItem(false)}>
            Cancel
          </button>
        </div>
      )}
      {picking && (
        <div className="actor-picker" role="group" aria-label={`Who does "${v.choice.label}"`}>
          <span>Who? ({v.minActors === v.maxActors ? v.minActors : `${v.minActors}–${v.maxActors}`})</span>
          {pool.map((id) => (
            <label key={id}>
              <input type="checkbox" checked={sel.includes(id)} onChange={(e) => setSel(e.target.checked ? [...sel, id] : sel.filter((x) => x !== id))} />
              {name(id)}
            </label>
          ))}
          <button
            className="btn small primary"
            disabled={!okCount && !dm}
            onClick={() => {
              setPicking(false)
              onChoose(v.choice.id, sel)
            }}
          >
            Go
          </button>
          <button className="btn small ghost" onClick={() => setPicking(false)}>
            Cancel
          </button>
        </div>
      )}
    </div>
  )
}

export function ChoiceList(props: Props) {
  const { view } = props
  if (view.status !== 'playing' && view.status !== 'awaitingInput') return null
  return (
    <>
      {view.actions.length > 0 && (
        <section className="card" aria-label="Choices">
          <h3>What do you do?</h3>
          <div className="choices">
            {view.actions.map((v, i) => (
              <ChoiceButton key={v.choice.id} v={v} n={i} {...props} />
            ))}
          </div>
        </section>
      )}
      <LookAround {...props} />
      {props.onCommand && <CommandBox onCommand={props.onCommand} disabled={props.disabled} />}
    </>
  )
}

/** "Try something…": typed commands for things that aren't on the list. */
function CommandBox({ onCommand, disabled }: { onCommand: (text: string) => void; disabled: boolean }) {
  const [text, setText] = useState('')
  const send = () => {
    const t = text.trim()
    if (!t || disabled) return
    onCommand(t)
    setText('')
  }
  return (
    <section className="card command-box" aria-label="Typed commands">
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <input
          aria-label="Try something"
          placeholder="Try something… (e.g. look under the bed)"
          value={text}
          maxLength={200}
          onChange={(e) => setText(e.target.value)}
          disabled={disabled}
          autoComplete="off"
        />
        <button className="btn" type="submit" disabled={disabled || !text.trim()}>
          Try
        </button>
      </form>
    </section>
  )
}

function LookAround({ view, onTake, ...rest }: Props) {
  const things: PlacementView[] = view.placements
  if (!view.explore.length && !things.length) return null
  return (
    <section className="card" aria-label="Look around">
      <h3>Look around</h3>
      <div className="choices">
        {view.explore.map((v) => (
          <ChoiceButton key={v.choice.id} v={v} view={view} {...rest} />
        ))}
        {things.map((p) => (
          <button key={p.placementId} className="btn choice" onClick={() => onTake(p.placementId)} disabled={rest.disabled}>
            <span>Pick up: {p.label}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
