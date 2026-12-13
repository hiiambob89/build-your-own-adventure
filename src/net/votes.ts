/** Voting on what the party does next. Pure functions over the lobby, so they're easy to test.
 * - Every player has at most one vote. Voting for something moves their vote there.
 * - A choice on the list becomes a votable item when someone first votes for it, and goes away when nobody does.
 * - A typed action is a player's own item: one per player (a new one replaces the old), and others can vote for it.
 * - The DM makes the final call; a room change clears everything. */
import type { Action } from '../schema'
import type { Lobby, Proposal } from './protocol'

/** Two votes are for the same thing when they'd take the same choice (with the same item); who'd do it is the DM's call. */
export function voteKey(a: Action): string {
  if (a.type === 'takeChoice') return `choice:${a.choiceId}:${a.itemId ?? ''}`
  if (a.type === 'takePlacement') return `take:${a.placementId}`
  return JSON.stringify({ ...a, actorIds: undefined })
}

/** Move a player's vote to `id` (or take it back with `undefined`). Items nobody votes for disappear, unless someone typed them. */
export function castVote(l: Lobby, clientId: string, id: string | undefined): Lobby {
  const proposals = l.proposals
    .map((p) => {
      const voters = p.voters.filter((v) => v !== clientId)
      return { ...p, voters: p.id === id ? [...voters, clientId] : voters }
    })
    .filter((p) => p.custom || p.voters.length > 0)
  return { ...l, proposals }
}

/** A vote from a phone: for a choice (joins the item for it, or starts one) or a typed action (replaces this player's last one). */
export function addVote(l: Lobby, clientId: string, p: Omit<Proposal, 'voters' | 'clientId'>): Lobby {
  if (p.custom) {
    const kept = l.proposals.filter((x) => !(x.custom && x.clientId === clientId))
    return castVote({ ...l, proposals: [...kept, { ...p, clientId, voters: [] }] }, clientId, p.id)
  }
  const same = l.proposals.find((x) => !x.custom && voteKey(x.action) === voteKey(p.action))
  if (same) return castVote(l, clientId, same.id)
  return castVote({ ...l, proposals: [...l.proposals, { ...p, clientId, voters: [] }] }, clientId, p.id)
}

/** Take back: drop my vote; if it's my own typed action, drop it too. */
export function takeBack(l: Lobby, clientId: string, id: string): Lobby {
  const mineTyped = l.proposals.find((p) => p.id === id && p.custom && p.clientId === clientId)
  const out = castVote(l, clientId, undefined)
  return mineTyped ? { ...out, proposals: out.proposals.filter((p) => p.id !== id) } : out
}

/** Everything about a player goes: their votes and their typed action (removed or muted players). */
export function dropPlayer(l: Lobby, clientId: string): Lobby {
  const out = castVote(l, clientId, undefined)
  return { ...out, proposals: out.proposals.filter((p) => !(p.custom && p.clientId === clientId)) }
}

/** After the DM decides: the decided item goes, and the votes on the list's choices are spent. Typed actions stay (with their votes) until the room changes. */
export function afterDecision(l: Lobby, decidedId: string): Lobby {
  return { ...l, proposals: l.proposals.filter((p) => p.id !== decidedId && p.custom) }
}

/** Most votes first; ties keep the order they were put up. */
export function byVotes(ps: Proposal[]): Proposal[] {
  return ps.map((p, i) => [p, i] as const).sort((a, b) => b[0].voters.length - a[0].voters.length || a[1] - b[1]).map(([p]) => p)
}
