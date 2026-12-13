/** Phone: what the party is voting on. One vote each; a typed action becomes something everyone can vote for. The DM decides. */
import type { Lobby } from './protocol'
import { byVotes, voteKey } from './votes'

/** Vote counts per choice id, for the badges on the choice buttons. */
export function choiceVotes(lobby: Lobby | undefined, me?: string): Record<string, { n: number; mine: boolean }> {
  const out: Record<string, { n: number; mine: boolean }> = {}
  for (const p of lobby?.proposals ?? []) {
    if (p.custom || p.action.type !== 'takeChoice' || !p.voters.length) continue
    const prev = out[p.action.choiceId] ?? { n: 0, mine: false }
    out[p.action.choiceId] = { n: prev.n + p.voters.length, mine: prev.mine || (!!me && p.voters.includes(me)) }
  }
  return out
}

export function VotePanel({ lobby, me, onVote, onTakeBack }: { lobby: Lobby; me: string; onVote: (id: string) => void; onTakeBack: (id: string) => void }) {
  const items = byVotes(lobby.proposals)
  const name = (clientId: string) => (clientId === me ? 'you' : (lobby.players.find((p) => p.clientId === clientId)?.name ?? 'someone'))
  const muted = lobby.muted?.includes(me)
  if (!items.length && !muted) return null
  return (
    <section className="card votes" aria-label="Votes">
      <h3>Votes</h3>
      {muted && <p className="member-sub">The DM muted you: you can’t vote or suggest things right now.</p>}
      {items.map((p) => {
        const mine = p.voters.includes(me)
        return (
          <div key={p.id} className={`vote-row${mine ? ' voted' : ''}`} data-key={voteKey(p.action)}>
            <span className="grow">
              {/* players see only the words typed, never what (if anything) they match */}
              <b>{p.action.type === 'tryCommand' ? `“${p.action.text}”` : p.label}</b>
              <span className="member-sub">
                {p.custom ? ` · ${name(p.clientId) === 'you' ? 'your idea' : `${name(p.clientId)}’s idea`}` : ''}
                {' · '}
                {p.voters.length ? `${p.voters.length} vote${p.voters.length === 1 ? '' : 's'} (${p.voters.map(name).join(', ')})` : 'no votes'}
              </span>
            </span>
            {mine || (p.custom && p.clientId === me) ? (
              <button className="btn small ghost" onClick={() => onTakeBack(p.id)}>
                Take back
              </button>
            ) : (
              !muted && (
                <button className="btn small" onClick={() => onVote(p.id)}>
                  Vote
                </button>
              )
            )}
          </div>
        )
      })}
      {items.some((p) => p.voters.length) && <p className="member-sub">Waiting for the DM to decide.</p>}
    </section>
  )
}
