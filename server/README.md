> **Superseded (Dec 7):** phone play was built without a server: the DM's browser hosts over WebRTC
> using Trystero (see `src/net/` and docs/PLAN.md "Phones / LAN play"). This note is kept only as a
> record of the original plan; nothing here is implemented.

# server/ (Mode 2, later: tickets M-*)

A LAN multiplayer host. Node + `ws`. It must:
- Serve the built `dist/` over HTTP on 0.0.0.0:<port>. LAN players must open THIS url, not GitHub Pages:
  an HTTPS page can't open a `ws://192.168…` connection (browser mixed-content block).
- Run a WebSocket server holding the authoritative RunState per room, using `src/engine` directly.
- Flow: client → `{ roomCode, playerId, action }` → canPerform → applyAction (only the server rolls) → broadcast `{ state, newLog }`.
- Rooms: join code, optional DM role, players claim characters.
- Open question for Kaden: with no DM, who decides party-wide choices, a vote or a party leader?
