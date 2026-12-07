/**
 * Share an adventure as a link: JSON → deflate (CompressionStream, built into browsers and Node) → base64url,
 * placed after the hash (#/s/1.<data>) so it never reaches the web server. "1." is the format version.
 */
import { loadAdventure, type Adventure, type LoadResult } from '../schema'

const PREFIX = '1.'

function toBase64Url(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}
async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream))
  return new Uint8Array(await out.arrayBuffer())
}

/** The adventure without editor-only state that doesn't matter to someone else (viewport, test parties). */
export function forSharing(adv: Adventure): Adventure {
  const editor = adv.editor ? { ...adv.editor, viewport: undefined, testParties: undefined } : undefined
  return { ...adv, editor }
}

export async function encodeAdventure(adv: Adventure): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(forSharing(adv)))
  return PREFIX + toBase64Url(await pipe(json, new CompressionStream('deflate-raw')))
}

export async function decodeAdventure(data: string): Promise<LoadResult<Adventure>> {
  try {
    if (!data.startsWith(PREFIX)) return { ok: false, errors: [{ path: '', message: 'This link is from a newer version of the app, or it got cut off.' }] }
    const bytes = await pipe(fromBase64Url(data.slice(PREFIX.length)), new DecompressionStream('deflate-raw'))
    return loadAdventure(JSON.parse(new TextDecoder().decode(bytes)))
  } catch {
    return { ok: false, errors: [{ path: '', message: 'This link is damaged or incomplete (it may have been cut off when it was pasted).' }] }
  }
}

export function shareUrl(data: string): string {
  return `${location.origin}${location.pathname}#/s/${data}`
}

/** The data part of a pasted link or hash ("…#/s/1.abc" → "1.abc"). */
export function dataFromLink(text: string): string | undefined {
  const m = text.trim().match(/#\/s\/([A-Za-z0-9._-]+)/)
  return m?.[1]
}
