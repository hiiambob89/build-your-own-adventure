/**
 * Library files: reusable lists of defs (stats, tags, classes, items, enemies, pools, currencies, lore, shops)
 * that can be exported from one adventure and merged into another. Own kind + schemaVersion.
 */
import { z } from 'zod'
import type { Adventure } from './adventure'
import { AbilityDef, CharacterDef, ClassDef, CurrencyDef, EncounterPool, EnemyDef, ItemDef, LoreEntry, ShopDef, StatDef, TagDef } from './content'

export const LIBRARY_SCHEMA_VERSION = 1

export const LIBRARY_SECTIONS = ['stats', 'tags', 'classes', 'characters', 'abilities', 'items', 'enemies', 'pools', 'currencies', 'lore', 'shops'] as const
export type LibrarySection = (typeof LIBRARY_SECTIONS)[number]

export const Library = z.object({
  schemaVersion: z.literal(LIBRARY_SCHEMA_VERSION),
  kind: z.literal('library'),
  name: z.string(),
  description: z.string().optional(),
  stats: z.array(StatDef).optional(),
  tags: z.array(TagDef).optional(),
  classes: z.array(ClassDef).optional(),
  characters: z.array(CharacterDef).optional(),
  abilities: z.array(AbilityDef).optional(),
  items: z.array(ItemDef).optional(),
  enemies: z.array(EnemyDef).optional(),
  pools: z.array(EncounterPool).optional(),
  currencies: z.array(CurrencyDef).optional(),
  lore: z.array(LoreEntry).optional(),
  shops: z.array(ShopDef).optional(),
})
export type Library = z.infer<typeof Library>

/** Pull the chosen sections out of an adventure as a library (system tags are left out). */
export function extractLibrary(adv: Adventure, sections: readonly LibrarySection[] = LIBRARY_SECTIONS, name = `${adv.title} library`): Library {
  const lib: Library = { schemaVersion: LIBRARY_SCHEMA_VERSION, kind: 'library', name }
  for (const s of sections) {
    let list = structuredClone((adv[s] ?? []) as { id: string; system?: boolean }[])
    if (s === 'tags') list = list.filter((t) => !t.system)
    ;(lib as Record<string, unknown>)[s] = list
  }
  return lib
}

export type MergeMode = 'skip' | 'replace'
export interface MergeReport {
  added: Record<string, number>
  skipped: Record<string, number>
  replaced: Record<string, number>
}

/**
 * Merge a library into an adventure. On id clash: 'skip' keeps the adventure's version,
 * 'replace' overwrites it. Ids are never renamed, so references inside the library stay valid.
 * Pure: returns a new adventure.
 */
export function mergeLibrary(adv: Adventure, lib: Library, mode: MergeMode = 'skip', sections: readonly LibrarySection[] = LIBRARY_SECTIONS): { adventure: Adventure; report: MergeReport } {
  const out = structuredClone(adv)
  const bag = out as unknown as Record<string, unknown>
  const report: MergeReport = { added: {}, skipped: {}, replaced: {} }
  for (const s of sections) {
    const incoming = (lib[s] ?? []) as { id: string; system?: boolean }[]
    if (!incoming.length) continue
    const list = [...((bag[s] ?? []) as { id: string; system?: boolean }[])]
    for (const def of incoming) {
      const i = list.findIndex((d) => d.id === def.id)
      if (i < 0) {
        list.push(structuredClone(def))
        report.added[s] = (report.added[s] ?? 0) + 1
      } else if (mode === 'replace' && !list[i].system) {
        list[i] = structuredClone(def)
        report.replaced[s] = (report.replaced[s] ?? 0) + 1
      } else {
        report.skipped[s] = (report.skipped[s] ?? 0) + 1
      }
    }
    bag[s] = list
  }
  return { adventure: out, report }
}

export function describeMerge(r: MergeReport): string {
  const part = (label: string, m: Record<string, number>) => {
    const e = Object.entries(m)
    return e.length ? `${label} ${e.map(([k, n]) => `${n} ${k}`).join(', ')}` : ''
  }
  return [part('Added', r.added), part('replaced', r.replaced), part('skipped (already there)', r.skipped)].filter(Boolean).join('; ') || 'Nothing to add.'
}
