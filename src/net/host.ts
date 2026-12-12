/**
 * Hosting: the DM's browser owns the game (usePlayer) and serves it to phones.
 * Phones send requests; the host checks them (permissions.ts), applies them through the normal reducer
 * (or queues a proposal for the DM), then broadcasts the new state to everyone.
 */
import { findCommandTarget } from '../engine/commands'
import { create } from 'zustand'
import type { Action } from '../schema'
import { usePlayer } from '../player/store'
import { checkClientAction, describeAction } from './permissions'
import type { ClientMsg, HostMsg, Lobby, Proposal, Whisper } from './protocol'
import { trimRun } from './protocol'
import { getPrefs } from '../storage'
import { explainNetError, newRoomCode, openTransport, type Transport, type TurnServer } from './transport'

interface HostState {
  code?: string
  status: 'off' | 'starting' | 'live' | 'error'
  error?: string
  lobby: Lobby
  /** private messages, both directions (DM only; never broadcast) */
  whispers: Whisper[]
  unread: number
  /** peerId -> clientId (current connections) */
  peers: Record<string, string>
  start(opts?: { code?: string; transport?: Transport }): Promise<void>
  stop(): void
  setApproval(on: boolean): void
  approve(id: string): void
  reject(id: string): void
  assign(characterId: string, clientId: string | undefined): void
  kick(clientId: string): void
  whisper(clientId: string, text: string): void
  markRead(): void
}

const emptyLobby = (): Lobby => ({ players: [], claims: {}, proposals: [], approval: true })
let transport: Transport | undefined
let unsubPlayer: (() => void) | undefined
let pid = 0

function send(msg: HostMsg, to?: string) {
  transport?.send(msg, to)
}

