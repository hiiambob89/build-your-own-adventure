/** DM screen: host the game for phones (room code + QR), see who's connected, assign characters, approve proposals. */
import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import type { RunState } from '../schema'
import { useHost } from './host'
import { DmWhispers } from './Whispers'
import { getPrefs, setPrefs } from '../storage'
import { encodeTurn, lanInfo, parseRelay, transportKind, type TurnServer } from './transport'

export function joinUrl(code: string): string {
  const lan = lanInfo()
  if (lan?.urls[0]) return `${lan.urls[0]}#/join/${code}` // phones come straight to this computer
  const net = transportKind() === 'local' ? '?net=local' : ''
  const saved = getPrefs().turn as unknown
  const turn: TurnServer[] | undefined = Array.isArray(saved) ? saved : saved ? [saved as TurnServer] : undefined
  return `${location.origin}${location.pathname}${net}#/join/${code}${turn?.length ? `?t=${encodeTurn(turn)}` : ''}`
}

/** Optional relay (TURN) for strict networks. Saved on this device; sent to phones inside the join link. */
function RelaySettings({ hosting, onRestart }: { hosting?: boolean; onRestart?: () => void }) {
  const [startedWith] = useState(() => JSON.stringify(getPrefs().turn ?? null))
  const prefs = getPrefs()
  const [text, setText] = useState(prefs.turnText ?? (prefs.turn ? JSON.stringify(prefs.turn, null, 1) : ''))
  const parsed = parseRelay(text)
  const save = (t: string) => {
    setText(t)
    const r = parseRelay(t)
    if (r.ok) setPrefs({ ...getPrefs(), turn: r.servers.length ? r.servers : undefined, turnText: t || undefined })
  }
  const count = parsed.ok ? parsed.servers.length : 0
  return (
    <details className="relay" open={!!text && !parsed.ok}>
      <summary>Phones can’t connect?{count ? ` (relay on: ${count})` : ''}</summary>
      <p className="member-sub">
        If phones find the game but can’t connect, they need a relay. This happens on a lot of networks, home Wi-Fi included. It’s a one-time setup and it’s saved on this device. Free (about 2
        minutes): make an account at metered.ca → TURN Server → Add Credential → <b>Show ICE Servers Array</b>, copy the whole block and paste it here. Then host (again) so the QR code includes it.
      </p>
      <textarea
        aria-label="Relay settings"
        rows={4}
        placeholder='[{"urls": "turn:standard.relay.metered.ca:80", "username": "…", "credential": "…"}, …]'
        value={text}
        onChange={(e) => save(e.target.value)}
      />
      {text &&
        (parsed.ok ? (
          <div className="member-sub">
            ✓ {count} relay address{count === 1 ? '' : 'es'} saved on this device.
          </div>
        ) : (
          <div className="member-sub" style={{ color: 'var(--danger)' }}>
            {parsed.error}
          </div>
        ))}
      {hosting && parsed.ok && JSON.stringify(getPrefs().turn ?? null) !== startedWith && (
        <div className="inline">
          <button className="btn small primary" onClick={onRestart}>
            Restart hosting with this relay
          </button>
          <span className="member-sub">Phones then scan the new QR code.</span>
        </div>
      )}
    </details>
  )
}

export function HostPanel({ run }: { run: RunState }) {
  const h = useHost()
  const [qr, setQr] = useState<string>()
  const [relayVersion, setRelayVersion] = useState(0)
  useEffect(() => {
    if (!h.code) return setQr(undefined)
    QRCode.toDataURL(joinUrl(h.code), { margin: 1, width: 180 }).then(setQr, () => setQr(undefined))
  }, [h.code, relayVersion])
  const heroes = Object.values(run.characters)
    .filter((c) => !c.enemy)
    .sort((a, b) => a.joinOrder - b.joinOrder)

  if (h.status === 'off' || h.status === 'error')
    return (
      <div className="host">
        <h3>Phones</h3>
        <button className="btn small primary" onClick={() => h.start()}>
          📡 Let players join on their phones
        </button>
        {h.error && (
          <div className="member-sub" style={{ color: 'var(--danger)' }}>
            Couldn’t start: {h.error}
          </div>
        )}
        {lanInfo() ? <div className="member-sub">📶 LAN mode: phones connect straight to this computer over your Wi-Fi. No internet or relay needed.</div> : <RelaySettings />}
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
        <div className="member-sub">
          {h.lobby.proposals.length} request{h.lobby.proposals.length === 1 ? '' : 's'} waiting (top of the screen).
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
            <button className="btn small ghost" aria-pressed={!!h.lobby.muted?.includes(p.clientId)} onClick={() => h.mute(p.clientId, !h.lobby.muted?.includes(p.clientId))} title="Muted players can’t vote, suggest things or message you">
              {h.lobby.muted?.includes(p.clientId) ? '🔇 Unmute' : 'Mute'}
            </button>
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
      {h.error && (
        <div className="member-sub" style={{ color: 'var(--danger)' }}>
          {h.error}
        </div>
      )}
      {lanInfo() ? (
        <div className="member-sub">📶 LAN mode{lanInfo()!.urls[0] ? ` · ${lanInfo()!.urls[0]}` : ''}</div>
      ) : (
        <RelaySettings
          key={`${h.code}-${relayVersion}`}
          hosting
          onRestart={async () => {
            const code = h.code
            h.stop()
            await h.start({ code })
            setRelayVersion((v) => v + 1)
          }}
        />
      )}
    </div>
  )
}
