import { z } from 'zod'

/**
 * Stable random id (nanoid). Never use array indices as ids.
 * Also used for references, which the editor leaves blank until something is picked ("give an item" before
 * any item exists): blank is allowed so the adventure still loads, and the validator reports it.
 */
export const Id = z.string()
export type Id = z.infer<typeof Id>

export const Cmp = z.enum(['<', '<=', '==', '!=', '>=', '>'])
export type Cmp = z.infer<typeof Cmp>

/** Inclusive integer range. */
export const Range = z.object({ min: z.number().int(), max: z.number().int() })
export type Range = z.infer<typeof Range>

export const TagInstance = z.object({ tagId: Id, value: z.number().optional() })
export type TagInstance = z.infer<typeof TagInstance>

/**
 * A node id, or a special target:
 * - '$return': pop the group's return stack (go back to the path after an inserted encounter)
 * - '$stay': stay in the current node WITHOUT re-entering it (no onEnter, beats keep their place) —
 *   used for exploring a room ("search the desk", "read the note")
 */
export const NodeRef = z.string() // blank until a scene is picked; the validator reports it
export type NodeRef = string
export const RETURN_REF = '$return'
export const STAY_REF = '$stay'

export const ItemStack = z.object({ itemId: Id, qty: z.number().int().min(1) })
export type ItemStack = z.infer<typeof ItemStack>

/** Built-in tag ids. They always exist and cannot be deleted in the editor. */
export const SYSTEM_TAGS = { dead: 'dead', ghost: 'ghost', allowSplit: 'allow-split' } as const
