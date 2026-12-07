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
export type LoadResult<T> = { ok: true; data: T; migratedFrom?: number } | { ok: false; errors: LoadError[] }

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
    return {
      ok: false,
      errors: [{ path: 'kind', message: `Expected a ${kind} file but got "${String(obj.kind)}".` }],
    }
  }
  const v = obj.schemaVersion
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) {
    return { ok: false, errors: [{ path: 'schemaVersion', message: 'Missing or invalid schemaVersion.' }] }
  }
  if (v > current) {
    return {
      ok: false,
      errors: [
        {
          path: 'schemaVersion',
          message: `This file was made with a newer version of the app (v${v}; this app supports up to v${current}).`,
        },
      ],
    }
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

function load<T>(
  raw: unknown,
  kind: 'adventure' | 'save' | 'library',
  current: number,
  migrations: Record<number, Migration>,
  schema: z.ZodType<T>,
): LoadResult<T> {
  const chained = runChain(raw, kind, current, migrations)
  if (!chained.ok) return chained
  const parsed = schema.safeParse(chained.data)
  if (!parsed.success) return { ok: false, errors: zodErrors(parsed.error) }
  return { ok: true, data: parsed.data, migratedFrom: chained.from < current ? chained.from : undefined }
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
