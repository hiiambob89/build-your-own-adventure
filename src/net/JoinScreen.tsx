/**
 * #/join/CODE — the phone side. Join with a name, claim a character, then play:
 * the scene, your choices (sent to the DM), your turn in fights, your character sheet, and the dungeon map.
 */
import { useEffect, useMemo, useState } from 'react'
import type { Action } from '../schema'
import { CombatPanel } from '../player/components/Combat'
import { MinigameGame, MinigameWaiting } from '../minigames/MinigamePlayer'
import { ChoiceList } from '../player/components/Choices'
import { VotePanel, choiceVotes } from './Votes'
import { DungeonMap } from '../player/components/DungeonMap'
import { InputPrompt, ShopPanel } from '../player/components/Panels'
import { NameYourCharacter, PartyPanel } from '../player/components/Party'
import { EndingCard, Narration, SceneCard } from '../player/components/Scene'
import { buildView, type PlayView } from '../player/viewModel'
import { CreateCharacterForm } from '../player/components/CreateCharacter'
import { forgetJoin, recentlyIn, useClient } from './client'
import { useMood } from '../player/mood'
import { hasTriggerWords } from '../player/commandsUi'
import { PlayerWhispers } from './Whispers'
import { decodeTurn, normalizeCode } from './transport'

function codeFromHash(): string {
  const m = location.hash.match(/#\/join\/([A-Za-z0-9-]+)/)
  return m ? normalizeCode(m[1]) : ''
}
/** TURN relay settings from the join link (#/join/CODE?t=…), if the DM set one up. */
function turnFromHash() {
  const q = location.hash.split('?')[1]
  return decodeTurn(q ? new URLSearchParams(q).get('t') : undefined)
}

export function JoinScreen() {
  const c = useClient()
  const [code, setCode] = useState(codeFromHash)
  const [name, setName] = useState(c.name)
  useEffect(() => () => useClient.getState().leave(), [])
  // came back to the same room (reload, phone locked, tab dropped): rejoin without asking
  useEffect(() => {
    const st = useClient.getState()
    if (st.status === 'idle' && code.length === 6 && name.trim() && recentlyIn(code)) void st.join(code, name.trim(), { turn: turnFromHash() })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (c.status === 'idle' || c.status === 'error' || c.status === 'kicked')
    return (
      <div className="join card">
        <h2>Join a game</h2>
        {c.status === 'kicked' && <p className="member-sub">{c.notice}</p>}
        {c.error && (
          <p className="member-sub" style={{ color: 'var(--danger)' }}>
            {c.error}
          </p>
        )}
        <label className="field">
          <span>Room code (on the DM’s screen)</span>
          <input aria-label="Room code" value={code} onChange={(e) => setCode(normalizeCode(e.target.value))} placeholder="ABC234" autoCapitalize="characters" inputMode="text" />
        </label>
        <label className="field">
          <span>Your name</span>
          <input aria-label="Your name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Alex" />
        </label>
        <button className="btn primary" disabled={code.length !== 6 || !name.trim()} onClick={() => c.join(code, name.trim(), { turn: turnFromHash() })}>
          Join
        </button>
      </div>
    )
  if (c.status !== 'joined' || !c.adventure || !c.run)
    return (
      <div className="join card">
        <h2>Connecting to room {c.code}…</h2>
        <p className="member-sub">{c.notice ?? 'Looking for the DM. Make sure they pressed “Let players join”.'}</p>
        {c.error && (
          <p className="member-sub" style={{ color: 'var(--danger)' }}>
            {c.error}
          </p>
        )}
        <button className="btn small ghost" onClick={() => (forgetJoin(), c.leave())}>
          Cancel
        </button>
      </div>
    )
  return <Phone />
}

function Phone() {
  const c = useClient()
  const adventure = c.adventure!
  const run = c.run!
  const mine = c.mine()
  // the host's game runs in DM mode; a phone must see what players see (no odds, no hidden choices)
  const view = useMemo(() => buildView(adventure, { ...run, mode: 'normal' }, mine), [adventure, run, mine])
  useMood(adventure.settings.mood)
  const act = (a: Action) => c.act(a)

  if (!mine.length) return <PickCharacter view={view} />

  const myView: PlayView = {
    ...view,
    party: view.party.filter((p) => mine.includes(p.id)),
    actions: view.actions
      .map((v) => ({ ...v, allowedActorIds: (v.allowedActorIds.length ? v.allowedActorIds : view.party.map((p) => p.id)).filter((id) => mine.includes(id)) }))
      .filter((v) => v.allowedActorIds.length > 0 && !v.hiddenFromPlayers),
    explore: view.explore
      .map((v) => ({ ...v, allowedActorIds: (v.allowedActorIds.length ? v.allowedActorIds : view.party.map((p) => p.id)).filter((id) => mine.includes(id)) }))
      .filter((v) => v.allowedActorIds.length > 0 && !v.hiddenFromPlayers),
    combat: view.combat && { ...view.combat, heroes: view.combat.heroes.filter((h) => mine.includes(h.id)), enemies: view.combat.enemies },
  }
  const choose = (choiceId: string, actorIds?: string[], itemId?: string) => {
    const v = [...myView.actions, ...myView.explore].find((x) => x.choice.id === choiceId)
    act({ type: 'takeChoice', choiceId, actorIds: actorIds?.length ? actorIds : (v?.allowedActorIds ?? mine).slice(0, Math.max(1, v?.minActors ?? 1)), ...(itemId ? { itemId } : {}) })
  }
  const myActor = mine.find((id) => run.currentActorIds.includes(id)) ?? mine[0]
  const askingMe = run.pendingInput?.kind === 'chooseTarget' && run.pendingInput.by !== 'dm' && mine.includes(run.currentActorIds[0])
  const showOdds = adventure.settings.defaultShowOdds === 'shown'

  return (
    <div className="phone">
      {adventure.settings.playersNameCharacters &&
        myView.party
          .filter((p) => !p.named)
          .slice(0, 1)
          .map((p) => <NameYourCharacter key={p.id} c={p} onName={(name) => act({ type: 'renameCharacter', characterId: p.id, name })} />)}
      {view.ending ? <EndingCard view={view} /> : <SceneCard view={view} canContinue={false} onContinue={() => {}} />}
      <Narration view={view} />
      {c.notice && <div className="phone-notice">{c.notice}</div>}
      {c.lobby && <VotePanel lobby={c.lobby} me={c.clientId} onVote={c.vote} onTakeBack={c.cancelProposal} />}
      {view.minigame &&
        (() => {
          const mg = view.minigame
          // everyone-at-once games: each of my characters still to play gets the game here, one after another
          const seat = mg.seats.find((x) => mine.includes(x.playerId) && !x.done)
          if (seat)
            return (
              <MinigameGame
                key={seat.playerId}
                mg={{ ...mg, prompt: seat.prompt, playerName: seat.playerName }}
                hasDm={run.mode === 'dm'}
                onResult={(success, score) => act({ type: 'minigameResult', resumeToken: mg.resumeToken, success, score, ...(mg.playerIds ? { playerId: seat.playerId } : {}) })}
              />
            )
          const left = mg.seats.filter((x) => !x.done).map((x) => x.playerName)
          return mg.playerIds ? (
            <div className="card minigame waiting floating" aria-label="Mini-game in progress">
              <h3>🎮 {mg.prompt}</h3>
              <p className="member-sub">Waiting for {left.join(', ')} to finish…</p>
            </div>
          ) : (
            <MinigameWaiting mg={mg} dm={false} where="" onResult={() => {}} />
          )
        })()}
      {myView.combat ? (
        <CombatPanel combat={myView.combat} dm={false} showOdds={showOdds} disabled={false} dispatch={act} />
      ) : (
        <ChoiceList
          view={myView}
          dm={false}
          disabled={!!run.pendingInput}
          onChoose={choose}
          onTake={(placementId) => act({ type: 'takePlacement', placementId })}
          votes={choiceVotes(c.lobby, c.clientId)}
          onCommand={hasTriggerWords(adventure) ? (text) => act({ type: 'tryCommand', text, actorIds: [myActor].filter(Boolean) as string[] }) : undefined}
        />
      )}
      <PlayerWhispers me={c.clientId} whispers={c.whispers} unread={c.unread} onSend={c.noteToDm} onRead={c.markRead} />
      {view.dungeonMap && (
        <div className="card">
          <DungeonMap map={view.dungeonMap} />
        </div>
      )}
      <PartyPanel view={myView} dispatch={act} disabled={false} canRename={adventure.settings.playersNameCharacters ? (id) => mine.includes(id) : undefined} />
      <ShopPanel view={myView} dispatch={act} disabled={false} />
      {askingMe && (
        <InputPrompt key={view.pendingInput?.resumeToken} view={view} dm={false} onAnswer={(ids) => act({ type: 'provideInput', resumeToken: run.pendingInput!.resumeToken, characterIds: ids })} />
      )}
      <div className="member-sub" style={{ textAlign: 'center', margin: '12px 0' }}>
        Room {c.code} · {c.name}{' '}
        <button className="btn small ghost" onClick={() => mine.forEach((id) => c.unclaim(id))}>
          Switch character
        </button>{' '}
        <button className="btn small ghost" onClick={() => confirm('Leave this game?') && (forgetJoin(), c.leave())}>
          Leave
        </button>
      </div>
    </div>
  )
}

function PickCharacter({ view }: { view: PlayView }) {
  const c = useClient()
  const [making, setMaking] = useState(false)
  const canMake = !!c.adventure?.settings.allowPlayerCharacterCreation
  if (making && c.adventure)
    return (
      <div className="join card">
        <h2>New character</h2>
        <CreateCharacterForm adventure={c.adventure} onCancel={() => setMaking(false)} onCreate={(n) => (c.createCharacter(n), setMaking(false))} />
      </div>
    )
  const claims = c.lobby?.claims ?? {}
  const player = (clientId: string) => c.lobby?.players.find((p) => p.clientId === clientId)?.name ?? 'someone'
  return (
    <div className="join card">
      <h2>Who are you playing?</h2>
      <div className="party">
        {view.party.map((p) => {
          const taken = claims[p.id] && claims[p.id] !== c.clientId
          return (
            <button key={p.id} className="btn choice pick-char" disabled={!!taken || p.dead} onClick={() => c.claim(p.id)}>
              <span className="pick-main">
                <span>
                  <b>{p.name}</b> {p.className ? `· ${p.className}` : ''}
                </span>
                <span className="member-sub">{taken ? `played by ${player(claims[p.id])}` : p.hp ? `HP ${p.hp.current}/${p.hp.max}` : ''}</span>
              </span>
              {c.adventure?.characters.find((d) => d.id === p.id)?.description && <span className="pick-desc">{c.adventure.characters.find((d) => d.id === p.id)!.description}</span>}
              {p.stats.length > 0 && (
                <span className="pick-stats">
                  {p.stats.map((s) => (
                    <span key={s.id}>
                      {s.name} <b>{s.value}</b>
                    </span>
                  ))}
                </span>
              )}
            </button>
          )
        })}
      </div>
      {canMake && (
        <button className="btn" onClick={() => setMaking(true)}>
          ➕ Make a new character
        </button>
      )}
      {!view.party.length && !canMake && <p className="member-sub">This adventure has no characters yet. Ask the DM to add one for you.</p>}
    </div>
  )
}
