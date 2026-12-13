/**
 * The play screen, used for normal play (#/play) and DM mode (#/dm, with the DM column).
 */
import { CreateCharacterForm } from './components/CreateCharacter'
import { DungeonMap } from './components/DungeonMap'
import { CombatPanel } from './components/Combat'
import { MinigameGame, MinigameWaiting } from '../minigames/MinigamePlayer'
import { useHost } from '../net/host'
import { ProposalBanner } from '../net/ProposalBanner'
import { choiceVotes } from '../net/Votes'
import { useMood } from './mood'
import { hasTriggerWords } from './commandsUi'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Action } from '../schema'
import { ChoiceList } from './components/Choices'
import { InputPrompt, JournalPanel, ShopPanel } from './components/Panels'
import { GroupsPanel, PartyPanel } from './components/Party'
import { EndingCard, Narration, SceneCard } from './components/Scene'
import { DmPanel } from './dm/DmPanel'
import { usePlayer } from './store'
import { openChannel, type SyncMessage } from './sync'
import { buildView } from './viewModel'
import './play.css'

export function PlayScreen({ dm }: { dm: boolean }) {
  const { adventure, run, dispatch: raw, start } = usePlayer()
  const [creating, setCreating] = useState(false)
  const hostLive = useHost((h) => h.status === 'live')
  const claims = useHost((h) => h.lobby.claims)
  const players = useHost((h) => h.lobby.players)
  const lobby = useHost((h) => h.lobby)
  const view = useMemo(() => (adventure && run ? buildView(adventure, run) : undefined), [adventure, run])
  const actor = dm ? 'dm' : 'player'
  const dispatch = (a: Action) => raw(a, actor)

  // make sure the run's mode matches the screen
  useEffect(() => {
    if (run && (run.mode === 'dm') !== dm) raw({ type: 'dmSetMode', mode: dm ? 'dm' : 'normal' }, actor)
  }, [run, dm, raw, actor])

  // keep the TV display window in sync (DM and player screens both broadcast)
  const channel = useRef<ReturnType<typeof openChannel>>(undefined)
  const latest = useRef<SyncMessage | undefined>(undefined)
  useEffect(() => {
    channel.current = openChannel()
    const off = channel.current?.onMessage((m) => {
      if (m.type === 'request' && latest.current) channel.current?.post(latest.current)
      if (m.type === 'playerAction') {
        if (m.advance) raw({ type: 'advanceBeat' }, 'player')
        if (m.choiceId) raw({ type: 'takeChoice', choiceId: m.choiceId }, 'player')
      }
    })
    return () => {
      off?.()
      channel.current?.close()
    }
  }, [raw])
  useEffect(() => {
    if (!adventure || !run) return
    const msg: SyncMessage = { type: 'state', adventure, run, showOdds: adventure.settings.defaultShowOdds === 'shown', playersClick: false }
    latest.current = msg
    channel.current?.post(msg)
  }, [adventure, run])

  useMood(adventure?.settings.mood)
  // keyboard: 1–9 take a choice, Space/Enter continues
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || t.isContentEditable) return
      if (document.querySelector('[aria-label="Mini-game"]')) return
      if (/^[1-9]$/.test(e.key)) {
        const b = document.querySelectorAll<HTMLButtonElement>('[aria-label="Choices"] .btn.choice')[Number(e.key) - 1]
        if (b && !b.disabled) (e.preventDefault(), b.click())
      } else if ((e.key === ' ' || e.key === 'Enter') && t.tagName !== 'BUTTON') {
        const c = document.querySelector<HTMLButtonElement>('[aria-label="Scene"] .btn.primary')
        if (c && !c.disabled) (e.preventDefault(), c.click())
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  if (!adventure || !run || !view) {
    return (
      <div className="home">
        <p>No adventure is running.</p>
        <a className="btn primary" href="#/">
          Choose an adventure
        </a>
      </div>
    )
  }
  const waiting = run.status === 'awaitingInput'
  const node = view.node
  const canSplit = adventure.settings.partyMode === 'allowSplit' && (node.tags.some((t) => t.tagId === 'allow-split') || dm)

  return (
    <div className={`play${dm ? ' dm' : ''}`}>
      {dm && hostLive && <ProposalBanner />}
      <div className="col">
        {view.ending ? (
          <EndingCard view={view} onRestart={() => start(usePlayer.getState().source ?? adventure, { mode: run.mode })} />
        ) : (
          <SceneCard key={view.node.id} view={view} dm={dm} canContinue={!waiting} onContinue={() => dispatch({ type: 'advanceBeat' })} />
        )}
        <Narration view={view} dm={dm} />
        {view.minigame &&
          (() => {
            const mg = view.minigame
            const start = () => dispatch({ type: 'minigameStart', resumeToken: mg.resumeToken })
            const onPhone = (id: string) => {
              const owner = hostLive ? claims[id] : undefined
              return !!owner && !!players.find((p) => p.clientId === owner)?.online
            }
            const result = (playerId: string) => (success: boolean, score: number) => dispatch({ type: 'minigameResult', resumeToken: mg.resumeToken, success, score, ...(mg.playerIds ? { playerId } : {}) })
            const left = mg.seats.filter((x) => !x.done)
            // characters nobody is playing on a phone: played here, one after another
            const here = left.find((x) => !onPhone(x.playerId))
            const away = left.filter((x) => onPhone(x.playerId))
            return (
              <>
                {here && <MinigameGame key={here.playerId} mg={{ ...mg, prompt: here.prompt, playerName: here.playerName }} dm={dm} hasDm={dm} onStart={dm ? start : undefined} onResult={result(here.playerId)} />}
                {away.length > 0 && (
                  <div className={`floating-stack${here ? ' above-game' : ''}`}>
                    {away.map((x) => (
                      <MinigameWaiting key={x.playerId} mg={{ ...mg, prompt: x.prompt, playerName: x.playerName }} dm={dm} where="on their phone" onResult={result(x.playerId)} onStart={start} />
                    ))}
                    {mg.seats.some((x) => x.done) && (
                      <p className="member-sub mg-done">
                        Done: {mg.seats.filter((x) => x.done).map((x) => `${x.playerName} ${x.done!.success ? '✓' : '✗'}`).join(' · ')}
                      </p>
                    )}
                  </div>
                )}
              </>
            )
          })()}
        {view.combat && <CombatPanel combat={view.combat} dm={dm} showOdds={dm || adventure.settings.defaultShowOdds === 'shown'} disabled={waiting} dispatch={dispatch} />}
        <ChoiceList
          view={view}
          dm={dm}
          disabled={waiting}
          onChoose={(choiceId, actorIds, itemId) => dispatch({ type: 'takeChoice', choiceId, actorIds, ...(itemId ? { itemId } : {}) })}
          onTake={(placementId) => dispatch({ type: 'takePlacement', placementId })}
          votes={dm && hostLive ? choiceVotes(lobby) : undefined}
          onCommand={hasTriggerWords(adventure) ? (text) => dispatch({ type: 'tryCommand', text }) : undefined}
        />
        <ShopPanel view={view} dispatch={dispatch} disabled={waiting} />
      </div>
      <div className="col">
        {view.dungeonMap && (
          <div className="card">
            <DungeonMap map={view.dungeonMap} reveal={dm} />
            {dm && <p className="member-sub">DM sees every room; players and the TV only see explored ones.</p>}
          </div>
        )}
        <PartyPanel view={view} dispatch={dispatch} disabled={waiting} canRename={dm || adventure.settings.playersNameCharacters ? () => true : undefined} />
        {(dm || adventure.settings.allowPlayerCharacterCreation) && run.status !== 'ended' && run.status !== 'gameOver' && (
          <div className="card">
            {creating ? (
              <CreateCharacterForm
                adventure={adventure}
                dm={dm}
                onCancel={() => setCreating(false)}
                onCreate={(c) => (dispatch({ type: 'addCharacter', name: c.name, classId: c.classId, bonus: c.bonus }), setCreating(false))}
              />
            ) : (
              <button className="btn small ghost" onClick={() => setCreating(true)}>
                ➕ New character
              </button>
            )}
          </div>
        )}
        <GroupsPanel view={view} dispatch={dispatch} disabled={waiting} canSplit={canSplit} />
        <JournalPanel view={view} />
      </div>
      {dm && (
        <div className="col">
          <DmPanel view={view} />
        </div>
      )}
      <InputPrompt key={view.pendingInput?.resumeToken} view={view} dm={dm} onAnswer={(ids) => dispatch({ type: 'provideInput', resumeToken: view.pendingInput!.resumeToken, characterIds: ids })} />
    </div>
  )
}
