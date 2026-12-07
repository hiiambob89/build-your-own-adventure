/**
 * Networking transports. The game protocol only needs: my id, send a message (to everyone or one peer),
 * receive messages, and peer join/leave events.
 *
 * - trystero: real WebRTC between devices; matchmaking over public Nostr relays (no server of ours).
 * - local:    BroadcastChannel between tabs of one browser (tests, E2E, trying it alone). Use ?net=local.
 * - memory:   in-process hub for unit tests.
 */
export type NetMessage = { t: string; d: unknown }
export interface Transport {
  readonly selfId: string
  send(msg: NetMessage, to?: string): void
  onMessage(handler: (msg: NetMessage, from: string) => void): void
  onJoin(handler: (peerId: string) => void): void
  onLeave(handler: (peerId: string) => void): void
  onError(handler: (message: string) => void): void
  leave(): void
}

export const APP_ID = 'adventure-builder-cyoa'
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function newRoomCode(rand: () => number = Math.random): string {
  let s = ''
  for (let i = 0; i < 6; i++) s += CODE_ALPHABET[Math.floor(rand() * CODE_ALPHABET.length)]
  return s
}
export const normalizeCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)

const randomId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

class Emitter {
  msg: ((m: NetMessage, from: string) => void)[] = []
  join: ((p: string) => void)[] = []
  leave: ((p: string) => void)[] = []
  err: ((m: string) => void)[] = []
}

/** Which transport this page uses: ?net=local (or localStorage cyoa:net=local) for tabs, otherwise Trystero. */
export function transportKind(): 'local' | 'trystero' {
  try {
    if (new URLSearchParams(location.search).get('net') === 'local' || localStorage.getItem('cyoa:net') === 'local') return 'local'
  } catch {
    /* no location/localStorage */
  }
  return 'trystero'
}

/** Optional relay for networks where phones can't connect directly (strict Wi-Fi). From a TURN provider. */
export interface TurnServer {
  urls: string
  username?: string
  credential?: string
}
const PUBLIC_STUN: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }]

/** TURN settings travel inside the join link (?t=…) so phones get them from the QR code. */
export function encodeTurn(t: TurnServer): string {
  return btoa(JSON.stringify(t)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export function decodeTurn(s: string | null | undefined): TurnServer | undefined {
  if (!s) return undefined
  try {
    const t = JSON.parse(atob(s.replace(/-/g, '+').replace(/_/g, '/'))) as TurnServer
    return typeof t.urls === 'string' && /^turns?:/.test(t.urls) ? t : undefined
  } catch {
    return undefined
  }
}

export async function openTransport(code: string, kind = transportKind(), turn?: TurnServer): Promise<Transport> {
  return kind === 'local' ? localTransport(code) : trysteroTransport(code, turn)
}

// ---------------------------------------------------------------------------

export function localTransport(code: string): Transport {
  const selfId = randomId()
  const ch = new BroadcastChannel(`cyoa-net-${code}`)
  const em = new Emitter()
  const peers = new Set<string>()
  type Wire = { from: string; to?: string; kind: 'msg' | 'hello' | 'here' | 'bye'; msg?: NetMessage }
  const post = (w: Wire) => ch.postMessage(w)
  ch.onmessage = (ev: MessageEvent<Wire>) => {
    const w = ev.data
    if (w.from === selfId || (w.to && w.to !== selfId)) return
    if (w.kind === 'hello' || w.kind === 'here') {
      if (w.kind === 'hello') post({ from: selfId, to: w.from, kind: 'here' })
      if (!peers.has(w.from)) {
        peers.add(w.from)
        em.join.forEach((h) => h(w.from))
      }
    } else if (w.kind === 'bye') {
      if (peers.delete(w.from)) em.leave.forEach((h) => h(w.from))
    } else if (w.msg && peers.has(w.from)) em.msg.forEach((h) => h(w.msg!, w.from))
  }
  const bye = () => post({ from: selfId, kind: 'bye' })
  addEventListener('pagehide', bye)
  setTimeout(() => post({ from: selfId, kind: 'hello' }), 0)
  return {
    selfId,
    send: (msg, to) => post({ from: selfId, to, kind: 'msg', msg }),
    onMessage: (h) => void em.msg.push(h),
    onJoin: (h) => void em.join.push(h),
    onLeave: (h) => void em.leave.push(h),
    onError: (h) => void em.err.push(h),
    leave: () => {
      bye()
      removeEventListener('pagehide', bye)
      ch.close()
    },
  }
}

// ---------------------------------------------------------------------------

async function trysteroTransport(code: string, turn?: TurnServer): Promise<Transport> {
  const { joinRoom } = await import('trystero') // loaded only when someone hosts or joins
  const rtcConfig = turn ? { iceServers: [...PUBLIC_STUN, turn] } : undefined
  const room = joinRoom({ appId: APP_ID, password: `cyoa:${code}`, ...(rtcConfig ? { rtcConfig } : {}) }, code)
  const em = new Emitter()
  const action = room.makeAction<string>('msg')
  action.onMessage((data, ctx) => {
    try {
      const msg = JSON.parse(data) as NetMessage
      em.msg.forEach((h) => h(msg, ctx.peerId))
    } catch {
      /* ignore junk */
    }
  })
  room.onPeerJoin((ctx) => em.join.forEach((h) => h(ctx.peerId)))
  room.onPeerLeave((ctx) => em.leave.forEach((h) => h(ctx.peerId)))
  room.onError((e) => em.err.forEach((h) => h(e.message)))
  const self = await room.getSelf()
  return {
    selfId: self.peerId,
    send: (msg, to) => void action.send(JSON.stringify(msg), to ? { target: to } : undefined).catch((e: Error) => em.err.forEach((h) => h(e.message))),
    onMessage: (h) => void em.msg.push(h),
    onJoin: (h) => void em.join.push(h),
    onLeave: (h) => void em.leave.push(h),
    onError: (h) => void em.err.push(h),
    leave: () => void room.leave(),
  }
}

// ---------------------------------------------------------------------------

/** In-process hub for tests: every transport made from one hub sees the others. */
export function memoryHub() {
  const nodes = new Map<string, Emitter>()
  return {
    connect(): Transport {
      const selfId = randomId()
      const em = new Emitter()
      for (const [id, other] of nodes) {
        other.join.forEach((h) => h(selfId))
        queueMicrotask(() => em.join.forEach((h) => h(id)))
      }
      nodes.set(selfId, em)
      return {
        selfId,
        send: (msg, to) => {
          const copy = JSON.parse(JSON.stringify(msg)) as NetMessage
          for (const [id, other] of nodes) if (id !== selfId && (!to || to === id)) other.msg.forEach((h) => h(copy, selfId))
        },
        onMessage: (h) => void em.msg.push(h),
        onJoin: (h) => void em.join.push(h),
        onLeave: (h) => void em.leave.push(h),
        onError: (h) => void em.err.push(h),
        leave: () => {
          nodes.delete(selfId)
          for (const other of nodes.values()) other.leave.forEach((h) => h(selfId))
        },
      }
    },
  }
}
