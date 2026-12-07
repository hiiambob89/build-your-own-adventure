/** Constructors for fresh content. Use these instead of hand-building objects. */
import { nanoid } from 'nanoid'
import { ADVENTURE_SCHEMA_VERSION, type Adventure } from './adventure'
import { SYSTEM_TAGS } from './common'
import { DEFAULT_SETTINGS, type StoryNode, type TagDef } from './content'

export const newId = (): string => nanoid(10)

export function systemTags(): TagDef[] {
  return [
    {
      id: SYSTEM_TAGS.dead,
      name: 'Dead',
      kind: 'status',
      scopes: ['character', 'enemy'],
      system: true,
      description: 'Cannot act. Applied at 0 HP when death is enabled.',
    },
    {
      id: SYSTEM_TAGS.ghost,
      name: 'Ghost',
      kind: 'status',
      scopes: ['character'],
      system: true,
      description: 'Dead but may take choices marked ghost-allowed.',
    },
    {
      id: SYSTEM_TAGS.allowSplit,
      name: 'Allow split',
      kind: 'plain',
      scopes: ['node'],
      system: true,
      description: 'The party may split up at this node.',
    },
  ]
}

export function newNode(type: StoryNode['type'], position = { x: 0, y: 0 }, title = ''): StoryNode {
  return {
    id: newId(),
    type,
    title: title || (type === 'start' ? 'Start' : type === 'ending' ? 'The End' : 'New scene'),
    text: '',
    position,
    tags: [],
    choices: [],
    ...(type === 'ending' ? { ending: { kind: 'neutral' as const } } : {}),
  }
}

export function createEmptyAdventure(title = 'Untitled adventure'): Adventure {
  const now = new Date().toISOString()
  const start = newNode('start', { x: 0, y: 0 })
  return {
    schemaVersion: ADVENTURE_SCHEMA_VERSION,
    kind: 'adventure',
    id: newId(),
    title,
    createdAt: now,
    updatedAt: now,
    settings: { ...DEFAULT_SETTINGS },
    stats: [],
    tags: systemTags(),
    classes: [],
    characters: [],
    items: [],
    enemies: [],
    nodes: [start],
    pools: [],
  }
}
