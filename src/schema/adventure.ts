/** The adventure file (authored content). */
import { z } from 'zod'
import { Id } from './common'
import { TriggerSchema } from './logic'
import {
  CampaignSettings,
  CharacterDef,
  CurrencyDef,
  ShopDef,
  ClassDef,
  EncounterPool,
  EnemyDef,
  ItemDef,
  LoreEntry,
  ScatterRule,
  StatDef,
  StoryNode,
  TagDef,
} from './content'

export const ADVENTURE_SCHEMA_VERSION = 1

export const Adventure = z.object({
  schemaVersion: z.literal(ADVENTURE_SCHEMA_VERSION),
  kind: z.literal('adventure'),
  id: Id,
  title: z.string(),
  description: z.string().optional(),
  author: z.string().optional(),
  createdAt: z.string().optional(), // ISO
  updatedAt: z.string().optional(), // ISO
  settings: CampaignSettings,
  stats: z.array(StatDef),
  tags: z.array(TagDef), // must include the system tags (dead, ghost, allow-split)
  classes: z.array(ClassDef),
  characters: z.array(CharacterDef),
  items: z.array(ItemDef),
  enemies: z.array(EnemyDef),
  nodes: z.array(StoryNode), // exactly one node with type 'start'
  pools: z.array(EncounterPool),
  triggers: z.array(TriggerSchema).optional(), // global rules, always active
  lore: z.array(LoreEntry).optional(),
  currencies: z.array(CurrencyDef).optional(),
  shops: z.array(ShopDef).optional(),
  scatter: z.array(ScatterRule).optional(),
  editor: z
    .object({
      viewport: z.object({ x: z.number(), y: z.number(), zoom: z.number() }).optional(),
      // purely visual grouping of nodes on the canvas (no gameplay effect)
      folders: z
        .array(
          z.object({
            id: Id,
            name: z.string(),
            color: z.string().optional(),
            collapsed: z.boolean().optional(),
            nodeIds: z.array(Id),
            parentId: z.string().optional(), // folders can nest
          }),
        )
        .optional(),
    })
    .optional(),
})
export type Adventure = z.infer<typeof Adventure>
