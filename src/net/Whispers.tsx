/** Private messages: DM ↔ one player. Never shown on the TV or other phones, never saved in the run. */
import { useEffect, useState } from 'react'
import type { Whisper } from './protocol'

function Thread({ items, nameOf, me }: { items: Whisper[]; nameOf: (id: string) => string; me: string }) {
  if (!items.length) return <div className="member-sub">No messages yet.</div>
  return (
    <div className="whispers">
      {items.slice(-30).map((w) => (
        <div key={w.id} className={`whisper${w.from === me ? ' mine' : ''}`}>
          <span className="member-sub">{w.from === me ? `to ${nameOf(w.to)}` : nameOf(w.from)}</span>
          <div>{w.text}</div>
        </div>
      ))}
    </div>
  )
}

/** DM side (inside the hosting panel). */
export function DmWhispers({ players, whispers, unread, onSend, onRead }: { players: { clientId: string; name: string }[]; whispers: Whisper[]; unread: number; onSend: (clientId: string, text: string) => void; onRead: () => void }) {
  const [to, setTo] = useState('')
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (open && unread) onRead()
  }, [open, unread, onRead])
  if (!players.length) return null
  const nameOf = (id: string) => (id === 'dm' ? 'DM' : (players.find((p) => p.clientId === id)?.name ?? 'Player'))
  const target = to || players[0].clientId
  return (
    <div className="dm-whispers">
      <button className="btn small ghost" onClick={() => setOpen(!open)} aria-expanded={open}>
        🤫 Private messages{unread ? ` (${unread} new)` : ''}
      </button>
      {open && (
        <>
          <Thread items={whispers} nameOf={nameOf} me="dm" />
          <div className="inline">
            <select aria-label="Whisper to" value={target} onChange={(e) => setTo(e.target.value)}>
              {players.map((p) => (
                <option key={p.clientId} value={p.clientId}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              aria-label="Private message"
              placeholder="Only they will see this"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && text.trim() && (onSend(target, text), setText(''))}
            />
            <button className="btn small" disabled={!text.trim()} onClick={() => (onSend(target, text), setText(''))}>
              Send
            </button>
          </div>
        </>
      )}
    </div>
  )
}

/** Player side (on the phone). */
export function PlayerWhispers({ me, whispers, unread, onSend, onRead }: { me: string; whispers: Whisper[]; unread: number; onSend: (text: string) => void; onRead: () => void }) {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const latest = whispers.filter((w) => w.from === 'dm').at(-1)
  useEffect(() => {
    if (open && unread) onRead()
  }, [open, unread, onRead])
  return (
    <section className="card" aria-label="Private messages">
      {unread > 0 && latest && !open && (
        <div className="phone-notice whisper-new" onClick={() => setOpen(true)}>
          🤫 <b>The DM tells only you:</b> {latest.text}
        </div>
      )}
      <button className="btn small ghost" onClick={() => setOpen(!open)} aria-expanded={open}>
        🤫 Private messages with the DM{unread ? ` (${unread} new)` : ''}
      </button>
      {open && (
        <>
          <Thread items={whispers} nameOf={(id) => (id === 'dm' ? 'DM' : 'you')} me={me} />
          <div className="inline">
            <input aria-label="Message the DM" placeholder="Only the DM will see this" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && text.trim() && (onSend(text), setText(''))} />
            <button className="btn small" disabled={!text.trim()} onClick={() => (onSend(text), setText(''))}>
              Send
            </button>
          </div>
        </>
      )}
    </section>
  )
}
