/** Messages between the host (DM screen) and clients (phones). The host owns the game; clients only send requests. */
import type { Action, Adventure, RunState } from '../schema'

export interface PlayerInfo {
  clientId: string // stable per device (localStorage), survives reconnects
  name: string
  online: boolean
}
/** Something the players can vote on: a choice on the list, or a player's own typed action. The DM makes the final call. */
export interface Proposal {
  id: string
  clientId: string // who put it up (first voter for a choice; the author of a typed action)
  label: string // "Pick the lock", or “search the bed” → Look under the bed
  action: Action
  voters: string[] // clientIds; every player has at most one vote
  custom?: boolean // a player's typed action: one per player, stays until they type another or the room changes
  freeform?: boolean // a typed command that matched nothing: the DM can answer it or wave it off
}
export interface Whisper {
  id: string
  from: 'dm' | string // 'dm' or a clientId
  to: string // clientId or 'dm'
  text: string
  at: number
}
export interface Lobby {
  players: PlayerInfo[]
  claims: Record<string, string> // characterId -> clientId
  proposals: Proposal[]
  approval: boolean
  muted?: string[] // clientIds the DM muted: no votes, typed actions or messages
}

export type ClientMsg =
  | { t: 'hello'; d: { clientId: string; name: string } }
  | { t: 'claim'; d: { characterId: string } }
  | { t: 'unclaim'; d: { characterId: string } }
  | { t: 'act'; d: { action: Action; nonce: string } }
  | { t: 'cancel'; d: { proposalId: string } } // take back my vote (and my typed action, if it's mine)
  | { t: 'vote'; d: { proposalId: string } }
  | { t: 'note'; d: { text: string } } // private message to the DM
  | { t: 'create'; d: { name: string; classId?: string; bonus?: Record<string, number> } } // make + claim a new character

export type HostMsg =
  | { t: 'welcome'; d: { adventure: Adventure; run: RunState; lobby: Lobby; you: string } }
  | { t: 'state'; d: { run: RunState; lobby: Lobby } }
  | { t: 'result'; d: { nonce: string; status: 'done' | 'proposed' | 'rejected'; reason?: string } }
  | { t: 'kicked'; d: { reason: string } }
  | { t: 'whisper'; d: Whisper } // private message from the DM to this player only

/** Keep messages small: phones only need the recent log. */
export function trimRun(run: RunState, keepLog = 120): RunState {
  return run.log.length > keepLog ? { ...run, log: run.log.slice(-keepLog) } : run
}
