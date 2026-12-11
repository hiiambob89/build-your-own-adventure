/**
 * Load pipeline for every file type: parse JSON → check kind/version → migrate → zod validate.
 *
 * RULES (see AGENTS.md):
 * - Any change to Adventure or RunState shape bumps the version constant and adds a migration here.
 * - migrations[n] upgrades a version-n object to version n+1. Never edit an existing migration.
 * - Every migration ships with a fixture (fixtures/adventure.vN.json) and a test.
 */
import type { z } from 'zod'
import { Adventure, ADVENTURE_SCHEMA_VERSION } from '../adventure'
import { RunState, SAVE_SCHEMA_VERSION } from '../run'
import { Library, LIBRARY_SCHEMA_VERSION } from '../library'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Migration = (old: any) => any

/** adventureMigrations[n]: v(n) -> v(n+1). Empty while we're on v1. */
export const adventureMigrations: Record<number, Migration> = {}
/** saveMigrations[n]: v(n) -> v(n+1). */
export const saveMigrations: Record<number, Migration> = {}
/** libraryMigrations[n]: v(n) -> v(n+1). */
export const libraryMigrations: Record<number, Migration> = {}

export type LoadError = { path: string; message: string }
export type LoadResult<T> = { ok: true; data: T; migratedFrom?: number; repaired?: LoadError[] } | { ok: false; errors: LoadError[] }

function runChain(
  raw: unknown,
  kind: 'adventure' | 'save' | 'library',
  current: number,
  migrations: Record<number, Migration>,
): { ok: true; data: unknown; from: number } | { ok: false; errors: LoadError[] } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, errors: [{ path: '', message: 'File is not a JSON object.' }] }
  }
  const obj = raw as Record<string, unknown>
  if (obj.kind !== kind) {
    return { ok: false, errors: [{ path: 'kind', message: `Expected a ${kind} file but got "${String(obj.kind)}".` }] }
  }
  const v = obj.schemaVersion
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) {
    return { ok: false, errors: [{ path: 'schemaVersion', message: 'Missing or invalid schemaVersion.' }] }
  }
  if (v > current) {
    return { ok: false, errors: [{ path: 'schemaVersion', message: `This file was made with a newer version of the app (v${v}; this app supports up to v${current}).` }] }
  }
  let data: any = structuredClone(obj)
  for (let n = v; n < current; n++) {
    const m = migrations[n]
    if (!m) return { ok: false, errors: [{ path: 'schemaVersion', message: `No migration from v${n}.` }] }
    data = m(data)
    data.schemaVersion = n + 1
  }
  return { ok: true, data, from: v }
}

function zodErrors(err: z.ZodError): LoadError[] {
  return err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
}

function load<T>(raw: unknown, kind: 'adventure' | 'save' | 'library', current: number, migrations: Record<number, Migration>, schema: z.ZodType<T>): LoadResult<T> {
  const chained = runChain(raw, kind, current, migrations)
  if (!chained.ok) return chained
  const parsed = schema.safeParse(chained.data)
  const migratedFrom = chained.from < current ? chained.from : undefined
  if (parsed.success) return { ok: true, data: parsed.data, migratedFrom }
  if (kind !== 'adventure') return { ok: false, errors: zodErrors(parsed.error) }
  const fixed = repair(chained.data, schema)
  if (fixed) return { ok: true, data: fixed.data, migratedFrom, repaired: fixed.removed }
  return { ok: false, errors: zodErrors(parsed.error) }
}

type Path = PropertyKey[]
const at = (root: unknown, path: Path): unknown => path.reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<PropertyKey, unknown>)[k] : undefined), root)

/**
 * Last resort for an adventure that no longer passes the schema (e.g. an editor bug wrote a bad value):
 * remove the smallest piece that's wrong — the field, or else the list entry holding it — and try again.
 * Never removes a whole scene, tag, item or character (or any top-level section). Returns what it removed, so the person can be told.
 */
