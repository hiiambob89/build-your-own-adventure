/**
 * LAN host: serves the app and relays game messages between devices on the same network.
 * No internet, no WebRTC, no dependencies. Phones talk to this laptop over plain HTTP:
 *   GET  /net/info                      → { lan: true, urls }
 *   GET  /net/<room>/events?id=<peer>   → Server-Sent Events: join / leave / msg
 *   POST /net/<room>/send               ← { from, to?, msg }
 * Usage: node adventure-host.mjs [--port 8080] [--dist ./dist]
 */
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const args = process.argv.slice(2)
const arg = (k, d) => {
  const i = args.indexOf(k)
  return i >= 0 && args[i + 1] ? args[i + 1] : d
}
const PORT = Number(arg('--port', process.env.PORT ?? 8080))

/** Files: embedded by the build (globalThis.__ASSETS__: path → base64), or read from --dist. */
const EMBEDDED = globalThis.__ASSETS__
const DIST = path.resolve(arg('--dist', path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'dist')))
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.wasm': 'application/wasm' }
function readAsset(p) {
  if (EMBEDDED) return EMBEDDED[p] ? Buffer.from(EMBEDDED[p], 'base64') : undefined
  const file = path.join(DIST, p)
  if (!file.startsWith(DIST)) return undefined
  try {
    return fs.statSync(file).isFile() ? fs.readFileSync(file) : undefined
  } catch {
    return undefined
  }
}

export function lanAddresses() {
  const out = []
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal && !/^(docker|br-|veth|virbr|tailscale|zt)/.test(name)) out.push(a.address)
  }
  // private ranges first (192.168, 10., 172.16-31)
  return out.sort((a, b) => Number(!/^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(a)) - Number(!/^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(b)))
}
const urls = () => lanAddresses().map((ip) => `http://${ip}:${PORT}/`)

/** rooms: code → Map(peerId → response stream) */
const rooms = new Map()
const sse = (res, event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)

function events(req, res, room, id) {
  if (!/^[A-Za-z0-9_-]{4,40}$/.test(id)) return void res.writeHead(400).end()
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
  res.write('retry: 1500\n\n')
  const peers = rooms.get(room) ?? new Map()
  rooms.set(room, peers)
  const old = peers.get(id)
  if (old) old.end() // same peer reconnecting
  for (const [other, stream] of peers) {
    if (other === id) continue
    sse(stream, 'join', { peer: id })
    sse(res, 'join', { peer: other })
  }
  peers.set(id, res)
  const ping = setInterval(() => res.write(': ping\n\n'), 15000)
  req.on('close', () => {
    clearInterval(ping)
    if (peers.get(id) !== res) return
    peers.delete(id)
    for (const stream of peers.values()) sse(stream, 'leave', { peer: id })
    if (!peers.size) rooms.delete(room)
  })
}

function send(req, res, room) {
  let body = ''
  req.on('data', (c) => {
    body += c
    if (body.length > 2_000_000) req.destroy()
  })
  req.on('end', () => {
    try {
      const { from, to, msg } = JSON.parse(body)
      const peers = rooms.get(room)
      if (!peers?.has(from)) return void res.writeHead(409).end('not joined')
      for (const [id, stream] of peers) if (id !== from && (!to || to === id)) sse(stream, 'msg', { from, msg })
      res.writeHead(204).end()
    } catch {
      res.writeHead(400).end()
    }
  })
}

export function createServer() {
  return http.createServer((req, res) => {
    const u = new URL(req.url ?? '/', 'http://x')
    const m = u.pathname.match(/^\/net\/([A-Za-z0-9]{1,12})\/(events|send)$/)
    if (u.pathname === '/net/info') return void res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify({ lan: true, urls: urls() }))
    if (m && m[2] === 'events' && req.method === 'GET') return events(req, res, m[1], u.searchParams.get('id') ?? '')
    if (m && m[2] === 'send' && req.method === 'POST') return send(req, res, m[1])
    if (req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(405).end()
    let p = decodeURIComponent(u.pathname).replace(/^\/+/, '')
    if (!p || p.endsWith('/')) p += 'index.html'
    let body = readAsset(p)
    if (!body) {
      p = 'index.html'
      body = readAsset(p)
    }
    if (!body) return void res.writeHead(404).end('App files not found. Build first (npm run build) or pass --dist.')
    if (p === 'index.html') body = Buffer.from(body.toString('utf8').replace('<head>', `<head><script>window.CYOA_LAN=${JSON.stringify({ urls: urls() })}</script>`))
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] ?? 'application/octet-stream', 'Cache-Control': p === 'index.html' ? 'no-cache' : 'public, max-age=3600' })
    res.end(req.method === 'HEAD' ? undefined : body)
  })
}

const isMain = process.argv[1] && (process.argv[1].endsWith('server.mjs') || process.argv[1].endsWith('adventure-host.mjs'))
if (isMain) {
  const server = createServer()
  server.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is busy. Try: node ${path.basename(process.argv[1])} --port 8090` : e.message)
    process.exit(1)
  })
  server.listen(PORT, '0.0.0.0', () => {
    const list = urls()
    console.log('\n  Adventure Builder · LAN host\n')
    console.log(`  On this computer:  http://localhost:${PORT}/`)
    for (const u of list) console.log(`  On the network:    ${u}`)
    if (!list.length) console.log('  (No network address found. Are you connected to Wi-Fi?)')
    console.log('\n  Open it, Run as DM, then "Let players join": the QR code points phones here.')
    console.log('  Keep this window open while you play. Ctrl+C to stop.\n')
  })
}
