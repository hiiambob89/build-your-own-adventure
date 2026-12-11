/**
 * Persistence in localStorage + JSON file import/export.
 *
 * Keys (prefixed so other github.io apps don't collide):
 *   cyoa:v1:adventures            → AdventureMeta[]
 *   cyoa:v1:adventure:<id>        → Adventure JSON
 *   cyoa:v1:saves:<adventureId>   → SaveMeta[]
 *   cyoa:v1:save:<slotId>         → RunState JSON
 *   cyoa:v1:prefs                 → Prefs
 *
 * Every read goes through loadAdventure/loadSave (migrate + validate). Never trust stored JSON.
 * Every localStorage call is wrapped: private mode / quota errors surface as results, never throws.
 */
import { loadAdventure, loadAdventureJson, loadSave, loadSaveJson, type Adventure, type LoadError, type RunState } from '../schema'

const P = 'cyoa:v1:'
export const AUTOSAVE_SLOT = 'autosave'

export interface AdventureMeta {
  id: string
  title: string
  updatedAt: string
}
export interface SaveMeta {
  slotId: string
  adventureId: string
  name: string
  savedAt: string
  nodeTitle: string
}
export interface Prefs {
  lastAdventureId?: string
  theme?: 'parchment' | 'plain'
  turn?: { urls: string | string[]; username?: string; credential?: string }[] // optional TURN relay for hosting
  turnText?: string // what the DM pasted (shown back in the box)
}

export type StoreResult = { ok: true } | { ok: false; error: string }

/** Storage backend (injectable for tests). */
export interface KV {
  getItem(k: string): string | null
  setItem(k: string, v: string): void
  removeItem(k: string): void
  key(i: number): string | null
  readonly length: number
}

let kv: KV | undefined
export function setStorage(backend: KV | undefined) {
  kv = backend
}
function store(): KV | undefined {
  if (kv) return kv
  try {
    return typeof localStorage !== 'undefined' ? localStorage : undefined
  } catch {
    return undefined
  }
}

function read<T>(key: string): T | undefined {
  try {
    const raw = store()?.getItem(P + key)
    return raw ? (JSON.parse(raw) as T) : undefined
  } catch {
    return undefined
  }
}

function write(key: string, value: unknown): StoreResult {
  const s = store()
  if (!s) return { ok: false, error: 'Browser storage is not available (private mode?). Export your work to keep it.' }
  try {
    s.setItem(P + key, JSON.stringify(value))
    return { ok: true }
  } catch (e) {
    const quota = e instanceof DOMException && (e.name === 'QuotaExceededError' || e.code === 22)
    return { ok: false, error: quota ? 'Browser storage is full. Export adventures/saves you don’t need and delete them.' : String(e) }
  }
}

function remove(key: string) {
  try {
    store()?.removeItem(P + key)
  } catch {
    /* ignore */
  }
}

/** Approximate bytes used by this app. */
export function storageUsed(): number {
  const s = store()
  if (!s) return 0
  let n = 0
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i)
    if (k?.startsWith(P)) n += (s.getItem(k)?.length ?? 0) * 2
  }
  return n
}
export const STORAGE_WARN_BYTES = 4 * 1024 * 1024

// ---------------------------------------------------------------------------
// Adventures
// ---------------------------------------------------------------------------

export function listAdventures(): AdventureMeta[] {
  return (read<AdventureMeta[]>('adventures') ?? []).filter((m) => m && typeof m.id === 'string').sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
}

export function getAdventure(id: string): { ok: true; data: Adventure; repaired?: LoadError[] } | { ok: false; errors: LoadError[] } {
  const raw = read<unknown>(`adventure:${id}`)
  if (raw === undefined) return { ok: false, errors: [{ path: '', message: 'Not found.' }] }
  return loadAdventure(raw)
}

export function saveAdventure(adv: Adventure): StoreResult {
  const r = write(`adventure:${adv.id}`, adv)
  if (!r.ok) return r
  const list = (read<AdventureMeta[]>('adventures') ?? []).filter((m) => m.id !== adv.id)
  list.push({ id: adv.id, title: adv.title, updatedAt: adv.updatedAt ?? new Date().toISOString() })
  return write('adventures', list)
}

export function deleteAdventure(id: string) {
  remove(`adventure:${id}`)
  write(
    'adventures',
    (read<AdventureMeta[]>('adventures') ?? []).filter((m) => m.id !== id),
  )
  for (const s of listSaves(id)) deleteSave(id, s.slotId)
  remove(`saves:${id}`)
}

// ---------------------------------------------------------------------------
// Saves
// ---------------------------------------------------------------------------

export function listSaves(adventureId: string): SaveMeta[] {
  return (read<SaveMeta[]>(`saves:${adventureId}`) ?? []).filter((m) => m && typeof m.slotId === 'string').sort((a, b) => (b.savedAt ?? '').localeCompare(a.savedAt ?? ''))
}

const saveKey = (adventureId: string, slotId: string) => `save:${adventureId}:${slotId}`

export function writeSave(adventureId: string, slotId: string, name: string, run: RunState, nodeTitle: string): StoreResult {
  const r = write(saveKey(adventureId, slotId), run)
  if (!r.ok) return r
  const list = (read<SaveMeta[]>(`saves:${adventureId}`) ?? []).filter((m) => m.slotId !== slotId)
  list.push({ slotId, adventureId, name, savedAt: new Date().toISOString(), nodeTitle })
  return write(`saves:${adventureId}`, list)
}

export function readSave(adventureId: string, slotId: string) {
  const raw = read<unknown>(saveKey(adventureId, slotId))
  if (raw === undefined) return { ok: false as const, errors: [{ path: '', message: 'Save not found.' }] }
  return loadSave(raw)
}

export function deleteSave(adventureId: string, slotId: string) {
  remove(saveKey(adventureId, slotId))
  write(
    `saves:${adventureId}`,
    (read<SaveMeta[]>(`saves:${adventureId}`) ?? []).filter((m) => m.slotId !== slotId),
  )
}

// ---------------------------------------------------------------------------
// Prefs
// ---------------------------------------------------------------------------

export function getPrefs(): Prefs {
  return read<Prefs>('prefs') ?? {}
}
export function setPrefs(p: Prefs) {
  write('prefs', { ...getPrefs(), ...p })
}

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

export function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'untitled'
  )
}

/** Trigger a browser download of JSON. */
export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const exportAdventure = (adv: Adventure) => downloadJson(`${slugify(adv.title)}.adventure.json`, adv)
/** Download a stored adventure exactly as saved, even one that no longer loads (so nothing is lost). */
export function exportRawAdventure(id: string, title: string) {
  const raw = read<unknown>(`adventure:${id}`)
  if (raw !== undefined) downloadJson(`${slugify(title)}.adventure.json`, raw)
}
export const exportSave = (adv: Adventure, run: RunState) => downloadJson(`${slugify(adv.title)}.save.json`, run)

/** Read a picked file and parse it as an adventure or a save. */
export async function parseFile(file: File) {
  const text = await file.text()
  try {
    const kind = (JSON.parse(text) as { kind?: string }).kind
    if (kind === 'save') return { kind: 'save' as const, result: loadSaveJson(text) }
  } catch {
    /* fall through to adventure parse for the error message */
  }
  return { kind: 'adventure' as const, result: loadAdventureJson(text) }
}