export const useHost = create<HostState>((set, get) => {
  const broadcast = () => {
    const { run } = usePlayer.getState()
    if (!run) return
    send({ t: 'state', d: { run: trimRun(run), lobby: get().lobby } })
  }
  const setLobby = (fn: (l: Lobby) => Lobby) => {
    set({ lobby: fn(get().lobby) })
    broadcast()
  }
  const clientOf = (peerId: string) => get().peers[peerId]
  const peersOf = (clientId: string) =>
    Object.entries(get().peers)
      .filter(([, c]) => c === clientId)
      .map(([p]) => p)
  const mine = (clientId: string) =>
    Object.entries(get().lobby.claims)
      .filter(([, c]) => c === clientId)
      .map(([ch]) => ch)
  const nameOf = (id: string) => usePlayer.getState().run?.characters[id]?.name ?? id
  const choiceLabel = (id: string) => {
    const adv = usePlayer.getState().adventure
    const all = [...(adv?.nodes ?? []), ...(adv?.pools ?? []).flatMap((p) => p.entries.map((e) => e.node))].flatMap((n) => n.choices)
    return all.find((c) => c.id === id)?.label ?? id
  }
  const apply = (action: Action) => usePlayer.getState().dispatch(action, 'player')

  const handle = (msg: ClientMsg, from: string) => {
    const { adventure, run } = usePlayer.getState()
    if (!adventure || !run) return
    if (msg.t === 'hello') {
      const { clientId, name } = msg.d
      set({ peers: { ...get().peers, [from]: clientId } })
      setLobby((l) => ({
        ...l,
        players: l.players.some((p) => p.clientId === clientId)
          ? l.players.map((p) => (p.clientId === clientId ? { ...p, name: name || p.name, online: true } : p))
          : [...l.players, { clientId, name: name || 'Player', online: true }],
      }))
      send({ t: 'welcome', d: { adventure, run: trimRun(run), lobby: get().lobby, you: clientId } }, from)
      return
    }
    const clientId = clientOf(from)
    if (!clientId) return
    switch (msg.t) {
      case 'claim': {
        const { characterId } = msg.d
        const ch = run.characters[characterId]
        if (!ch || ch.enemy || get().lobby.claims[characterId]) return broadcast()
        setLobby((l) => ({ ...l, claims: { ...l.claims, [characterId]: clientId } }))
        return
      }
      case 'unclaim': {
        if (get().lobby.claims[msg.d.characterId] !== clientId) return
        setLobby((l) => {
          const claims = { ...l.claims }
          delete claims[msg.d.characterId]
          return { ...l, claims }
        })
        return
      }
      case 'create': {
        if (!adventure.settings.allowPlayerCharacterCreation) return
        const slug =
          String(msg.d.name ?? '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .slice(0, 16) || 'hero'
        let id = `pc-${slug}-${clientId.slice(0, 4)}`
        for (let n = 2; usePlayer.getState().run?.characters[id]; n++) id = `pc-${slug}-${clientId.slice(0, 4)}-${n}`
        apply({ type: 'addCharacter', id, name: String(msg.d.name ?? ''), classId: msg.d.classId, bonus: msg.d.bonus })
        if (usePlayer.getState().run?.characters[id]) setLobby((l) => ({ ...l, claims: { ...l.claims, [id]: clientId } }))
        return
      }
      case 'note': {
        const text = String(msg.d.text ?? '')
          .slice(0, 1000)
          .trim()
        if (!text) return
        set({ whispers: [...get().whispers, { id: `w${++pid}`, from: clientId, to: 'dm', text, at: Date.now() }].slice(-200), unread: get().unread + 1 })
        return
      }
      case 'cancel':
        setLobby((l) => ({ ...l, proposals: l.proposals.filter((p) => !(p.id === msg.d.proposalId && p.clientId === clientId)) }))
        return
      case 'act': {
        const { action, nonce } = msg.d
        const v = checkClientAction(run, mine(clientId), action, get().lobby.approval)
        if (!v.ok) return send({ t: 'result', d: { nonce, status: 'rejected', reason: v.reason } }, from)
        if (v.propose) {
          const target = (text: string) => {
            const st = usePlayer.getState()
            return st.adventure && st.run ? ((t) => t && (t.matchedCommand ? `${t.label} (“${t.matchedCommand}”)` : t.label))(findCommandTarget(st.adventure, st.run, text)) : undefined
          }
          const p: Proposal = {
            id: `p${++pid}`,
            clientId,
            action,
            label:
              describeAction(action, nameOf, choiceLabel, target) +
              (action.type === 'takeChoice' && action.itemId ? ` (${usePlayer.getState().adventure?.items.find((i) => i.id === action.itemId)?.name ?? action.itemId})` : ''),
            freeform: (action.type === 'tryCommand' && !target(action.text)) || undefined,
          }
          setLobby((l) => ({ ...l, proposals: [...l.proposals.filter((x) => x.clientId !== clientId), p] }))
          return send({ t: 'result', d: { nonce, status: 'proposed' } }, from)
        }
        apply(action)
        send({ t: 'result', d: { nonce, status: 'done' } }, from)
        return
      }
    }
  }

  return {
    status: 'off',
    lobby: emptyLobby(),
    whispers: [],
    unread: 0,
    peers: {},
    async start(opts = {}) {
      if (get().status === 'live' || get().status === 'starting') return
      const code = opts.code ?? newRoomCode()
      set({ status: 'starting', code, error: undefined, lobby: emptyLobby(), peers: {}, whispers: [], unread: 0 })
      try {
        const saved = getPrefs().turn as unknown
        transport = opts.transport ?? (await openTransport(code, undefined, Array.isArray(saved) ? saved : saved ? [saved as TurnServer] : undefined))
      } catch (e) {
        set({ status: 'error', error: (e as Error).message })
        return
      }
      transport.onMessage((m, from) => handle(m as ClientMsg, from))
      transport.onLeave((peerId) => {
        const clientId = clientOf(peerId)
        const peers = { ...get().peers }
        delete peers[peerId]
        set({ peers })
        if (clientId && !peersOf(clientId).length) setLobby((l) => ({ ...l, players: l.players.map((p) => (p.clientId === clientId ? { ...p, online: false } : p)) }))
      })
      transport.onError((m) => set({ error: explainNetError(m, 'host') }))
      unsubPlayer = usePlayer.subscribe((s, prev) => {
        if (s.run !== prev.run) {
          // a proposal for a choice that's no longer available is stale after the scene changes
          if (s.run && prev.run && s.run.groups.map((g) => g.nodeId).join() !== prev.run.groups.map((g) => g.nodeId).join() && get().lobby.proposals.length)
            set({ lobby: { ...get().lobby, proposals: [] } })
          broadcast()
        }
      })
      set({ status: 'live' })
    },
    stop() {
      send({ t: 'kicked', d: { reason: 'The DM ended the session.' } })
      unsubPlayer?.()
      unsubPlayer = undefined
      transport?.leave()
      transport = undefined
      set({ status: 'off', code: undefined, lobby: emptyLobby(), peers: {} })
    },
    setApproval(on) {
      setLobby((l) => ({ ...l, approval: on }))
    },
    approve(id) {
      const p = get().lobby.proposals.find((x) => x.id === id)
      if (!p) return
      set({ lobby: { ...get().lobby, proposals: get().lobby.proposals.filter((x) => x.id !== id) } })
      apply(p.action) // broadcasts via the usePlayer subscription
      broadcast()
    },
    reject(id) {
      setLobby((l) => ({ ...l, proposals: l.proposals.filter((x) => x.id !== id) }))
    },
    assign(characterId, clientId) {
      setLobby((l) => {
        const claims = { ...l.claims }
        if (clientId) claims[characterId] = clientId
        else delete claims[characterId]
        return { ...l, claims }
      })
    },
    whisper(clientId, text) {
      const t = text.trim().slice(0, 1000)
      if (!t) return
      const w: Whisper = { id: `w${++pid}`, from: 'dm', to: clientId, text: t, at: Date.now() }
      set({ whispers: [...get().whispers, w].slice(-200) })
      for (const peer of peersOf(clientId)) send({ t: 'whisper', d: w }, peer)
    },
    markRead() {
      set({ unread: 0 })
    },
    kick(clientId) {
      for (const peer of peersOf(clientId)) send({ t: 'kicked', d: { reason: 'The DM removed you from the game.' } }, peer)
      setLobby((l) => ({
        ...l,
        players: l.players.filter((p) => p.clientId !== clientId),
        claims: Object.fromEntries(Object.entries(l.claims).filter(([, c]) => c !== clientId)),
        proposals: l.proposals.filter((p) => p.clientId !== clientId),
      }))
    },
  }
})
