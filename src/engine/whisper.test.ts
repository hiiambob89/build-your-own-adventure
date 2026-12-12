import { describe, expect, it } from 'vitest'
import { buildView, playerLog } from '../player/viewModel'
import { adventure, Driver } from './testkit'
import { validateAdventure } from './validate'

function adv() {
  return adventure({
    characters: [
      { id: 'mira', name: 'Mira', stats: {}, tags: [], items: [] },
      { id: 'theo', name: 'Theo', stats: {}, tags: [], items: [] },
    ] as never,
    nodes: [
      {
        id: 'a',
        type: 'start',
        title: 'Altar',
        text: 'He breathes again.',
        position: { x: 0, y: 0 },
        tags: [],
        choices: [
          {
            id: 'c',
            label: 'Lean in',
            resolution: { type: 'goto', to: '$stay' },
            effects: [{ type: 'whisper', target: 'actingCharacter', text: 'The word is ashes. Do not trust him.', cover: '{whisper.name} leans close to the stranger.' }],
          },
        ],
      },
    ] as never,
  })
}

describe('whisper', () => {
  it('only the target player sees the words; others see the cover; the TV sees no words; the DM sees all', () => {
    const a = adv()
    const d = new Driver(a, 1)
    d.act({ type: 'takeChoice', choiceId: 'c', actorIds: ['mira'] })
    const words = 'The word is ashes. Do not trust him.'
    const texts = (viewer: string[] | 'all', dm = false) => playerLog(buildView(a, d.state, viewer).recent, dm).map((l) => l.text)
    expect(texts(['mira'])).toContain(`🤫 For Mira only: ${words}`)
    expect(texts(['mira'])).toContain('Mira leans close to the stranger.')
    expect(texts(['theo']).join('\n')).not.toContain('ashes')
    expect(texts(['theo'])).toContain('Mira leans close to the stranger.')
    expect(texts([]).join('\n')).not.toContain('ashes') // the TV
    expect(texts('all', true)).toContain(`🤫 For Mira only: ${words}`)
  })

  it('{whisper.name} in a whisper is a known placeholder', () => {
    expect(validateAdventure(adv()).filter((p) => p.code === 'badPlaceholder')).toEqual([])
  })
})

describe('message pop-ups', () => {
  it('a message with popup is logged as a pop-up card with that title (blank title → a default)', () => {
    const adv = adventure({
      nodes: [
        {
          id: 'a', type: 'start', title: 'A', text: '', position: { x: 0, y: 0 }, tags: [],
          choices: [
            { id: 'c1', label: 'Ask', resolution: { type: 'goto', to: '$stay' }, effects: [{ type: 'message', text: 'The door says no.', popup: 'The door' }] },
            { id: 'c2', label: 'Ask again', resolution: { type: 'goto', to: '$stay' }, effects: [{ type: 'message', text: 'Still no.', popup: '' }, { type: 'message', text: 'Plain.' }] },
          ],
        },
      ] as never,
    })
    const d = new Driver(adv, 1)
    d.choose('Ask')
    expect(d.state.log.find((l) => l.message === 'The door says no.')?.detail?.popup).toBe('The door')
    d.choose('Ask again')
    expect(d.state.log.find((l) => l.message === 'Still no.')?.detail?.popup).toBe('What happens')
    expect(d.state.log.find((l) => l.message === 'Plain.')?.detail?.popup).toBeUndefined()
  })
})
