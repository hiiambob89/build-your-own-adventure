/** Requests from phones, pinned to the top of the DM screen so they can't be missed. Also shows a count in the tab title and plays a soft chime. */
import { useEffect, useRef } from 'react'
import { useHost } from './host'

function chime() {
  try {
    const ac = new AudioContext()
    const o = ac.createOscillator()
    const g = ac.createGain()
    o.frequency.value = 880
    g.gain.setValueAtTime(0.0001, ac.currentTime)
    g.gain.exponentialRampToValueAtTime(0.15, ac.currentTime + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.35)
    o.connect(g).connect(ac.destination)
    o.start()
    o.stop(ac.currentTime + 0.4)
    o.onended = () => ac.close()
  } catch {
    /* no audio: fine */
  }
}

export function ProposalBanner() {
  const proposals = useHost((h) => h.lobby.proposals)
  const players = useHost((h) => h.lobby.players)
  const approve = useHost((h) => h.approve)
  const reject = useHost((h) => h.reject)
  const seen = useRef(0)
  useEffect(() => {
    if (proposals.length > seen.current) chime()
    seen.current = proposals.length
    const base = document.title.replace(/^\(\d+\) /, '')
    document.title = proposals.length ? `(${proposals.length}) ${base}` : base
  }, [proposals.length])
  useEffect(() => () => void (document.title = document.title.replace(/^\(\d+\) /, '')), [])
  if (!proposals.length) return null
  return (
    <div className="proposal-banner" role="alert" aria-label="Proposals">
      {proposals.map((p) => (
        <div key={p.id} className="proposal">
          <span className="grow">
            📱 <b>{players.find((x) => x.clientId === p.clientId)?.name ?? 'A player'}</b> asks: <b>{p.label}</b>
          </span>
          {p.freeform ? (
            <>
              <button className="btn primary" onClick={() => approve(p.id)} title="Tell them nothing happens">
                Nothing happens
              </button>
              <button className="btn ghost" onClick={() => reject(p.id)} title="Clear it (answer them yourself, out loud or with a message)">
                ✕ Dismiss
              </button>
            </>
          ) : (
            <>
              <button className="btn primary" onClick={() => approve(p.id)}>
                ✓ Approve
              </button>
              <button className="btn ghost" onClick={() => reject(p.id)}>
                ✕ Reject
              </button>
            </>
          )}
        </div>
      ))}
    </div>
  )
}
