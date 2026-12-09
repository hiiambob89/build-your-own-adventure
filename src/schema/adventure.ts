/** The adventure file (authored content). */
import { z } from 'zod'
import { Id, TagInstance } from './common'
import { TriggerSchema } from './logic'
import {
  AbilityDef,
  CampaignSettings,
  CharacterDef,
  CalcDef,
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

/** Editor-only: a preset party for the test lab (never affects real play). */
export const TestParty = z.object({
  id: Id,
  name: z.string(),
  characterIds: z.array(Id).optional(), // undefined = everyone
  overrides: z.record(
    z.string(),
    z.object({
      hp: z.number().int().optional(),
      maxHp: z.number().int().optional(),
      stats: z.record(z.string(), z.number()).optional(),
      tags: z.array(TagInstance).optional(), // replaces the character's tags
      items: z.record(z.string(), z.number().int()).optional(), // replaces the inventory
      money: z.record(z.string(), z.number().int()).optional(),
    }),
  ),
  gameTags: z.array(TagInstance).optional(),
  seed: z.number().int().optional(),
})
export type TestParty = z.infer<typeof TestParty>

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
  calcs: z.array(CalcDef).optional(), // reusable named formulas (calc.<id>)
  shops: z.array(ShopDef).optional(),
  abilities: z.array(AbilityDef).optional(), // combat abilities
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
      testParties: z.array(TestParty).optional(),
    })
    .optional(),
})
export type Adventure = z.infer<typeof Adventure>
