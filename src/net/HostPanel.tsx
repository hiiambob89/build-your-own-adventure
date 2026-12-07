/** DM screen: host the game for phones (room code + QR), see who's connected, assign characters, approve proposals. */
import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import type { RunState } from '../schema'
import { useHost } from './host'
import { DmWhispers } from './Whispers'
import { getPrefs, setPrefs } from '../storage'
import { encodeTurn, transportKind } from './transport'

export function joinUrl(code: string): string {
  const net = transportKind() === 'local' ? '?net=local' : ''
  const turn = getPrefs().turn
  return `${location.origin}${location.pathname}${net}#/join/${code}${turn ? `?t=${encodeTurn(turn)}` : ''}`
}

/** Optional TURN relay (for strict networks). Saved on this device; sent to phones inside the join link. */
function RelaySettings({ disabled }: { disabled: boolean }) {
  const [t, setT] = useState(getPrefs().turn ?? { urls: '' })
  const save = (next: typeof t) => {
    setT(next)
    setPrefs({ ...getPrefs(), turn: next.urls.trim() ? { ...next, urls: next.urls.trim() } : undefined })
  }
  return (
    <details className="relay">
      <summary>Phones can’t connect?</summary>
      <p className="member-sub">
        Most home Wi-Fi works as is. On strict networks (school, office, some phone hotspots) add a relay (“TURN server”) from a provider; set it before you start hosting so the QR code includes it.
      </p>
      <input aria-label="TURN server" placeholder="turn:relay.example.com:443" value={t.urls} disabled={disabled} onChange={(e) => save({ ...t, urls: e.target.value })} />
      <input aria-label="TURN username" placeholder="username" value={t.username ?? ''} disabled={disabled} onChange={(e) => save({ ...t, username: e.target.value || undefined })} />
      <input aria-label="TURN password" placeholder="password" value={t.credential ?? ''} disabled={disabled} onChange={(e) => save({ ...t, credential: e.target.value || undefined })} />
    </details>
  )
}

export function HostPanel({ run }: { run: RunState }) {
  const h = useHost()
  const [qr, setQr] = useState<string>()
  useEffect(() => {
    if (!h.code) return setQr(undefined)
    QRCode.toDataURL(joinUrl(h.code), { margin: 1, width: 180 }).then(setQr, () => setQr(undefined))
  }, [h.code])
  const heroes = Object.values(run.characters).filter((c) => !c.enemy).sort((a, b) => a.joinOrder - b.joinOrder)

  if (h.status === 'off' || h.status === 'error')
    return (
      <div className="host">
        <h3>Phones</h3>
        <button className="btn small primary" onClick={() => h.start()}>
          📡 Let players join on their phones
        </button>
        {h.error && <div className="member-sub" style={{ color: 'var(--danger)' }}>Couldn’t start: {h.error}</div>}
        <RelaySettings disabled={false} />
      </div>
    )

  return (
    <div className="host" aria-label="Hosting">
      <h3>Phones · room {h.code}</h3>
      {h.status === 'starting' && <div className="member-sub">Starting…</div>}
      {h.code && (
        <div className="host-join">
          {qr && <img src={qr} alt={`QR code to join room ${h.code}`} width={120} height={120} />}
          <div>
            <div className="host-code">{h.code}</div>
            <div className="member-sub">Scan, or open the site and tap Join, then enter the code.</div>
            <button className="btn small ghost" onClick={() => navigator.clipboard?.writeText(joinUrl(h.code!))}>
              Copy link
            </button>
          </div>
        </div>
      )}
      <label className="actor-picker">
        <input type="checkbox" checked={h.lobby.approval} onChange={(e) => h.setApproval(e.target.checked)} />
        Players’ choices need my OK
      </label>
      {h.lobby.proposals.length > 0 && (
        <div className="host-proposals" aria-label="Proposals">
          {h.lobby.proposals.map((p) => (
            <div key={p.id} className="row-item">
              <span className="grow">
                <b>{h.lobby.players.find((x) => x.clientId === p.clientId)?.name ?? 'Player'}</b> wants: {p.label}
              </span>
              <button className="btn small primary" onClick={() => h.approve(p.id)}>
                OK
              </button>
              <button className="btn small ghost" onClick={() => h.reject(p.id)}>
                No
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="host-players">
        {h.lobby.players.length === 0 && <div className="member-sub">Nobody has joined yet.</div>}
        {h.lobby.players.map((p) => (
          <div key={p.clientId} className="row-item">
            <span className={`dot ${p.online ? 'on' : 'off'}`} title={p.online ? 'connected' : 'disconnected'} />
            <span className="grow">
              {p.name}
              <span className="member-sub">
                {' '}
                ·{' '}
                {Object.entries(h.lobby.claims)
                  .filter(([, c]) => c === p.clientId)
                  .map(([ch]) => run.characters[ch]?.name ?? ch)
                  .join(', ') || 'no character yet'}
              </span>
            </span>
            <button className="btn small ghost danger" onClick={() => confirm(`Remove ${p.name} from the game?`) && h.kick(p.clientId)}>
              Remove
            </button>
          </div>
        ))}
      </div>
      {h.lobby.players.length > 0 && (
        <div className="host-assign">
          {heroes.map((c) => (
            <label key={c.id} className="inline">
              <span>{c.name}</span>
              <select aria-label={`Who plays ${c.name}`} value={h.lobby.claims[c.id] ?? ''} onChange={(e) => h.assign(c.id, e.target.value || undefined)}>
                <option value="">(DM / nobody)</option>
                {h.lobby.players.map((p) => (
                  <option key={p.clientId} value={p.clientId}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}
      <DmWhispers players={h.lobby.players} whispers={h.whispers} unread={h.unread} onSend={h.whisper} onRead={h.markRead} />
      <button className="btn small ghost danger" onClick={() => confirm('Stop hosting? Phones will be disconnected.') && h.stop()}>
        Stop hosting
      </button>
      {h.error && <div className="member-sub">Network: {h.error}</div>}
    </div>
  )
}
