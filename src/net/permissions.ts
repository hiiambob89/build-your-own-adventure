/**
 * What a connected player may ask the host to do. Pure, so it's easy to test.
 * Players act only for characters they've claimed; story-level moves (choices, taking things)
 * become proposals the DM approves when approval is on. DM tools, undo and slides stay with the DM.
 */
import type { Action, RunState } from '../schema'

export type Verdict = { ok: true; propose: boolean } | { ok: false; reason: string }

export function checkClientAction(run: RunState, mine: string[], action: Action, approval: boolean): Verdict {
  const own = (id: string | undefined) => !!id && mine.includes(id)
  const no = (reason: string): Verdict => ({ ok: false, reason })
  if (run.status === 'ended' || run.status === 'gameOver') return no('The game is over.')
  if (!mine.length) return no('Pick a character first.')
  switch (action.type) {
    case 'takeChoice':
      if (!action.actorIds?.length) return no('Say who does it.')
      if (!action.actorIds.every(own)) return no('You can only act for your own character.')
      return { ok: true, propose: approval }
    case 'tryCommand':
      if (action.actorIds?.length && !action.actorIds.every(own)) return no('You can only act for your own character.')
      return { ok: true, propose: approval }
    case 'takePlacement':
      return { ok: true, propose: approval }
    case 'combatAct':
      return own(action.actorId) ? { ok: true, propose: false } : no('That’s not your character.')
    case 'useItem':
    case 'readItem':
    case 'renameCharacter':
    case 'setActingCharacter':
      return own(action.characterId) ? { ok: true, propose: false } : no('That’s not your character.')
    case 'buyItem':
    case 'sellItem':
      return own(action.characterId) ? { ok: true, propose: false } : no('That’s not your character.')
    case 'transferItem':
      return own(action.fromCharacterId) ? { ok: true, propose: false } : no('You can only give away your own things.')
    case 'provideInput': {
      const p = run.pendingInput
      if (!p || p.kind !== 'chooseTarget' || p.resumeToken !== action.resumeToken) return no('Nothing to answer right now.')
      if (p.by === 'dm') return no('The DM decides this one.')
      if (!own(run.currentActorIds[0])) return no('It’s another player’s call.')
      return { ok: true, propose: false }
    }
    case 'minigameResult': {
      const p = run.pendingInput
      if (!p || p.kind !== 'minigame' || p.resumeToken !== action.resumeToken) return no('No game to finish right now.')
      if (p.playerIds) {
        // everyone at once: a phone reports only for its own characters, once each
        if (!action.playerId || !own(action.playerId) || !p.playerIds.includes(action.playerId)) return no('That’s not your game.')
        return p.results?.[action.playerId] ? no('You’ve already finished this one.') : { ok: true, propose: false }
      }
      return own(p.playerId) ? { ok: true, propose: false } : no('Another player is playing this one.')
    }
    case 'advanceBeat':
      return no('The DM moves the story along.')
    default:
      return no('Only the DM can do that.')
  }
}

/** Short label for the DM's approval list. */
export function describeAction(action: Action, name: (id: string) => string, choiceLabel: (id: string) => string, commandTarget?: (text: string) => string | undefined): string {
  switch (action.type) {
    case 'takeChoice':
      return `${(action.actorIds ?? []).map(name).join(', ')}: ${choiceLabel(action.choiceId)}`
    case 'tryCommand': {
      const who = (action.actorIds ?? []).map(name).join(', ')
      const hit = commandTarget?.(action.text)
      return `${who ? `${who}: ` : ''}“${action.text}” ${hit ? `→ ${hit}` : '(no match)'}`
    }
    case 'takePlacement':
      return 'Take something here'
    default:
      return action.type
  }
}
