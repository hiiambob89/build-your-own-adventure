/** A phone (or second device) joined to a hosted game. It renders what the host sends and sends requests back. */
import { create } from 'zustand'
import type { Action, Adventure, RunState } from '../schema'
import type { ClientMsg, HostMsg, Lobby, Whisper } from './protocol'
import { explainNetError, openTransport, type Transport, type TurnServer } from './transport'

interface ClientState {
  status: 'idle' | 'connecting' | 'waiting' | 'joined' | 'kicked' | 'error'
  code?: string
  name: string
  clientId: string
  adventure?: Adventure
  run?: RunState
  lobby?: Lobby
  notice?: string // last result message ("Waiting for the DM…", rejections)
  error?: string
  /** private messages with the DM (this device only) */
  whispers: Whisper[]
  unread: number
  join(code: string, name: string, opts?: { transport?: Transport; turn?: TurnServer[] }): Promise<void>
  leave(): void
  claim(characterId: string): void
  unclaim(characterId: string): void
  act(action: Action): void
  cancelProposal(id: string): void
  mine(): string[]
  noteToDm(text: string): void
  createCharacter(c: { name: string; classId?: string; bonus?: Record<string, number> }): void
  markRead(): void
}

function stableClientId(): string {
  try {
    const k = 'cyoa:clientId'
    const v = localStorage.getItem(k) ?? Math.random().toString(36).slice(2, 12)
    localStorage.setItem(k, v)
    return v
  } catch {
    return Math.random().toString(36).slice(2, 12)
  }
}

let transport: Transport | undefined
let host: string | undefined
let nonce = 0
let helloTimer: ReturnType<typeof setInterval> | undefined

/** The room this phone was last in, so a reload (or the browser dropping the tab) rejoins by itself. */
const LAST = 'cyoa:lastJoin'
export function rememberJoin(code?: string) {
  try {
    if (code) localStorage.setItem(LAST, JSON.stringify({ code, at: Date.now() }))
  } catch {
    /* private mode */
  }
}
export function forgetJoin() {
  try {
    localStorage.removeItem(LAST)
  } catch {
    /* private mode */
  }
}
/** True when this phone was in `code` within the last 8 hours. */
export function recentlyIn(code: string): boolean {
  try {
    const v = JSON.parse(localStorage.getItem(LAST) ?? 'null') as { code: string; at: number } | null
    return !!v && v.code === code && Date.now() - v.at < 8 * 3600_000
  } catch {
    return false
  }
}

export const useClient = create<ClientState>((set, get) => {
  const send = (m: ClientMsg) => transport?.send(m, host)
  return {
    status: 'idle',
    name: (() => {
      try {
        return localStorage.getItem('cyoa:playerName') ?? ''
      } catch {
        return ''
      }
    })(),
    clientId: stableClientId(),
    whispers: [],
    unread: 0,
    async join(code, name, opts = {}) {
      get().leave()
      try {
        localStorage.setItem('cyoa:playerName', name)
      } catch {
        /* private mode */
      }
      set({ status: 'connecting', code, name, error: undefined, notice: undefined, adventure: undefined, run: undefined, lobby: undefined })
      try {
        transport = opts.transport ?? (await openTransport(code, undefined, opts.turn))
      } catch (e) {
        set({ status: 'error', error: (e as Error).message })
        return
      }
      set({ status: 'waiting' })
      const hello = () => transport?.send({ t: 'hello', d: { clientId: get().clientId, name: get().name } } satisfies ClientMsg, host)
      // say hello to whoever is there; the host answers with 'welcome' (repeat until it does, in case the host joins late)
      transport.onJoin(() => hello())
      helloTimer = setInterval(() => get().status === 'waiting' && hello(), 2000)
      hello()
      transport.onLeave((peer) => {
        if (peer === host) set({ status: 'waiting', notice: 'Lost the DM. Reconnecting…' })
      })
      transport.onError((m) => set({ error: explainNetError(m, 'phone') }))
      transport.onMessage((raw, from) => {
        const m = raw as HostMsg
        if (m.t === 'welcome') {
          host = from
          set({ status: 'joined', adventure: m.d.adventure, run: m.d.run, lobby: m.d.lobby, notice: undefined })
          rememberJoin(get().code)
        } else if (from !== host) return
        else if (m.t === 'state') {
          const stillWaiting = m.d.lobby.proposals.some((p) => p.clientId === get().clientId)
          set({ run: m.d.run, lobby: m.d.lobby, notice: !stillWaiting && get().notice?.startsWith('Sent to the DM') ? undefined : get().notice })
        } else if (m.t === 'result') set({ notice: m.d.status === 'proposed' ? 'Sent to the DM for approval…' : m.d.status === 'rejected' ? m.d.reason : undefined })
        else if (m.t === 'whisper') set({ whispers: [...get().whispers, m.d].slice(-100), unread: get().unread + 1 })
        else if (m.t === 'kicked') {
          set({ status: 'kicked', notice: m.d.reason })
          forgetJoin()
          get().leave()
          set({ status: 'kicked' })
        }
      })
    },
    leave() {
      if (helloTimer) clearInterval(helloTimer)
      helloTimer = undefined
      transport?.leave()
      transport = undefined
      host = undefined
      if (get().status !== 'kicked') set({ status: 'idle' })
    },
    claim: (characterId) => send({ t: 'claim', d: { characterId } }),
    unclaim: (characterId) => send({ t: 'unclaim', d: { characterId } }),
    act: (action) => send({ t: 'act', d: { action, nonce: `n${++nonce}` } }),
    cancelProposal: (proposalId) => send({ t: 'cancel', d: { proposalId } }),
    noteToDm(text) {
      const t = text.trim().slice(0, 1000)
      if (!t) return
      send({ t: 'note', d: { text: t } })
      set({ whispers: [...get().whispers, { id: `mine${++nonce}`, from: get().clientId, to: 'dm', text: t, at: Date.now() }].slice(-100) })
    },
    markRead: () => set({ unread: 0 }),
    createCharacter: (c) => send({ t: 'create', d: c }),
    mine: () =>
      Object.entries(get().lobby?.claims ?? {})
        .filter(([, c]) => c === get().clientId)
        .map(([ch]) => ch),
  }
})
