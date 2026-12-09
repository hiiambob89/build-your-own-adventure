/**
 * Networking transports. The game protocol only needs: my id, send a message (to everyone or one peer),
 * receive messages, and peer join/leave events.
 *
 * - trystero: real WebRTC between devices; matchmaking over public Nostr relays (no server of ours).
 * - local:    BroadcastChannel between tabs of one browser (tests, E2E, trying it alone). Use ?net=local.
 * - lan:      the LAN host program (lan/server.mjs) on this network: plain HTTP (Server-Sent Events + POST), no internet.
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
export const normalizeCode = (c: string) =>
  c
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6)

const randomId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

class Emitter {
  msg: ((m: NetMessage, from: string) => void)[] = []
  join: ((p: string) => void)[] = []
  leave: ((p: string) => void)[] = []
  err: ((m: string) => void)[] = []
}

/** Set by the LAN host when it serves the page: the addresses phones should use. */
export const lanInfo = (): { urls: string[] } | undefined => (globalThis as { CYOA_LAN?: { urls: string[] } }).CYOA_LAN

/** Which transport this page uses: served by the LAN host → lan; ?net=local (or localStorage cyoa:net=local) for tabs; otherwise Trystero. */
export function transportKind(): 'local' | 'trystero' | 'lan' {
  try {
    if (lanInfo()) return 'lan'
    if (new URLSearchParams(location.search).get('net') === 'local' || localStorage.getItem('cyoa:net') === 'local') return 'local'
  } catch {
    /* no location/localStorage */
  }
  return 'trystero'
}

/** Optional relay ("TURN server") for networks where phones can't connect directly. From a provider such as Metered. */
export interface TurnServer {
  urls: string | string[]
  username?: string
  credential?: string
}
const PUBLIC_STUN: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }]
const ICE_URL = /^(turns?|stun):/

function validServers(x: unknown): TurnServer[] | undefined {
  const list = Array.isArray(x) ? x : x && typeof x === 'object' && Array.isArray((x as { iceServers?: unknown }).iceServers) ? (x as { iceServers: unknown[] }).iceServers : x ? [x] : []
  const out: TurnServer[] = []
  for (const s of list) {
    if (!s || typeof s !== 'object') return undefined
    const { urls, username, credential } = s as TurnServer
    const all = Array.isArray(urls) ? urls : [urls]
    if (!all.length || !all.every((u) => typeof u === 'string' && ICE_URL.test(u))) return undefined
    out.push({ urls, ...(typeof username === 'string' ? { username } : {}), ...(typeof credential === 'string' ? { credential } : {}) })
  }
  return out.some((s) => (Array.isArray(s.urls) ? s.urls : [s.urls]).some((u) => u.startsWith('turn'))) ? out : undefined
}

/**
 * Read relay settings pasted by the DM: the "ICE servers array" JSON a provider shows (Metered: Dashboard → TURN Server →
 * Add Credential → Show ICE Servers Array), or `{ iceServers: [...] }`, or one server object.
 */
export function parseRelay(text: string): { ok: true; servers: TurnServer[] } | { ok: false; error: string } {
  const t = text.trim()
  if (!t) return { ok: true, servers: [] }
  let parsed: unknown
  try {
    // tolerate the JS form providers sometimes show: unquoted keys, single quotes, trailing commas, a leading "iceServers:"
    const js = t.replace(/^[^[{]*?(?=[[{])/, '').replace(/;\s*$/, '')
    const json = js
      .replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:/g, '$1"$2":')
      .replace(/'/g, '"')
      .replace(/,\s*([}\]])/g, '$1')
    parsed = JSON.parse(json)
  } catch {
    return { ok: false, error: 'That doesn’t look like the ICE servers list. Copy the whole block, from [ to ].' }
  }
  const servers = validServers(parsed)
  return servers ? { ok: true, servers } : { ok: false, error: 'No relay found in that: it needs at least one address starting with turn: or turns:.' }
}

/** Relay settings travel inside the join link (?t=…) so phones get them from the QR code. */
export function encodeTurn(t: TurnServer[]): string {
  return btoa(JSON.stringify(t)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export function decodeTurn(s: string | null | undefined): TurnServer[] | undefined {
  if (!s) return undefined
  try {
    return validServers(JSON.parse(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))
  } catch {
    return undefined
  }
}

/** Friendlier text for the connection errors players actually hit. */
export function explainNetError(message: string, side: 'host' | 'phone'): string {
  if (/after exchanging SDP|configure TURN|ice|failed to connect/i.test(message))
    return side === 'host'
      ? 'A phone found the game but couldn’t connect directly. This is common, even on home Wi-Fi. Set up a relay under “Phones can’t connect?” (one time, free), then host again.'
      : 'Found the DM but couldn’t connect directly on this network. Try the same Wi-Fi as the DM, or ask the DM to set up a relay and show a new QR code.'
  if (/relay|websocket|nostr/i.test(message)) return side === 'host' ? `Some matchmaking servers didn’t answer (${message}); usually harmless if phones still join.` : message
  return message
}

export async function openTransport(code: string, kind = transportKind(), turn?: TurnServer[]): Promise<Transport> {
  return kind === 'local' ? localTransport(code) : kind === 'lan' ? lanTransport(code) : trysteroTransport(code, turn)
}

// ---------------------------------------------------------------------------

/** Talks to the LAN host that served this page (same origin). Reconnects on its own if Wi-Fi blips. */
export function lanTransport(code: string, base = new URL('./net/', location.href).href): Transport {
  const selfId = randomId()
  const em = new Emitter()
  const peers = new Set<string>()
  const es = new EventSource(`${base}${code}/events?id=${selfId}`)
  let warned = false
  es.addEventListener('open', () => (warned = false))
  es.addEventListener('join', (e) => {
    const { peer } = JSON.parse((e as MessageEvent).data) as { peer: string }
    if (!peers.has(peer)) (peers.add(peer), em.join.forEach((h) => h(peer)))
  })
  es.addEventListener('leave', (e) => {
    const { peer } = JSON.parse((e as MessageEvent).data) as { peer: string }
    if (peers.delete(peer)) em.leave.forEach((h) => h(peer))
  })
  es.addEventListener('msg', (e) => {
    const { from, msg } = JSON.parse((e as MessageEvent).data) as { from: string; msg: NetMessage }
    em.msg.forEach((h) => h(msg, from))
  })
  es.addEventListener('error', () => {
    if (!warned && es.readyState !== EventSource.OPEN) {
      warned = true
      em.err.forEach((h) => h('Lost the connection to the host computer. Retrying… (is the LAN host still running?)'))
    }
  })
  return {
    selfId,
    send: (msg, to) =>
      void fetch(`${base}${code}/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: selfId, to, msg }) }).catch(() =>
        em.err.forEach((h) => h('Couldn’t reach the host computer.')),
      ),
    onMessage: (h) => void em.msg.push(h),
    onJoin: (h) => void em.join.push(h),
    onLeave: (h) => void em.leave.push(h),
    onError: (h) => void em.err.push(h),
    leave: () => es.close(),
  }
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

async function trysteroTransport(code: string, turn?: TurnServer[]): Promise<Transport> {
  const { joinRoom } = await import('trystero') // loaded only when someone hosts or joins
  const rtcConfig = turn?.length ? { iceServers: [...PUBLIC_STUN, ...turn] } : undefined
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
