import { describe, expect, it } from 'vitest'
import type { Lobby } from './protocol'
import { addVote, afterDecision, byVotes, castVote, dropPlayer, takeBack } from './votes'

const lobby = (): Lobby => ({ players: [], claims: {}, proposals: [], approval: true })
const choice = (id: string, choiceId: string, actor = 'a') => ({ id, label: choiceId, action: { type: 'takeChoice' as const, choiceId, actorIds: [actor] } })
const typed = (id: string, text: string) => ({ id, label: text, custom: true, action: { type: 'tryCommand' as const, text } })

describe('votes', () => {
  it('votes for the same choice gather on one item, whoever would do it', () => {
    let l = addVote(lobby(), 'sam', choice('p1', 'north', 'rook'))
    l = addVote(l, 'lee', choice('p2', 'north', 'wren'))
    expect(l.proposals).toHaveLength(1)
    expect(l.proposals[0].voters).toEqual(['sam', 'lee'])
  })
  it('one vote each: voting again moves it; an item nobody votes for goes away', () => {
    let l = addVote(lobby(), 'sam', choice('p1', 'north'))
    l = addVote(l, 'sam', choice('p2', 'south'))
    expect(l.proposals.map((p) => [p.label, p.voters])).toEqual([['south', ['sam']]])
  })
  it('a typed action is votable, one per player, and a new one replaces the old', () => {
    let l = addVote(lobby(), 'kay', typed('t1', 'search the bed'))
    l = castVote(l, 'sam', 't1')
    expect(l.proposals[0].voters).toEqual(['kay', 'sam'])
    l = addVote(l, 'kay', typed('t2', 'kick the door'))
    expect(l.proposals.map((p) => p.label)).toEqual(['kick the door'])
    expect(l.proposals[0].voters).toEqual(['kay'])
  })
  it('my typed action stays when I vote for something else; others keep theirs', () => {
    let l = addVote(lobby(), 'kay', typed('t1', 'search the bed'))
    l = addVote(l, 'lee', typed('t2', 'listen'))
    l = addVote(l, 'kay', choice('p1', 'north'))
    expect(l.proposals.map((p) => [p.label, p.voters])).toEqual([
      ['search the bed', []],
      ['listen', ['lee']],
      ['north', ['kay']],
    ])
  })
  it('take back: drops my vote, and my typed action if it’s mine', () => {
    let l = addVote(lobby(), 'kay', typed('t1', 'search the bed'))
    l = castVote(l, 'sam', 't1')
    expect(takeBack(l, 'sam', 't1').proposals[0].voters).toEqual(['kay'])
    expect(takeBack(l, 'kay', 't1').proposals).toEqual([])
  })
  it('after the DM decides, choice votes are spent; typed actions stay', () => {
    let l = addVote(lobby(), 'kay', typed('t1', 'search'))
    l = addVote(l, 'sam', choice('p1', 'north'))
    l = addVote(l, 'lee', choice('p2', 'south'))
    expect(afterDecision(l, 'p1').proposals.map((p) => p.id)).toEqual(['t1'])
  })
  it('removing or muting a player drops their votes and their typed action', () => {
    let l = addVote(lobby(), 'kay', typed('t1', 'search'))
    l = castVote(l, 'sam', 't1')
    l = addVote(l, 'lee', choice('p1', 'north'))
    l = castVote(l, 'kay', 'p1')
    expect(dropPlayer(l, 'kay').proposals.map((p) => [p.id, p.voters])).toEqual([['p1', ['lee']]])
  })
  it('most votes first', () => {
    let l = addVote(lobby(), 'a', choice('p1', 'x'))
    l = addVote(l, 'b', choice('p2', 'y'))
    l = castVote(l, 'c', 'p2')
    expect(byVotes(l.proposals).map((p) => p.id)).toEqual(['p2', 'p1'])
  })
})
