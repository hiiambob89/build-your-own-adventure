/**
 * Ready-made logic to start from. Ids are placeholders the author re-points at their own items/tags/stats.
 * Each recipe is a function of the adventure so it can pick sensible defaults (first item, first stat…).
 */
import type { Adventure, Effect } from '../../schema'

export interface Recipe {
  id: string
  name: string
  description: string
  build: (a: Adventure) => Effect[]
}

const first = <T extends { id: string }>(xs: T[] | undefined, fallback: string) => xs?.[0]?.id ?? fallback
const statOr = (a: Adventure, name: string) => a.stats.find((s) => s.id.toUpperCase() === name || s.name.toLowerCase().startsWith(name.toLowerCase()))?.id ?? first(a.stats, name)

export const RECIPES: Recipe[] = [
  {
    id: 'altar',
    name: 'Altar / sacrifice',
    description: 'If the group has an item, take it and revive the first who died; otherwise everyone loses half their HP.',
    build: (a) => [
      {
        type: 'if',
        when: { type: 'hasItem', target: 'anyInGroup', itemId: first(a.items, 'relic') },
        then: [
          { type: 'removeItem', target: 'anyInGroup', itemId: first(a.items, 'relic'), qty: 1 },
          { type: 'revive', target: { type: 'select', pick: 'firstDied', from: 'party', includeDead: true }, hp: { type: 'percentOf', of: 'maxHp', value: 50 }, as: 'revived' },
          { type: 'message', text: 'Light floods the room.' },
        ],
        else: [
          { type: 'damage', target: { type: 'select', pick: 'all', from: 'encounter' }, amount: { type: 'percentOf', of: 'currentHp', value: 50 } },
          { type: 'message', text: 'The altar drinks. Everyone feels half their life drain away.' },
        ],
      },
    ],
  },
  {
    id: 'trap',
    name: 'Trap (dodge or get hurt)',
    description: 'Roll against Dexterity; on a failure a random group member takes damage.',
    build: (a) => [
      {
        type: 'roll',
        label: 'Dodge the trap',
        chance: { base: 50, modifiers: [{ type: 'perStatPoint', target: 'actingCharacter', statId: statOr(a, 'DEX'), perPoint: 5, above: 3 }] },
        success: [{ type: 'message', text: 'You spot the tripwire just in time.' }],
        failure: [
          { type: 'damage', target: { type: 'select', pick: 'random', from: 'group' }, amount: { min: 1, max: 4 }, as: 'victim' },
          { type: 'message', text: 'Darts fly from the wall and hit {victim.name}!' },
        ],
      },
    ],
  },
  {
    id: 'shop-deal',
    name: 'Buy something (pay → get)',
    description: 'If the acting character can pay, take the money and give the item.',
    build: (a) => [
      {
        type: 'if',
        when: { type: 'hasMoney', target: 'actingCharacter', currencyId: first(a.currencies, 'gold'), min: 5 },
        then: [
          { type: 'takeMoney', target: 'actingCharacter', currencyId: first(a.currencies, 'gold'), amount: 5 },
          { type: 'giveItem', target: 'actingCharacter', itemId: first(a.items, 'item'), qty: 1 },
        ],
        else: [{ type: 'message', text: "You can't afford it." }],
      },
    ],
  },
  {
    id: 'blessing-curse',
    name: 'Blessing or curse (random)',
    description: 'A coin flip: heal fully, or gain a status tag.',
    build: (a) => [
      {
        type: 'random',
        options: [
          { weight: 50, label: 'Blessing', effects: [{ type: 'heal', target: 'actingCharacter', amount: { type: 'formula', formula: 'acting.maxHp - acting.hp' } }, { type: 'message', text: 'Warmth spreads through you.' }] },
          {
            weight: 50,
            label: 'Curse',
            effects: [{ type: 'addTag', target: 'actingCharacter', tagId: a.tags.find((t) => t.kind === 'status' && !t.system)?.id ?? 'cursed', categories: ['curse'] }, { type: 'message', text: 'A chill grips your heart.' }],
          },
        ],
      },
    ],
  },
  {
    id: 'returning-enemy',
    name: 'Returning enemy (remember a flee)',
    description: 'Set a world tag so an encounter that requires it can happen later.',
    build: () => [
      { type: 'addTag', target: 'game', tagId: 'fled-enemy' },
      { type: 'message', text: 'It escapes, swearing revenge.' },
    ],
  },
  {
    id: 'poison',
    name: 'Poison someone (3 turns)',
    description: 'Give a countdown status. Pair it with a tag that has a trigger + decay.',
    build: (a) => [{ type: 'addTag', target: 'actingCharacter', tagId: a.tags.find((t) => t.id === 'poisoned')?.id ?? 'poisoned', value: 3, categories: ['poison'] }],
  },
]