function repair<T>(raw: unknown, schema: z.ZodType<T>): { data: T; removed: LoadError[] } | undefined {
  const data = structuredClone(raw)
  const removed: LoadError[] = []
  const tried = new Set<string>()
  for (let round = 0; round < 200; round++) {
    const r = schema.safeParse(data)
    if (r.success) return { data: r.data, removed }
    const issue = r.error.issues[0]
    // numbers: round a decimal, raise a too-small one to the minimum (keeps the value instead of dropping it)
    const holder = at(data, issue.path.slice(0, -1)) as Record<PropertyKey, unknown> | undefined
    const leaf = issue.path[issue.path.length - 1]
    const cur = holder && typeof holder === 'object' ? holder[leaf as string] : undefined
    if (typeof cur === 'number' && Number.isFinite(cur) && holder) {
      const min = (issue as { minimum?: number | bigint }).minimum
      const next =
        issue.code === 'too_small' && min !== undefined
          ? Number(min)
          : issue.code === 'too_big' && (issue as { maximum?: number | bigint }).maximum !== undefined
            ? Number((issue as { maximum?: number | bigint }).maximum)
            : Math.round(cur)
      if (next !== cur) {
        holder[leaf as string] = next
        removed.push({ path: issue.path.map(String).join('.'), message: `${issue.message} (set to ${next})` })
        continue
      }
    }
    // deepest first; each level only once, then climb to the list entry / parent
    let done = false
    // k >= 3: never removes a whole scene, tag, item, character… (top-level list entries), only things inside them
    for (let k = issue.path.length; k >= 3 && !done; k--) {
      const key = issue.path.slice(0, k).map(String).join('.')
      if (tried.has(key)) continue
      tried.add(key)
      const parent = at(data, issue.path.slice(0, k - 1))
      const last = issue.path[k - 1]
      if (Array.isArray(parent) && typeof last === 'number') {
        parent.splice(last, 1)
        const prefix =
          issue.path
            .slice(0, k - 1)
            .map(String)
            .join('.') + '.'
        for (const t of [...tried]) if (t.startsWith(prefix)) tried.delete(t) // indices shifted
      } else if (parent && typeof parent === 'object') delete (parent as Record<PropertyKey, unknown>)[last as string]
      else continue
      // a removed parent covers any earlier attempt inside it
      for (let x = removed.length - 1; x >= 0; x--) if (removed[x].path.startsWith(key + '.')) removed.splice(x, 1)
      removed.push({ path: key, message: issue.message })
      done = true
    }
    if (!done) return undefined
  }
  return undefined
}

export function loadAdventure(raw: unknown): LoadResult<Adventure> {
  return load(raw, 'adventure', ADVENTURE_SCHEMA_VERSION, adventureMigrations, Adventure)
}

export function loadSave(raw: unknown): LoadResult<RunState> {
  return load(raw, 'save', SAVE_SCHEMA_VERSION, saveMigrations, RunState)
}

/** Convenience: parse a JSON string, then load. */
export function loadAdventureJson(text: string): LoadResult<Adventure> {
  try {
    return loadAdventure(JSON.parse(text))
  } catch (e) {
    return { ok: false, errors: [{ path: '', message: `Invalid JSON: ${(e as Error).message}` }] }
  }
}

export function loadSaveJson(text: string): LoadResult<RunState> {
  try {
    return loadSave(JSON.parse(text))
  } catch (e) {
    return { ok: false, errors: [{ path: '', message: `Invalid JSON: ${(e as Error).message}` }] }
  }
}

export function loadLibrary(raw: unknown): LoadResult<Library> {
  return load(raw, 'library', LIBRARY_SCHEMA_VERSION, libraryMigrations, Library)
}

export function loadLibraryJson(text: string): LoadResult<Library> {
  try {
    return loadLibrary(JSON.parse(text))
  } catch (e) {
    return { ok: false, errors: [{ path: '', message: `Invalid JSON: ${(e as Error).message}` }] }
  }
}
