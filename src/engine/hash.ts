/**
 * Stable content hash of an adventure, stored in saves to detect "this save was made
 * against a different version of the adventure". Implemented (small, no ticket).
 */
import type { Adventure } from '../schema'
import { seedFrom } from './rng'

/** JSON.stringify with sorted keys so key order doesn't change the hash. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']'
  const obj = value as Record<string, unknown>
  return (
    '{' +
    Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort()
      .map((k) => JSON.stringify(k) + ':' + stableStringify(obj[k]))
      .join(',') +
    '}'
  )
}

/** Excludes editor-only fields (positions, viewport, timestamps) so moving nodes doesn't invalidate saves. */
export function hashAdventure(adventure: Adventure): string {
  const { editor: _e, createdAt: _c, updatedAt: _u, ...rest } = adventure
  const stripped = {
    ...rest,
    nodes: rest.nodes.map(({ position: _p, ...n }) => n),
  }
  return seedFrom(stableStringify(stripped)).toString(16).padStart(8, '0')
}
