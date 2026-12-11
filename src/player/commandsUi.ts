import type { Adventure } from '../schema'

/** Show the "Try something…" box only for adventures that have something to find by typing. */
export const hasTriggerWords = (a: Adventure) =>
  [...a.nodes, ...a.pools.flatMap((p) => p.entries.map((e) => e.node))].some((n) => n.choices.some((c) => c.secret || c.keywords?.length || c.commands?.some((x) => x.keywords.length)))
