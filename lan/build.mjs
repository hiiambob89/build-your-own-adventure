// Bundles dist/ into one runnable file: dist/adventure-host.mjs (node adventure-host.mjs).
import fs from 'node:fs'
import path from 'node:path'
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const dist = path.join(root, 'dist')
const assets = {}
const walk = (dir) => {
  for (const f of fs.readdirSync(dir)) {
    const full = path.join(dir, f)
    const rel = path.relative(dist, full).split(path.sep).join('/')
    if (rel === 'adventure-host.mjs') continue
    if (fs.statSync(full).isDirectory()) walk(full)
    else assets[rel] = fs.readFileSync(full).toString('base64')
  }
}
walk(dist)
const server = fs.readFileSync(path.join(root, 'lan', 'server.mjs'), 'utf8')
const out = `#!/usr/bin/env node\n// Adventure Builder LAN host (generated). Run: node adventure-host.mjs\nglobalThis.__ASSETS__ = ${JSON.stringify(assets)};\n${server}`
fs.writeFileSync(path.join(dist, 'adventure-host.mjs'), out, { mode: 0o755 })
console.log(`lan host: dist/adventure-host.mjs (${(out.length / 1048576).toFixed(1)} MB, ${Object.keys(assets).length} files)`)
